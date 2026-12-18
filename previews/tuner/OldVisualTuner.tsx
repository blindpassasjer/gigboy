import { useEffect, useRef, useState } from 'react';
import { Check, Mic, MicOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getMicrophoneUnavailableReason } from '../../src/lib/mediaAccess';
import { createResumedAudioContext, setAudioSessionType } from '../../src/lib/webAudio';
import {
  InTuneTracker,
  PitchSmoother,
  TUNER_INSTRUMENTS,
  TUNINGS,
  detectPitch,
  downsample,
  frequencyToMidiFloat,
  midiLabel,
  midiToFrequency,
  pickString,
  type TunerInstrument,
} from '../../src/lib/tuner';

interface Props {
  className?: string;
}

const INSTRUMENT_STORAGE_KEY = 'gigboy-tuner-instrument';
/** Detections less periodic than this (noise, strums, string decay) are ignored. */
const MIN_CLARITY = 0.8;

function loadInstrument(): TunerInstrument {
  try {
    const stored = window.localStorage.getItem(INSTRUMENT_STORAGE_KEY);
    if (stored && (TUNER_INSTRUMENTS as string[]).includes(stored)) return stored as TunerInstrument;
  } catch {
    // Storage unavailable (private mode); fall back to guitar.
  }
  return 'guitar';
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

export default function OldVisualTuner({ className = '' }: Props) {
  const { t } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [instrument, setInstrument] = useState<TunerInstrument>(loadInstrument);
  const [reading, setReading] = useState<Reading | null>(null);
  const [tunedStrings, setTunedStrings] = useState<ReadonlySet<number>>(() => new Set());

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const instrumentRef = useRef(instrument);
  // Read through a ref so switching language doesn't restart the microphone.
  const tRef = useRef(t);
  tRef.current = t;
  const stringIndexRef = useRef<number | null>(null);
  const smootherRef = useRef(new PitchSmoother());
  const inTuneRef = useRef(new InTuneTracker());

  const strings = TUNINGS[instrument];

  const changeInstrument = (next: TunerInstrument) => {
    setInstrument(next);
    instrumentRef.current = next;
    stringIndexRef.current = null;
    inTuneRef.current.reset();
    setTunedStrings(new Set());
    try {
      window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, next);
    } catch {
      // Not persisted; the choice still applies for this session.
    }
  };

  useEffect(() => {
    if (!isListening) return;

    let cancelled = false;
    smootherRef.current.reset();
    inTuneRef.current.reset();
    stringIndexRef.current = null;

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
          activeAnalyser.getFloatTimeDomainData(data);
          const detection = detectPitch(downsample(data, 2, decimated), activeContext.sampleRate / 2);
          const raw = detection && detection.clarity >= MIN_CLARITY && Number.isFinite(detection.frequency)
            ? frequencyToMidiFloat(detection.frequency)
            : null;
          const midi = smootherRef.current.update(raw, now);

          let next: Reading | null = null;
          if (midi !== null) {
            const tuning = TUNINGS[instrumentRef.current];
            const stringIndex = pickString(midi, tuning, stringIndexRef.current);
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
            if (confirmed && stringIndex !== null) {
              setTunedStrings((prev) => (prev.has(stringIndex) ? prev : new Set(prev).add(stringIndex)));
            }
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

  const hasSignal = reading !== null;
  const centsValue = reading?.cents ?? 0;
  const inTune = reading?.inTune ?? false;
  const confirmed = reading?.confirmed ?? false;
  const clamped = Math.max(-50, Math.min(50, centsValue));
  const needleLeftPercent = clamped + 50;
  const activeString = reading?.stringIndex ?? null;
  const allTuned = strings.length > 0 && tunedStrings.size === strings.length;

  let tuningCue = t('tuner.playNote');
  let tuningCueClass = '';
  if (hasSignal) {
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

  const centsLabel = hasSignal
    ? t('tuner.cents', { value: `${centsValue > 0 ? '+' : ''}${centsValue}` })
    : t('tuner.noCents');
  const detectedLabel = reading ? `${reading.note}${reading.octave}` : '--';
  const targetLabel = activeString !== null ? strings[activeString]?.label : null;
  const tunerClassName = [
    'visual-tuner',
    className,
    isListening ? '' : 'is-collapsed',
    inTune ? 'is-in-tune' : '',
    confirmed ? 'is-confirmed' : '',
  ].filter(Boolean).join(' ');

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
          <select
            className="visual-tuner-instrument"
            value={instrument}
            onChange={(event) => changeInstrument(event.target.value as TunerInstrument)}
            aria-label={t('tuner.instrument')}
          >
            {TUNER_INSTRUMENTS.map((option) => (
              <option key={option} value={option}>{t(`tuner.instruments.${option}`)}</option>
            ))}
          </select>
        ) : null}
      </div>

      {isListening ? (
        <>
          {strings.length > 0 ? (
            <div className="visual-tuner-strings" role="list" aria-label={t('tuner.strings')}>
              {strings.map((string, index) => {
                const isTuned = tunedStrings.has(index);
                const isActive = activeString === index;
                return (
                  <span
                    key={`${string.label}-${index}`}
                    role="listitem"
                    className={[
                      'visual-tuner-string',
                      isActive ? 'is-active' : '',
                      isTuned ? 'is-tuned' : '',
                      isActive && inTune ? 'is-in-tune' : '',
                    ].filter(Boolean).join(' ')}
                    aria-label={isTuned
                      ? t('tuner.stringTuned', { string: string.label })
                      : t('tuner.stringNotTuned', { string: string.label })}
                  >
                    {isTuned ? <Check size={10} strokeWidth={3} aria-hidden="true" /> : null}
                    {string.label.replace(/\d+$/, '')}
                  </span>
                );
              })}
            </div>
          ) : null}

          <div className="visual-tuner-readout">
            <span className="visual-tuner-label" aria-hidden="true">
              {targetLabel ? t('tuner.string', { string: targetLabel }) : t('tuner.note')}
            </span>
            <span className={`visual-tuner-status${inTune ? ' is-in-tune' : ''}`}>
              {confirmed ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : null}
              {detectedLabel}
            </span>
            <span className="visual-tuner-cents">{centsLabel}</span>
          </div>

          <div className="visual-tuner-cue-row">
            <span className="visual-tuner-side">{t('tuner.flat')}</span>
            <span className={`visual-tuner-cue ${tuningCueClass}`.trim()} aria-live="polite">{tuningCue}</span>
            <span className="visual-tuner-side">{t('tuner.sharp')}</span>
          </div>

          <div
            className={`visual-tuner-gauge${inTune ? ' is-in-tune' : ''}`}
            role="meter"
            aria-label={t('tuner.gaugeLabel')}
            aria-valuemin={-50}
            aria-valuemax={50}
            aria-valuenow={clamped}
          >
            <span className="visual-tuner-zone" />
            <span className="visual-tuner-center" />
            {hasSignal ? <span className="visual-tuner-needle" style={{ left: `${needleLeftPercent}%` }} /> : null}
          </div>

          <div className="visual-tuner-footer">
            <span className="visual-tuner-hz">{reading ? `${reading.hz.toFixed(1)} Hz` : ''}</span>
            {tunedStrings.size > 0 ? (
              <button type="button" className="visual-tuner-reset" onClick={() => setTunedStrings(new Set())}>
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
