import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check, Mic, MicOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getMicrophoneUnavailableReason } from '../lib/mediaAccess';
import { createResumedAudioContext, resumeAudioContext, setAudioSessionType } from '../lib/webAudio';
import {
  InTuneTracker,
  PitchSmoother,
  TUNER_INSTRUMENTS,
  TUNING_PRESETS,
  detectPitch,
  downsample,
  findTuning,
  frequencyToMidiFloat,
  headstockLayout,
  midiLabel,
  midiToFrequency,
  nextUntunedString,
  pickString,
  type TunerInstrument,
  type TunerString,
} from '../lib/tuner';

interface Props {
  className?: string;
  /** Start listening as soon as the tuner opens (it is opened by a tap, so the browser allows the microphone). */
  autoStart?: boolean;
}

const INSTRUMENT_STORAGE_KEY = 'gigboy-tuner-instrument';
const TUNING_STORAGE_KEY = 'gigboy-tuner-tuning';
const AUTO_STORAGE_KEY = 'gigboy-tuner-auto';
const CHIME_STORAGE_KEY = 'gigboy-tuner-chime';
/** Detections less periodic than this (noise, strums, string decay) are ignored. */
const MIN_CLARITY = 0.8;
/** How long a reference note rings; the tuner stops listening meanwhile so it doesn't tune to itself. */
const REFERENCE_SECONDS = 2;
const CHIME_SECONDS = 0.45;
/** Pause on a freshly tuned string before manual mode moves to the next one. */
const ADVANCE_DELAY_MS = 900;
/** Height of one peg row on the headstock, in px (the SVG strings line up with it). */
const PEG_ROW = 44;
const HEAD_WIDTH = 84;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // Storage unavailable (private mode).
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Not persisted; the choice still applies for this session.
  }
}

function loadInstrument(): TunerInstrument {
  const stored = readStorage(INSTRUMENT_STORAGE_KEY);
  return stored && (TUNER_INSTRUMENTS as string[]).includes(stored) ? stored as TunerInstrument : 'guitar';
}

function noteName(string: TunerString): string {
  return string.label.replace(/-?\d+$/, '');
}

interface Reading {
  hz: number;
  note: string;
  octave: number;
  cents: number;
  stringIndex: number | null;
  inTune: boolean;
  confirmed: boolean;
}

function sameReading(a: Reading | null, b: Reading | null): boolean {
  if (a === null || b === null) return a === b;
  return a.note === b.note && a.octave === b.octave && a.cents === b.cents
    && a.stringIndex === b.stringIndex && a.inTune === b.inTune && a.confirmed === b.confirmed
    && Math.abs(a.hz - b.hz) < 0.05;
}

/**
 * In manual mode the player picks the string, so a reading an octave away from it is
 * almost always the detector locking onto a harmonic: fold it back next to the target.
 */
function foldOctave(midi: number, target: number): number {
  const shifted = midi - 12 * Math.round((midi - target) / 12);
  return Math.abs(shifted - target) <= 1 ? shifted : midi;
}

