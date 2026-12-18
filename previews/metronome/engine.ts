import { useCallback, useEffect, useRef, useState } from 'react';

/** Per-beat accent: 3 = accent, 2 = normal, 1 = soft, 0 = silent. */
export type Accent = 0 | 1 | 2 | 3;
export const MIN_BPM = 30;
export const MAX_BPM = 260;
export const clampBpm = (v: number) => Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v)));

export function tempoName(bpm: number): string {
  if (bpm < 60) return 'Largo';
  if (bpm < 66) return 'Larghetto';
  if (bpm < 76) return 'Adagio';
  if (bpm < 108) return 'Andante';
  if (bpm < 120) return 'Moderato';
  if (bpm < 156) return 'Allegro';
  if (bpm < 176) return 'Vivace';
  if (bpm < 200) return 'Presto';
  return 'Prestissimo';
}

export function defaultAccents(beats: number): Accent[] {
  return Array.from({ length: beats }, (_, i) => (i === 0 ? 3 : 2));
}

/* Only one metronome on the page plays at a time. */
const stopOthers = new Set<(except: symbol) => void>();

let sharedCtx: AudioContext | null = null;
function audio(): AudioContext {
  if (!sharedCtx) sharedCtx = new AudioContext();
  void sharedCtx.resume();
  return sharedCtx;
}

/** A short woodblock-ish click. */
function click(ctx: AudioContext, at: number, level: number, sub: boolean) {
  if (level <= 0) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const freq = sub ? 700 : level === 3 ? 1560 : 1050;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq * 1.5, at);
  osc.frequency.exponentialRampToValueAtTime(freq, at + 0.012);
  const peak = sub ? 0.18 : level === 3 ? 0.6 : level === 2 ? 0.42 : 0.2;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + (level === 3 ? 0.09 : 0.06));
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.1);
}

export interface Frame {
  /** Beats since start, as a float (negative before the first beat). */
  pos: number;
  beat: number;
  frac: number;
  /** 0..1 through the bar. */
  barFrac: number;
}

const IDLE: Frame = { pos: 0, beat: 0, frac: 1, barFrac: 0 };

export function useMetronome(initialBpm: number, beatsPerBar: number) {
  const [bpm, setBpmState] = useState(initialBpm);
  const [running, setRunning] = useState(false);
  const [sound, setSound] = useState(true);
  const [subdiv, setSubdiv] = useState(1);
  const [accents, setAccents] = useState<Accent[]>(() => defaultAccents(beatsPerBar));
  const [frame, setFrame] = useState<Frame>(IDLE);
  const id = useRef(Symbol('metronome')).current;

  const live = useRef({ bpm, sound, subdiv, accents, beatsPerBar, start: 0, nextTick: 0 });
  live.current.sound = sound;
  live.current.subdiv = subdiv;
  live.current.accents = accents;
  live.current.beatsPerBar = beatsPerBar;

  useEffect(() => { setAccents(defaultAccents(beatsPerBar)); }, [beatsPerBar]);

  const setBpm = useCallback((value: number | ((v: number) => number)) => {
    setBpmState((prev) => {
      const next = clampBpm(typeof value === 'function' ? value(prev) : value);
      const l = live.current;
      if (next !== l.bpm) {
        // Keep the place in the bar when the tempo changes mid-play.
        const now = performance.now();
        const pos = (now - l.start) / (60000 / l.bpm);
        l.start = now - pos * (60000 / next);
        l.bpm = next;
      }
      return next;
    });
  }, []);

  const stop = useCallback(() => setRunning(false), []);
  const start = useCallback(() => {
    stopOthers.forEach((fn) => fn(id));
    audio();
    const l = live.current;
    l.start = performance.now() + 80;
    l.nextTick = 0;
    setRunning(true);
  }, [id]);
  const toggle = useCallback(() => (running ? stop() : start()), [running, start, stop]);

  useEffect(() => {
    const fn = (except: symbol) => { if (except !== id) setRunning(false); };
    stopOthers.add(fn);
    return () => { stopOthers.delete(fn); };
  }, [id]);

  // Scheduler: queue clicks a little ahead on the audio clock.
  useEffect(() => {
    if (!running) { setFrame(IDLE); return; }
    const ctx = audio();
    const timer = window.setInterval(() => {
      const l = live.current;
      const now = performance.now();
      const tickMs = 60000 / l.bpm / l.subdiv;
      // After a tempo change the grid moves: skip ticks that are already past.
      while (l.start + l.nextTick * tickMs < now - 5) l.nextTick += 1;
      while (l.start + l.nextTick * tickMs < now + 120) {
        const t = l.start + l.nextTick * tickMs;
        const isBeat = l.nextTick % l.subdiv === 0;
        const beat = Math.floor(l.nextTick / l.subdiv) % l.beatsPerBar;
        const level = l.accents[beat] ?? 2;
        if (l.sound) {
          const at = ctx.currentTime + (t - now) / 1000;
          if (isBeat) click(ctx, Math.max(ctx.currentTime, at), level, false);
          else if (level > 0) click(ctx, Math.max(ctx.currentTime, at), 1, true);
        }
        l.nextTick += 1;
      }
    }, 25);
    let raf = 0;
    const loop = () => {
      const l = live.current;
      const pos = (performance.now() - l.start) / (60000 / l.bpm);
      const whole = Math.floor(pos);
      const beat = ((whole % l.beatsPerBar) + l.beatsPerBar) % l.beatsPerBar;
      setFrame({ pos, beat, frac: pos - whole, barFrac: (beat + (pos - whole)) / l.beatsPerBar });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { window.clearInterval(timer); cancelAnimationFrame(raf); };
  }, [running]);

  // Tap tempo.
  const taps = useRef<number[]>([]);
  const tap = useCallback(() => {
    const now = performance.now();
    const recent = taps.current.filter((t) => now - t < 2500);
    recent.push(now);
    taps.current = recent.slice(-6);
    if (taps.current.length >= 2) {
      const gaps = taps.current.slice(1).map((t, i) => t - taps.current[i]);
      const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      setBpm(60000 / avg);
    }
    return taps.current.length;
  }, [setBpm]);

  const cycleAccent = useCallback((i: number) => {
    setAccents((prev) => prev.map((a, j) => (j === i ? (((a + 3) % 4) as Accent) : a)));
  }, []);

  return { bpm, setBpm, running, toggle, sound, setSound, subdiv, setSubdiv, accents, cycleAccent, tap, frame };
}

export type Metronome = ReturnType<typeof useMetronome>;
