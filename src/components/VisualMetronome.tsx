import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addTap,
  clampBpm,
  defaultAccents,
  MAX_BPM,
  MIN_BPM,
  nextAccent,
  parseBeatsPerBar,
  tempoMarking,
  type BeatAccent,
} from '../utils/metronome';
import { SPLITS, splitFor, type SongFeel, type Split } from '../utils/feel';
import { markReloadUnsafe } from '../lib/reloadGuard';
import { createResumedAudioContext, resumeAudioContext, setAudioSessionType } from '../lib/webAudio';

interface Props {
  tempo?: number;
  timeSignature?: string;
  /** The song's feel: sets which small beats it starts with. */
  feel?: SongFeel;
  className?: string;
  /** When provided, syncs the metronome start/stop to external playback */
  isPlaying?: boolean;
}

/** The small beats on offer between two beats, by the note that stands for them. */
const SPLIT_SYMBOLS: Record<Split, string> = { quarter: '♩', eighth: '♫', triplet: '3', sixteenth: '♬', swing: '♩♪' };
const SPLIT_KEYS = Object.keys(SPLIT_SYMBOLS) as Split[];

/** Small beats start out soft, under the beats. */
const softOffBeats = (beatsPerBar: number, split: Split): BeatAccent[][] =>
  Array.from({ length: beatsPerBar }, () => SPLITS[split].map((): BeatAccent => 1));

const ACCENT_KEYS = ['silent', 'soft', 'normal', 'accent'] as const;

// How far ahead clicks are queued on the audio clock, and how often the queue is topped up.
// The audio hardware plays a queued click exactly on time even if the page is busy.
const LOOKAHEAD_MS = 150;
const SCHEDULE_EVERY_MS = 25;
// Width of one BPM on the tempo ruler, and how many BPM either side of the needle are drawn.
const RULER_PX_PER_BPM = 9;
const RULER_REACH = 24;

/** Queues one woodblock-like click at audio time `at`. */
function scheduleClick(ctx: AudioContext, at: number, accent: BeatAccent, offBeat: boolean) {
  if (accent === 0) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pitch = offBeat ? (accent === 3 ? 820 : 700) : accent === 3 ? 1560 : 1050;
    const peak = offBeat ? [0, 0.16, 0.32, 0.5][accent] : accent === 3 ? 0.6 : accent === 2 ? 0.42 : 0.2;
    const length = accent === 3 && !offBeat ? 0.09 : 0.06;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch * 1.5, at);
    osc.frequency.exponentialRampToValueAtTime(pitch, at + 0.012);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.01);
  } catch {
    // AudioContext may be unavailable in some environments
  }
}

/**
 * The song metronome: a pad for each beat of the bar that lights as it plays, a big tempo
 * with a sliding ruler, tap tempo, small beats in between (as the song's feel has them, to
 * start with), and accents (tap a beat, big or small, to step it through accent, normal, soft
 * and silent). Tempo, small beats and accents are session-only and never saved to the song.
 *
 * Beats sit on a fixed grid of page times. Clicks are queued a little ahead on the audio
 * clock, so they stay steady when the page is busy; the pads follow the same grid each frame.
 */