export default function VisualTuner({ className = '', autoStart = false }: Props) {
  const { t } = useTranslation();
  const [isListening, setIsListening] = useState(autoStart);
  const [error, setError] = useState<string | null>(null);
  const [instrument, setInstrument] = useState<TunerInstrument>(loadInstrument);
  const [tuningId, setTuningId] = useState(() => findTuning(instrument, readStorage(TUNING_STORAGE_KEY)).id);
  const [autoMode, setAutoMode] = useState(() => readStorage(AUTO_STORAGE_KEY) !== 'off');
  const [chimeOn, setChimeOn] = useState(() => readStorage(CHIME_STORAGE_KEY) !== 'off');
  const [manualString, setManualString] = useState<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [tunedStrings, setTunedStrings] = useState<ReadonlySet<number>>(() => new Set());
  const [playingString, setPlayingString] = useState<number | null>(null);

  const strings = findTuning(instrument, tuningId).strings;

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  // The audio loop reads these through refs so changing them doesn't restart the microphone.
  const tRef = useRef(t);
  tRef.current = t;
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const autoModeRef = useRef(autoMode);
  autoModeRef.current = autoMode;
  const chimeOnRef = useRef(chimeOn);
  chimeOnRef.current = chimeOn;
  const manualStringRef = useRef(manualString);
  manualStringRef.current = manualString;
  const tunedRef = useRef<Set<number>>(new Set());
  const stringIndexRef = useRef<number | null>(null);
  const smootherRef = useRef(new PitchSmoother());
  const inTuneRef = useRef(new InTuneTracker());
  /** performance.now() until which the tuner ignores the microphone (our own sounds are playing). */
  const deafUntilRef = useRef(0);
  const referenceRef = useRef<{ stop: () => void } | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const playingTimerRef = useRef<number | null>(null);

  const resetProgress = () => {
    tunedRef.current = new Set();
    setTunedStrings(new Set());
    stringIndexRef.current = null;
    inTuneRef.current.reset();
    smootherRef.current.reset();
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const changeTuning = (value: string) => {
    const [nextInstrument, nextTuning] = value.split(':') as [TunerInstrument, string];
    const preset = findTuning(nextInstrument, nextTuning);
    setInstrument(nextInstrument);
    setTuningId(preset.id);
    stringsRef.current = preset.strings;
    setManualString(null);
    manualStringRef.current = null;
    resetProgress();
    writeStorage(INSTRUMENT_STORAGE_KEY, nextInstrument);
    writeStorage(TUNING_STORAGE_KEY, preset.id);
  };

  const changeAutoMode = (next: boolean) => {
    setAutoMode(next);
    autoModeRef.current = next;
    writeStorage(AUTO_STORAGE_KEY, next ? 'on' : 'off');
    const manual = next ? null : (manualStringRef.current ?? nextUntunedString(strings.length, tunedRef.current, -1) ?? 0);
    setManualString(manual);
    manualStringRef.current = manual;
    inTuneRef.current.reset();
  };

  const toggleChime = () => {
    const next = !chimeOn;
    setChimeOn(next);
    chimeOnRef.current = next;
    writeStorage(CHIME_STORAGE_KEY, next ? 'on' : 'off');
  };

  /** A plucked-string-like reference note for `midi`, played through the speaker. */
  const playReference = (index: number) => {
    const context = audioContextRef.current;
    const string = stringsRef.current[index];
    if (!context || !string) return;
    resumeAudioContext(context);
    referenceRef.current?.stop();

    const now = context.currentTime;
    const frequency = midiToFrequency(string.midi);
    const output = context.createGain();
    output.gain.setValueAtTime(0.0001, now);
    output.gain.exponentialRampToValueAtTime(0.35, now + 0.01);
    output.gain.exponentialRampToValueAtTime(0.0001, now + REFERENCE_SECONDS);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(6000, frequency * 8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, frequency * 2), now + REFERENCE_SECONDS);
    filter.connect(output).connect(context.destination);
    const oscillators = (['sawtooth', 'triangle'] as OscillatorType[]).map((type) => {
      const osc = context.createOscillator();
      osc.type = type;
      osc.frequency.value = frequency;
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + REFERENCE_SECONDS + 0.05);
      return osc;
    });

    deafUntilRef.current = performance.now() + REFERENCE_SECONDS * 1000 + 150;
    smootherRef.current.reset();
    inTuneRef.current.reset();
    setPlayingString(index);
    if (playingTimerRef.current !== null) window.clearTimeout(playingTimerRef.current);
    playingTimerRef.current = window.setTimeout(() => setPlayingString(null), REFERENCE_SECONDS * 1000);
    referenceRef.current = {
      stop: () => {
        const at = context.currentTime;
        output.gain.cancelScheduledValues(at);
        output.gain.setTargetAtTime(0.0001, at, 0.02);
        oscillators.forEach((osc) => { try { osc.stop(at + 0.1); } catch { /* already stopped */ } });
      },
    };
  };

  /** A short two-note "ding" when a string is tuned. */
  const playChime = () => {
    const context = audioContextRef.current;
    if (!context || !chimeOnRef.current) return;
    const now = context.currentTime;
    [1318.5, 1975.5].forEach((frequency, i) => {
      const start = now + i * 0.09;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + CHIME_SECONDS);
      osc.connect(gain).connect(context.destination);
      osc.start(start);
      osc.stop(start + CHIME_SECONDS + 0.05);
    });
    deafUntilRef.current = Math.max(deafUntilRef.current, performance.now() + CHIME_SECONDS * 1000 + 100);
  };
  const playChimeRef = useRef(playChime);
  playChimeRef.current = playChime;

  const selectPeg = (index: number) => {
    if (autoMode) {
      setAutoMode(false);
      autoModeRef.current = false;
      writeStorage(AUTO_STORAGE_KEY, 'off');
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setManualString(index);
    manualStringRef.current = index;
    stringIndexRef.current = index;
    playReference(index);
  };

  useEffect(() => {
    if (!isListening) return;

    let cancelled = false;
    smootherRef.current.reset();
    inTuneRef.current.reset();
    stringIndexRef.current = null;

    const markTuned = (stringIndex: number) => {
      if (tunedRef.current.has(stringIndex)) return;
      tunedRef.current = new Set(tunedRef.current).add(stringIndex);
      setTunedStrings(tunedRef.current);
      playChimeRef.current();
      if (!autoModeRef.current && manualStringRef.current === stringIndex) {
        const next = nextUntunedString(stringsRef.current.length, tunedRef.current, stringIndex);
        if (next === null) return;
        advanceTimerRef.current = window.setTimeout(() => {
          advanceTimerRef.current = null;
          if (autoModeRef.current || manualStringRef.current !== stringIndex) return;
          setManualString(next);
          manualStringRef.current = next;
          stringIndexRef.current = next;
          inTuneRef.current.reset();
          smootherRef.current.reset();
        }, ADVANCE_DELAY_MS);
      }
    };

    const start = async () => {
      try {
        const unavailableReason = getMicrophoneUnavailableReason();
        if (unavailableReason) {
          setError(unavailableReason);
          return;
        }

        setAudioSessionType('play-and-record');
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        // Created after the getUserMedia await, so on Safari it starts suspended and
        // getFloatTimeDomainData would only ever see silence — resume explicitly.
        const context = await createResumedAudioContext();
        if (cancelled) {
          void context.close();
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        // A 4096-sample window holds enough cycles of a low bass E; halving it
        // before the autocorrelation keeps the per-frame cost low.
        analyser.fftSize = 4096;
        source.connect(analyser);

        streamRef.current = stream;
        audioContextRef.current = context;
        analyserRef.current = analyser;
        setError(null);

        const data = new Float32Array(analyser.fftSize);
        const decimated = new Float32Array(analyser.fftSize / 2);
        const update = () => {
          const activeAnalyser = analyserRef.current;
          const activeContext = audioContextRef.current;
          if (!activeAnalyser || !activeContext) return;

          const now = performance.now();
          let raw: number | null = null;
          if (now >= deafUntilRef.current) {
            activeAnalyser.getFloatTimeDomainData(data);
            const detection = detectPitch(downsample(data, 2, decimated), activeContext.sampleRate / 2);
            raw = detection && detection.clarity >= MIN_CLARITY && Number.isFinite(detection.frequency)
              ? frequencyToMidiFloat(detection.frequency)
              : null;
          } else {
            smootherRef.current.reset();
          }
          const smoothed = smootherRef.current.update(raw, now);

          let next: Reading | null = null;
          if (smoothed !== null) {
            const tuning = stringsRef.current;
            const manual = autoModeRef.current ? null : manualStringRef.current;
            let midi = smoothed;
            let stringIndex: number | null;
            if (manual !== null && tuning[manual]) {
              stringIndex = manual;
              midi = foldOctave(smoothed, tuning[manual].midi);
            } else {
              stringIndex = pickString(smoothed, tuning, stringIndexRef.current);
            }
            stringIndexRef.current = stringIndex;
            // Measure against the string being tuned, so a string a semitone flat reads
            // "tune up" instead of "in tune" on the wrong note.
            const target = stringIndex !== null ? tuning[stringIndex].midi : Math.round(midi);
            const cents = Math.round((midi - target) * 100);
            const { inTune, confirmed } = inTuneRef.current.update(cents, now);
            const label = midiLabel(midi);
            next = {
              hz: midiToFrequency(midi), note: label.note, octave: label.octave, cents, stringIndex, inTune, confirmed,
            };
            if (confirmed && stringIndex !== null) markTuned(stringIndex);
          } else {
            inTuneRef.current.update(null, now);
          }
          setReading((prev) => (sameReading(prev, next) ? prev : next));

          rafRef.current = window.requestAnimationFrame(update);
        };

        rafRef.current = window.requestAnimationFrame(update);
      } catch {
        setError(tRef.current('tuner.micDenied'));
        setIsListening(false);
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if (playingTimerRef.current !== null) {
        window.clearTimeout(playingTimerRef.current);
        playingTimerRef.current = null;
      }
      referenceRef.current = null;
      deafUntilRef.current = 0;
      setPlayingString(null);
      if (analyserRef.current) {
        analyserRef.current.disconnect();
        analyserRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }
      setReading(null);
    };
  }, [isListening]);

  const hasStrings = strings.length > 0;
  const hasSignal = reading !== null;
  const centsValue = reading?.cents ?? 0;
  const inTune = reading?.inTune ?? false;
  const confirmed = reading?.confirmed ?? false;
  const clamped = Math.max(-50, Math.min(50, centsValue));
  const activeString = !autoMode && manualString !== null ? manualString : reading?.stringIndex ?? null;
  const allTuned = hasStrings && tunedStrings.size === strings.length;
  const targetString = activeString !== null ? strings[activeString] : null;

  let tuningCue = targetString && !autoMode ? t('tuner.playString', { string: targetString.label }) : t('tuner.playNote');
  let tuningCueClass = '';
  if (playingString !== null) {
    tuningCue = t('tuner.listen');
  } else if (hasSignal) {
    if (confirmed) {
      tuningCue = t('tuner.tuned');
      tuningCueClass = 'is-in-tune is-confirmed';
    } else if (inTune) {
      tuningCue = t('tuner.inTune');
      tuningCueClass = 'is-in-tune';
    } else if (centsValue < 0) {
      tuningCue = t('tuner.tuneUp');
      tuningCueClass = 'is-up';
    } else {
      tuningCue = t('tuner.tuneDown');
      tuningCueClass = 'is-down';
    }
  } else if (allTuned) {
    tuningCue = t('tuner.allTuned');
    tuningCueClass = 'is-in-tune is-confirmed';
  }

  let bubbleClass = 'is-far';
  if (inTune) bubbleClass = 'is-in-tune';
  else if (Math.abs(centsValue) <= 15) bubbleClass = 'is-close';

  const centsLabel = hasSignal
    ? t('tuner.cents', { value: `${centsValue > 0 ? '+' : ''}${centsValue}` })
    : t('tuner.noCents');
  const tunerClassName = [
    'visual-tuner',
    className,
    isListening ? '' : 'is-collapsed',
    inTune ? 'is-in-tune' : '',
    confirmed ? 'is-confirmed' : '',
  ].filter(Boolean).join(' ');

  const layout = headstockLayout(strings.length);
  const rows = Math.max(layout.left.length, layout.right.length);
  const headHeight = rows * PEG_ROW + 18;
  const nutY = headHeight - 6;
  const nutSpan = Math.min(40, strings.length * 8);
  const nutX = (index: number) => HEAD_WIDTH / 2 - nutSpan / 2 + (strings.length > 1 ? (index * nutSpan) / (strings.length - 1) : nutSpan / 2);
  const postY = (row: number) => row * PEG_ROW + PEG_ROW / 2;

  const renderPeg = (index: number) => {
    const string = strings[index];
    const isTuned = tunedStrings.has(index);
    const isActive = activeString === index;
    const isSelected = !autoMode && manualString === index;
    return (
      <button
        key={`${string.label}-${index}`}
        type="button"
        className={[
          'visual-tuner-peg',
          isActive ? 'is-active' : '',
          isSelected ? 'is-selected' : '',
          isTuned ? 'is-tuned' : '',
          isActive && inTune ? 'is-in-tune' : '',
          playingString === index ? 'is-playing' : '',
        ].filter(Boolean).join(' ')}
        onClick={() => selectPeg(index)}
        aria-pressed={isSelected}
        aria-label={isTuned
          ? t('tuner.pickTunedString', { string: string.label })
          : t('tuner.pickString', { string: string.label })}
        title={isTuned ? t('tuner.stringTuned', { string: string.label }) : t('tuner.stringNotTuned', { string: string.label })}
      >
        {noteName(string)}
        {isTuned ? <span className="visual-tuner-peg-check" aria-hidden="true"><Check size={10} strokeWidth={3.5} /></span> : null}
      </button>
    );
  };

  const stringLine = (index: number, x1: number, y1: number) => {
    const isActive = activeString === index;
    const className = [
      'visual-tuner-head-string',
      isActive ? 'is-active' : '',
      tunedStrings.has(index) ? 'is-tuned' : '',
      isActive && inTune ? 'is-in-tune' : '',
      isActive && (hasSignal || playingString === index) ? 'is-ringing' : '',
    ].filter(Boolean).join(' ');
    return <line key={index} className={className} x1={x1} y1={y1} x2={nutX(index)} y2={nutY} />;
  };

  return (
    <div className={tunerClassName}>
      <div className="visual-tuner-controls">
        <button
          type="button"
          className="visual-tuner-toggle"
          onClick={() => setIsListening((value) => !value)}
          aria-label={isListening ? t('tuner.stopAria') : t('tuner.startAria')}
        >
          {isListening ? <MicOff size={14} /> : <Mic size={14} />}
          {isListening ? t('tuner.stop') : t('tuner.start')}
        </button>
        {isListening ? (
          <>
            <select
              className="visual-tuner-instrument"
              value={`${instrument}:${tuningId}`}
              onChange={(event) => changeTuning(event.target.value)}
              aria-label={t('tuner.tuning')}
            >
              {TUNER_INSTRUMENTS.map((option) => (option === 'chromatic' ? (
                <option key={option} value="chromatic:chromatic">{t('tuner.instruments.chromatic')}</option>
              ) : (
                <optgroup key={option} label={t(`tuner.instruments.${option}`)}>
                  {TUNING_PRESETS[option].map((preset) => (
                    <option key={preset.id} value={`${option}:${preset.id}`}>
                      {`${t(`tuner.instruments.${option}`)} · ${t(`tuner.tunings.${preset.id}`)}`}
                    </option>
                  ))}
                </optgroup>
              )))}
            </select>
            <button
              type="button"
              className="visual-tuner-icon-btn"
              onClick={toggleChime}
              aria-pressed={chimeOn}
              aria-label={t('tuner.chime')}
              title={t('tuner.chime')}
            >
              {chimeOn ? <Bell size={14} /> : <BellOff size={14} />}
            </button>
          </>
        ) : null}
      </div>

      {isListening ? (
        <>
          {hasStrings ? (
            <>
              <div className="visual-tuner-mode-row">
                <span className="visual-tuner-notes" aria-hidden="true">{strings.map(noteName).join(' ')}</span>
                <button
                  type="button"
                  role="switch"
                  className={`visual-tuner-auto${autoMode ? ' is-on' : ''}`}
                  aria-checked={autoMode}
                  onClick={() => changeAutoMode(!autoMode)}
                  title={t('tuner.autoHint')}
                >
                  <span className="visual-tuner-auto-track" aria-hidden="true"><span className="visual-tuner-auto-thumb" /></span>
                  {t('tuner.auto')}
                </button>
              </div>

              <div
                className="visual-tuner-headstock"
                role="group"
                aria-label={t('tuner.strings')}
                style={{ gridTemplateRows: `repeat(${rows}, ${PEG_ROW}px) 18px` }}
              >
                <div className="visual-tuner-pegs is-left" style={{ gridRow: `1 / span ${rows}` }}>
                  {layout.left.map(renderPeg)}
                </div>
                <svg
                  className="visual-tuner-head"
                  width={HEAD_WIDTH}
                  height={headHeight}
                  viewBox={`0 0 ${HEAD_WIDTH} ${headHeight}`}
                  aria-hidden="true"
                  style={{ gridRow: `1 / span ${rows + 1}` }}
                >
                  <path
                    className="visual-tuner-head-shape"
                    d={`M ${HEAD_WIDTH / 2 - nutSpan / 2 - 4} ${nutY}
                        C ${HEAD_WIDTH / 2 - nutSpan / 2 - 8} ${nutY - 12}, 5 ${nutY - 14}, 5 ${nutY - 26}
                        L 4 12 Q 4 2, 16 3 Q ${HEAD_WIDTH / 2} 9, ${HEAD_WIDTH - 16} 3 Q ${HEAD_WIDTH - 4} 2, ${HEAD_WIDTH - 4} 12
                        L ${HEAD_WIDTH - 5} ${nutY - 26}
                        C ${HEAD_WIDTH - 5} ${nutY - 14}, ${HEAD_WIDTH / 2 + nutSpan / 2 + 8} ${nutY - 12}, ${HEAD_WIDTH / 2 + nutSpan / 2 + 4} ${nutY} Z`}
                  />
                  {layout.left.map((index, row) => stringLine(index, 14, postY(row)))}
                  {layout.right.map((index, row) => stringLine(index, HEAD_WIDTH - 14, postY(row)))}
                  {layout.left.map((index, row) => <circle key={`l${index}`} className="visual-tuner-head-post" cx={14} cy={postY(row)} r={4} />)}
                  {layout.right.map((index, row) => <circle key={`r${index}`} className="visual-tuner-head-post" cx={HEAD_WIDTH - 14} cy={postY(row)} r={4} />)}
                  <rect className="visual-tuner-head-nut" x={HEAD_WIDTH / 2 - nutSpan / 2 - 4} y={nutY - 2} width={nutSpan + 8} height={5} rx={2} />
                </svg>
                <div className="visual-tuner-pegs is-right" style={{ gridRow: `1 / span ${rows}` }}>
                  {layout.right.map(renderPeg)}
                </div>
              </div>
            </>
          ) : null}

          <div className="visual-tuner-readout">
            <span className="visual-tuner-label" aria-hidden="true">
              {targetString ? t('tuner.string', { string: targetString.label }) : t('tuner.note')}
            </span>
          </div>

          <div
            className={`visual-tuner-dial${inTune ? ' is-in-tune' : ''}`}
            role="meter"
            aria-label={t('tuner.gaugeLabel')}
            aria-valuemin={-50}
            aria-valuemax={50}
            aria-valuenow={clamped}
            aria-valuetext={centsLabel}
          >
            <span className="visual-tuner-dial-scale" aria-hidden="true" />
            <span className="visual-tuner-zone" aria-hidden="true" />
            <span className="visual-tuner-center" aria-hidden="true" />
            {hasSignal ? (
              <span
                className={`visual-tuner-bubble ${bubbleClass}`}
                style={{ left: `calc(var(--dial-inset) + (100% - 2 * var(--dial-inset)) * ${(clamped + 50) / 100})` }}
              >
                {confirmed ? <Check size={14} strokeWidth={3.5} aria-hidden="true" /> : null}
                <span className="visual-tuner-status">{reading.note}<sub>{reading.octave}</sub></span>
              </span>
            ) : (
              <span className="visual-tuner-bubble is-idle" style={{ left: '50%' }} aria-hidden="true">
                {targetString && !autoMode ? noteName(targetString) : '–'}
              </span>
            )}
          </div>

          <div className="visual-tuner-cue-row">
            <span className="visual-tuner-side">{t('tuner.flat')}</span>
            <span className={`visual-tuner-cue ${tuningCueClass}`.trim()} aria-live="polite">{tuningCue}</span>
            <span className="visual-tuner-side">{t('tuner.sharp')}</span>
          </div>

          <div className="visual-tuner-footer">
            <span className="visual-tuner-cents">{centsLabel}</span>
            <span className="visual-tuner-hz">{reading ? `${reading.hz.toFixed(1)} Hz` : ''}</span>
            {tunedStrings.size > 0 ? (
              <button type="button" className="visual-tuner-reset" onClick={resetProgress}>
                {t('tuner.resetStrings')}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
      {error ? <div className="visual-tuner-error">{error}</div> : null}
    </div>
  );
}
