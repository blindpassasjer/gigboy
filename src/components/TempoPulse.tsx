import { useEffect, useMemo, useRef } from 'react';
import { parseBeatsPerBar, pulseBar } from '../utils/metronome';

interface Props {
  bpm: number;
  timeSignature?: string;
  /** Also light a ring round the parent (a badge); otherwise only the dot. */
  ring?: boolean;
}

const DOT_REST = 0.25;
const RING_REST = 0.15;

/**
 * The beating dot (and ring) on a tempo badge. It pulses like the Concert Mode edge flash:
 * on the beat, fading quickly, beat one of the bar stronger and in the beat-one colour, and
 * above 180 BPM on beat one only (see pulseBar).
 *
 * Driven by the Web Animations API, since the keyframes depend on the tempo and time
 * signature. Only opacity and transform animate, so the GPU runs it without repainting
 * (a setlist shows one per song). Every pulse starts at the page's time zero, so badges with
 * the same tempo beat together. With reduced motion (or no Web Animations) the dot stays still.
 */
export default function TempoPulse({ bpm, timeSignature, ring = false }: Props) {
  const ringRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const downbeatRef = useRef<HTMLSpanElement>(null);
  const beatsPerBar = useMemo(() => parseBeatsPerBar(timeSignature), [timeSignature]);

  useEffect(() => {
    if (!(bpm > 0) || !Number.isFinite(bpm)) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const steps = pulseBar(bpm, beatsPerBar);
    const duration = (60000 / bpm) * beatsPerBar;
    const animations: Animation[] = [];
    const run = (el: HTMLElement | null, keyframes: Keyframe[]) => {
      if (!el || typeof el.animate !== 'function') return;
      const animation = el.animate(keyframes, { duration, iterations: Infinity, easing: 'linear' });
      animation.startTime = 0;
      animations.push(animation);
    };
    // ease-out within each fade, like the flash's.
    const frame = (offset: number, props: Keyframe, fading: boolean): Keyframe => ({
      offset, ...props, easing: fading ? 'ease-out' : 'linear',
    });
    run(dotRef.current, steps.map((s) => frame(s.offset, {
      opacity: s.level ? 1 : DOT_REST,
      transform: `scale(${s.level ? 1 + 0.5 * s.level : 1})`,
    }, s.level > 0)));
    // The beat-one colour sits over the dot and shows on beat one only.
    run(downbeatRef.current, steps.map((s) => frame(s.offset, {
      opacity: s.isDownbeat && s.level ? 1 : 0,
      transform: `scale(${s.level ? 1 + 0.5 * s.level : 1})`,
    }, s.level > 0)));
    if (ring) {
      run(ringRef.current, steps.map((s) => frame(s.offset, {
        opacity: s.level ? s.level : RING_REST,
      }, s.level > 0)));
    }
    return () => animations.forEach((a) => a.cancel());
  }, [bpm, beatsPerBar, ring]);

  return (
    <>
      {ring && <span ref={ringRef} className="tempo-pulse-ring" aria-hidden="true" />}
      <span className="tempo-pulse-dot" aria-hidden="true">
        <span ref={dotRef} className="tempo-pulse-dot-beat" />
        <span ref={downbeatRef} className="tempo-pulse-dot-downbeat" />
      </span>
    </>
  );
}