export default function VisualMetronome({ tempo, timeSignature, feel, className = '', isPlaying }: Props) {
  const { t } = useTranslation();
  const baseBpm = typeof tempo === 'number' && Number.isFinite(tempo) && tempo > 0
    ? clampBpm(tempo)
    : null;
  const beatsPerBar = useMemo(() => parseBeatsPerBar(timeSignature), [timeSignature]);

  const [bpm, setBpmState] = useState<number>(baseBpm ?? 80);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const songSplit = splitFor(feel, timeSignature);
  const [split, setSplit] = useState<Split>(songSplit);
  const [accents, setAccents] = useState<BeatAccent[]>(() => defaultAccents(beatsPerBar));
  const [offAccents, setOffAccents] = useState<BeatAccent[][]>(() => softOffBeats(beatsPerBar, songSplit));
  // What is sounding, counted in clicks (beats and the small ones between) since start; -1 before the first.
  const [clickCount, setClickCount] = useState(-1);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [tapFlash, setTapFlash] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const tapsRef = useRef<number[]>([]);
  const rulerDrag = useRef<{ x: number; carry: number } | null>(null);
  // The beat grid, read by the scheduler and the frame loop without restarting them.
  const grid = useRef({
    bpm,
    beatsPerBar,
    split,
    accents,
    offAccents,
    soundEnabled,
    /** Page time (performance.now) of beat 0. */
    start: 0,
    /** Next click still to be queued: its beat, and its place in the beat (0 = on it). */
    nextBeat: 0,
    nextPart: 0,
  });
  grid.current.beatsPerBar = beatsPerBar;
  grid.current.accents = accents;
  grid.current.offAccents = offAccents;
  grid.current.soundEnabled = soundEnabled;

  // The click is queued from a timer, which is not a user gesture — Safari would create the
  // AudioContext there in the suspended state and never play. Create (and resume) it from the
  // press that starts the beat or turns the sound on.
  function primeAudio() {
    setAudioSessionType('playback');
    if (!audioCtxRef.current) {
      void createResumedAudioContext()
        .then((ctx) => { audioCtxRef.current = ctx; })
        .catch(() => {});
    } else {
      resumeAudioContext(audioCtxRef.current);
    }
  }

  const setBpm = useCallback((value: number | ((previous: number) => number)) => {
    setBpmState((previous) => {
      const next = clampBpm(typeof value === 'function' ? value(previous) : value);
      const g = grid.current;
      if (next !== g.bpm) {
        // Keep the place in the bar: re-lay the grid so "now" sits at the same beat position.
        const now = performance.now();
        const position = (now - g.start) / (60000 / g.bpm);
        g.start = now - position * (60000 / next);
        g.bpm = next;
      }
      return next;
    });
  }, []);

  const changeSplit = useCallback((next: Split, beats: number) => {
    const g = grid.current;
    if (next !== g.split) {
      // Carry on from the first click of the new split after the last one queued.
      const due = g.nextBeat + (g.nextPart ? SPLITS[g.split][g.nextPart - 1].at : 0);
      const part = [0, ...SPLITS[next].map((off) => off.at)].findIndex((at) => Math.floor(due) + at >= due - 1e-6);
      g.nextBeat = Math.floor(due) + (part < 0 ? 1 : 0);
      g.nextPart = Math.max(0, part);
      g.split = next;
    }
    setSplit(next);
    setOffAccents(softOffBeats(beats, next));
  }, []);

  useEffect(() => {
    if (!baseBpm) return;
    setBpm(baseBpm);
  }, [baseBpm, setBpm]);

  useEffect(() => {
    setAccents(defaultAccents(beatsPerBar));
    changeSplit(songSplit, beatsPerBar);
  }, [beatsPerBar, songSplit, changeSplit]);

  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close();
    };
  }, []);

  // It keeps clicking with the app in the background: an update must not stop it.
  useEffect(() => (isRunning ? markReloadUnsafe() : undefined), [isRunning]);

  // Sync to external playback: start/stop and restart the bar on play
  useEffect(() => {
    if (isPlaying === undefined) return;
    setIsRunning(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    if (!isRunning) {
      setClickCount(-1);
      return;
    }
    const g = grid.current;
    g.start = performance.now() + 60;
    g.nextBeat = 0;
    g.nextPart = 0;

    const schedule = () => {
      const now = performance.now();
      const beatMs = 60000 / g.bpm;
      const ctx = audioCtxRef.current;
      for (;;) {
        const offs = SPLITS[g.split];
        const due = g.start + (g.nextBeat + (g.nextPart ? offs[g.nextPart - 1].at : 0)) * beatMs;
        if (due > now + LOOKAHEAD_MS) break;
        if (due >= now - 10 && g.soundEnabled && ctx && ctx.state === 'running') {
          const offBeat = g.nextPart > 0;
          const beat = g.nextBeat % g.beatsPerBar;
          const accent = offBeat ? g.offAccents[beat]?.[g.nextPart - 1] ?? 1 : g.accents[beat] ?? 2;
          // Allow for output latency so the click is heard as its pad lights.
          const at = ctx.currentTime + (due - now) / 1000 - (ctx.outputLatency || 0);
          scheduleClick(ctx, Math.max(ctx.currentTime, at), accent, offBeat);
        }
        g.nextPart += 1;
        if (g.nextPart > offs.length) {
          g.nextBeat += 1;
          g.nextPart = 0;
        }
      }
    };
    schedule();
    const timer = window.setInterval(schedule, SCHEDULE_EVERY_MS);

    let frame = 0;
    const follow = () => {
      const position = (performance.now() - g.start) / (60000 / g.bpm);
      const beat = Math.floor(position);
      const part = SPLITS[g.split].filter((off) => position - beat >= off.at).length;
      setClickCount(position < 0 ? -1 : beat * (SPLITS[g.split].length + 1) + part);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);

    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, [isRunning]);

  const live = isRunning && clickCount >= 0;
  const offBeats = SPLITS[split];
  const clicksPerBeat = offBeats.length + 1;
  const beatCount = live ? Math.floor(clickCount / clicksPerBeat) : -1;
  const activeBeat = live ? beatCount % beatsPerBar : -1;
  const clickInBeat = live ? clickCount % clicksPerBeat : -1;
  // The pad's flash fades over most of a beat, but never lingers past half a second.
  const flashMs = Math.min(500, Math.round((60000 / bpm) * 0.85));

  const handleTap = () => {
    const { taps, bpm: tapped } = addTap(tapsRef.current, performance.now());
    tapsRef.current = taps;
    if (tapped) setBpm(tapped);
    setTapFlash((n) => n + 1);
  };

  const commitEdit = () => {
    const parsed = Number.parseInt(editValue, 10);
    if (Number.isFinite(parsed) && parsed > 0) setBpm(parsed);
    setIsEditing(false);
  };

  const handleEditKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Enter') commitEdit();
    else if (e.key === 'Escape') setIsEditing(false);
  };

  const handleRulerKey = (e: ReactKeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) {
      e.preventDefault();
      setBpm((v) => v + step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setBpm(MIN_BPM);
    } else if (e.key === 'End') {
      e.preventDefault();
      setBpm(MAX_BPM);
    }
  };

  const rulerTicks = [];
  for (let mark = bpm - RULER_REACH; mark <= bpm + RULER_REACH; mark += 1) {
    if (mark < MIN_BPM || mark > MAX_BPM) continue;
    const size = mark % 10 === 0 ? ' is-ten' : mark % 5 === 0 ? ' is-five' : '';
    rulerTicks.push(
      <span
        key={mark}
        className={`metronome-ruler-tick${size}`}
        style={{ left: `calc(50% + ${(mark - bpm) * RULER_PX_PER_BPM}px)` }}
      >
        {mark % 10 === 0 && <span className="metronome-ruler-label">{mark}</span>}
      </span>,
    );
  }

  const columns = beatsPerBar <= 6 ? beatsPerBar : Math.ceil(beatsPerBar / 2);

  return (
    <div
      className={`metronome ${className}`.trim()}
      style={{ '--metronome-flash-ms': `${flashMs}ms` } as CSSProperties}
    >
      <div className="metronome-head">
        <div className="metronome-tempo">
          {isEditing ? (
            <input
              type="number"
              inputMode="numeric"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={handleEditKey}
              autoFocus
              className="metronome-tempo-input"
              min={MIN_BPM}
              max={MAX_BPM}
              aria-label={t('metronome.edit')}
            />
          ) : (
            <button
              type="button"
              className="metronome-tempo-value"
              onClick={() => { setEditValue(String(bpm)); setIsEditing(true); }}
              title={t('metronome.editTitle')}
              aria-label={`${t('metronome.edit')}: ${bpm} BPM`}
            >
              {bpm}
              <span className="metronome-tempo-unit">bpm</span>
            </button>
          )}
          <span className="metronome-tempo-marking">{tempoMarking(bpm)}</span>
        </div>
        <button
          type="button"
          className={`metronome-play${isRunning ? ' is-running' : ''}`}
          onClick={() => { primeAudio(); setIsRunning((value) => !value); }}
          aria-label={isRunning ? t('metronome.pause') : t('metronome.start')}
          title={isRunning ? t('metronome.pause') : t('metronome.start')}
        >
          {isRunning ? <Pause size={22} /> : <Play size={22} className="metronome-play-icon" />}
        </button>
      </div>

      <div
        className="metronome-ruler"
        role="slider"
        tabIndex={0}
        aria-label={t('metronome.tempo')}
        aria-valuemin={MIN_BPM}
        aria-valuemax={MAX_BPM}
        aria-valuenow={bpm}
        aria-valuetext={`${bpm} BPM`}
        title={t('metronome.rulerTitle')}
        onKeyDown={handleRulerKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          rulerDrag.current = { x: e.clientX, carry: 0 };
        }}
        onPointerMove={(e) => {
          const drag = rulerDrag.current;
          if (!drag) return;
          // The ruler moves with the finger: drag left to go faster.
          drag.carry += (drag.x - e.clientX) / RULER_PX_PER_BPM;
          drag.x = e.clientX;
          const whole = Math.trunc(drag.carry);
          if (whole) {
            drag.carry -= whole;
            setBpm((v) => v + whole);
          }
        }}
        onPointerUp={() => { rulerDrag.current = null; }}
        onPointerCancel={() => { rulerDrag.current = null; }}
      >
        {rulerTicks}
        <span className="metronome-ruler-needle" aria-hidden="true" />
      </div>

      <div className="metronome-pads" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {accents.map((accent, index) => {
          const isActive = index === activeBeat;
          return (
            <div key={`${beatsPerBar}-${index}`} className="metronome-beat">
              <button
                type="button"
                className={`metronome-pad${index === 0 ? ' is-downbeat' : ''}${isActive ? ' is-active' : ''}${accent === 0 ? ' is-silent' : ''}`}
                onClick={() => setAccents((previous) => previous.map((a, i) => (i === index ? nextAccent(a) : a)))}
                aria-label={t('metronome.beatLabel', { beat: index + 1, level: t(`metronome.${ACCENT_KEYS[accent]}`) })}
                title={t('metronome.padTitle')}
              >
                {isActive && <span key={beatCount} className="metronome-pad-flash" aria-hidden="true" />}
                <span className="metronome-pad-level" aria-hidden="true">
                  {[3, 2, 1].map((level) => (
                    <span key={level} className={`metronome-pad-bar${accent >= level ? ' is-on' : ''}`} />
                  ))}
                </span>
                <span className="metronome-pad-number" aria-hidden="true">{index + 1}</span>
              </button>
              {offBeats.length > 0 && (
                <div className="metronome-offbeats">
                  {offBeats.map((off, i) => {
                    const level = offAccents[index]?.[i] ?? 1;
                    return (
                      <button
                        key={off.label}
                        type="button"
                        data-level={ACCENT_KEYS[level]}
                        className={`metronome-offbeat${isActive && clickInBeat === i + 1 ? ' is-active' : ''}`}
                        onClick={() => setOffAccents((previous) => previous.map((beat, b) =>
                          (b === index ? beat.map((a, o) => (o === i ? nextAccent(a) : a)) : beat)))}
                        aria-label={t('metronome.offBeatLabel', { beat: index + 1, count: off.label, level: t(`metronome.${ACCENT_KEYS[level]}`) })}
                        title={t('metronome.offBeatTitle')}
                      >
                        {off.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="metronome-controls">
        <button
          type="button"
          // Alternates between two identical animations so each tap restarts the flash.
          className={`metronome-tap${tapFlash ? (tapFlash % 2 ? ' is-tapped' : ' is-tapped-again') : ''}`}
          onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button === 0) handleTap(); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTap(); } }}
          title={t('metronome.tapTitle')}
        >
          {t('metronome.tap')}
        </button>
        <div className="metronome-subdivisions" role="radiogroup" aria-label={t('metronome.subdivision')}>
          {SPLIT_KEYS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={split === option}
              className={split === option ? 'is-selected' : ''}
              onClick={() => { if (option !== split) changeSplit(option, beatsPerBar); }}
              aria-label={t(`metronome.${option}`)}
              title={t(`metronome.${option}`)}
            >
              {SPLIT_SYMBOLS[option]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`metronome-sound${soundEnabled ? ' is-active' : ''}`}
          onClick={() => { primeAudio(); setSoundEnabled((v) => !v); }}
          aria-label={soundEnabled ? t('metronome.disableSound') : t('metronome.enableSound')}
          aria-pressed={soundEnabled}
          title={soundEnabled ? t('metronome.soundOn') : t('metronome.soundOff')}
        >
          {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
      </div>
    </div>
  );
}
