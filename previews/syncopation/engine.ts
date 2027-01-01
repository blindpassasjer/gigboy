import { useEffect, useRef, useState } from 'react';
import { createResumedAudioContext } from '../../src/lib/webAudio';

/** One sound of the bar. `at` is in beats from the bar's start. */
export interface Tick { at: number; beat: number; label: string; big: boolean; loud: boolean }

export type Feel = 'straight' | 'eighths' | 'sixteenths' | 'swing';
const SMALL: Record<Feel, [number, string][]> = {
  straight: [],
  eighths: [[0.5, '&']],
  sixteenths: [[0.25, 'e'], [0.5, '&'], [0.75, 'a']],
  swing: [[2 / 3, '&']],
};

export function barOf(beats: number, feel: Feel, loud?: Set<string>): Tick[] {
  return Array.from({ length: beats }, (_, beat) => [
    { at: beat, beat, label: String(beat + 1), big: true, loud: beat === 0 || Boolean(loud?.has(`${beat}:0`)) },
    ...SMALL[feel].map(([offset, label], i) => ({
      at: beat + offset, beat, label, big: false, loud: Boolean(loud?.has(`${beat}:${i + 1}`)),
    })),
  ]).flat();
}

function click(ctx: AudioContext, at: number, tick: Tick, first: boolean) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const pitch = first ? 1560 : tick.big ? 1050 : tick.loud ? 820 : 700;
  const peak = first ? 0.6 : tick.loud ? 0.55 : tick.big ? 0.36 : 0.15;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitch * 1.5, at);
  osc.frequency.exponentialRampToValueAtTime(pitch, at + 0.012);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.09);
}

/** Plays `bar` round and round, or for `bars` bars; gives the tick sounding now. */
export function usePlayer(bar: Tick[], beats: number, bpm: number) {
  const [run, setRun] = useState<{ kind: 'loop' | 'countIn'; bars: number } | null>(null);
  const [now, setNow] = useState({ bar: -1, tick: -1 });
  const ctxRef = useRef<AudioContext | null>(null);
  const live = useRef({ bar, beats, bpm });
  live.current = { bar, beats, bpm };

  const play = (kind: 'loop' | 'countIn', bars = Infinity) => {
    if (!ctxRef.current) void createResumedAudioContext().then((ctx) => { ctxRef.current = ctx; }).catch(() => {});
    setRun({ kind, bars });
  };

  // A changed tempo, metre or feel starts the bar again.
  const key = JSON.stringify([bar, bpm]);
  useEffect(() => {
    setNow({ bar: -1, tick: -1 });
    if (!run) return;
    const song = live.current;
    const beatMs = 60000 / song.bpm;
    const start = performance.now() + 250;
    const timeOf = (n: number) =>
      start + (Math.floor(n / song.bar.length) * song.beats + song.bar[n % song.bar.length].at) * beatMs;
    const total = run.bars * song.bar.length;
    let queued = 0;
    let shown = -1;
    const timer = window.setInterval(() => {
      const t = performance.now();
      const ctx = ctxRef.current;
      for (; queued < total && timeOf(queued) < t + 150; queued += 1) {
        const tick = song.bar[queued % song.bar.length];
        if (ctx?.state === 'running' && timeOf(queued) > t - 10) {
          click(ctx, Math.max(ctx.currentTime, ctx.currentTime + (timeOf(queued) - t) / 1000 - (ctx.outputLatency || 0)), tick, tick.at === 0);
        }
      }
    }, 25);
    let raf = 0;
    const follow = () => {
      const t = performance.now();
      while (shown + 1 < total && timeOf(shown + 1) <= t) shown += 1;
      if (t >= start + run.bars * song.beats * beatMs) { setRun(null); return; }
      if (shown >= 0) {
        const next = { bar: Math.floor(shown / song.bar.length), tick: shown % song.bar.length };
        setNow((old) => (old.bar === next.bar && old.tick === next.tick ? old : next));
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => { window.clearInterval(timer); cancelAnimationFrame(raf); };
  }, [run, key]);

  return { kind: run?.kind ?? null, now, play, stop: () => setRun(null) };
}
