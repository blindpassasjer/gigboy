import { describe, expect, it } from 'vitest';
import {
  InTuneTracker,
  PitchSmoother,
  TUNINGS,
  TUNING_PRESETS,
  detectPitch,
  downsample,
  findTuning,
  frequencyToMidiFloat,
  headstockLayout,
  nextUntunedString,
  pickString,
} from './tuner';

const SAMPLE_RATE = 48000;

/** A plucked-string-like tone: fundamental plus a few harmonics, optional noise. */
function tone(frequency: number, { noise = 0, size = 2048 } = {}): Float32Array {
  const buffer = new Float32Array(size);
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let i = 0; i < size; i += 1) {
    const time = i / SAMPLE_RATE;
    buffer[i] = 0.5 * Math.sin(2 * Math.PI * frequency * time)
      + 0.25 * Math.sin(2 * Math.PI * 2 * frequency * time)
      + 0.1 * Math.sin(2 * Math.PI * 3 * frequency * time)
      + noise * random();
  }
  return buffer;
}

function centsBetween(a: number, b: number): number {
  return 1200 * Math.log2(a / b);
}

describe('detectPitch', () => {
  it.each([55, 82.41, 110, 146.83, 196, 246.94, 329.63, 440])('finds %f Hz within 3 cents', (frequency) => {
    const result = detectPitch(tone(frequency), SAMPLE_RATE);
    expect(result).not.toBeNull();
    expect(Math.abs(centsBetween(result!.frequency, frequency))).toBeLessThan(3);
    expect(result!.clarity).toBeGreaterThan(0.8);
  });

  it.each([41.2, 82.41, 329.63, 440, 880])('finds %f Hz within 3 cents from a downsampled 4096 window', (frequency) => {
    const result = detectPitch(downsample(tone(frequency, { size: 4096 }), 2), SAMPLE_RATE / 2);
    expect(result).not.toBeNull();
    expect(Math.abs(centsBetween(result!.frequency, frequency))).toBeLessThan(3);
  });

  it('returns null for silence', () => {
    expect(detectPitch(new Float32Array(2048), SAMPLE_RATE)).toBeNull();
  });

  it('gives noise a low clarity', () => {
    const noise = tone(1, { noise: 1 });
    for (let i = 0; i < noise.length; i += 1) noise[i] -= 0.5 * Math.sin(2 * Math.PI * i / SAMPLE_RATE);
    const result = detectPitch(noise, SAMPLE_RATE);
    expect(result === null || result.clarity < 0.8).toBe(true);
  });
});

describe('PitchSmoother', () => {
  it('ignores a one-frame octave jump', () => {
    const smoother = new PitchSmoother();
    for (let frame = 0; frame < 10; frame += 1) smoother.update(40, frame * 16);
    const value = smoother.update(52, 160);
    expect(value).toBeCloseTo(40, 5);
  });

  it('settles a jittery reading to a steady value', () => {
    const smoother = new PitchSmoother();
    const readings: number[] = [];
    for (let frame = 0; frame < 60; frame += 1) {
      const jitter = (frame % 2 === 0 ? 1 : -1) * 0.08; // ±8 cents every frame
      readings.push(smoother.update(45 + jitter, frame * 16)!);
    }
    const tail = readings.slice(-20);
    const spread = Math.max(...tail) - Math.min(...tail);
    expect(spread * 100).toBeLessThan(2);
  });

  it('snaps to a new note instead of sliding across', () => {
    const smoother = new PitchSmoother();
    for (let frame = 0; frame < 10; frame += 1) smoother.update(40, frame * 16);
    let value: number | null = null;
    for (let frame = 10; frame < 16; frame += 1) value = smoother.update(45, frame * 16);
    expect(value).toBeCloseTo(45, 5);
  });

  it('holds the last value through a short dropout and clears after a long one', () => {
    const smoother = new PitchSmoother({ holdMs: 400 });
    smoother.update(50, 0);
    expect(smoother.update(null, 200)).toBe(50);
    expect(smoother.update(null, 500)).toBeNull();
  });
});

describe('InTuneTracker', () => {
  it('uses hysteresis and confirms after holding', () => {
    const tracker = new InTuneTracker({ enterCents: 4, exitCents: 8, confirmMs: 600 });
    expect(tracker.update(6, 0).inTune).toBe(false);
    expect(tracker.update(3, 100)).toEqual({ inTune: true, confirmed: false });
    expect(tracker.update(7, 300).inTune).toBe(true); // within exit band, stays green
    expect(tracker.update(-2, 700)).toEqual({ inTune: true, confirmed: true });
    expect(tracker.update(9, 800).inTune).toBe(false);
  });
});

describe('pickString', () => {
  const guitar = TUNINGS.guitar;

  it('picks the nearest open string', () => {
    expect(pickString(frequencyToMidiFloat(82), guitar, null)).toBe(0);
    expect(pickString(frequencyToMidiFloat(108), guitar, null)).toBe(1);
    expect(pickString(frequencyToMidiFloat(330), guitar, null)).toBe(5);
  });

  it('sticks with the current string near the midpoint', () => {
    // 42.6 is slightly nearer A2 (45) than E2 (40), but not by enough to switch.
    expect(pickString(42.6, guitar, 0)).toBe(0);
    expect(pickString(43.5, guitar, 0)).toBe(1);
  });

  it('gives up far from every string', () => {
    expect(pickString(30, guitar, null)).toBeNull();
    expect(pickString(80, guitar, null)).toBeNull();
  });
});

describe('tuning presets', () => {
  it('starts every instrument on its standard tuning', () => {
    expect(TUNING_PRESETS.guitar[0].strings).toBe(TUNINGS.guitar);
    expect(TUNING_PRESETS.bass[0].strings).toBe(TUNINGS.bass);
    expect(TUNING_PRESETS.ukulele[0].strings).toBe(TUNINGS.ukulele);
  });

  it('labels drop D and falls back to standard for an unknown tuning', () => {
    expect(findTuning('guitar', 'dropD').strings.map((s) => s.label)).toEqual(['D2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(findTuning('guitar', 'nope').id).toBe('standard');
    expect(findTuning('bass', 'dadgad').id).toBe('standard');
  });

  it('gives every preset a unique id per instrument', () => {
    for (const presets of Object.values(TUNING_PRESETS)) {
      const ids = presets.map((preset) => preset.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('headstockLayout', () => {
  it('puts a guitar on a 3+3 head with the low E peg nearest the nut', () => {
    expect(headstockLayout(6)).toEqual({ left: [2, 1, 0], right: [3, 4, 5] });
  });

  it('puts the extra string of an odd count on the left', () => {
    expect(headstockLayout(5)).toEqual({ left: [2, 1, 0], right: [3, 4] });
    expect(headstockLayout(4)).toEqual({ left: [1, 0], right: [2, 3] });
  });
});

describe('nextUntunedString', () => {
  it('moves on to the next string that still needs tuning, wrapping round', () => {
    expect(nextUntunedString(6, new Set([0]), 0)).toBe(1);
    expect(nextUntunedString(6, new Set([0, 1, 5]), 5)).toBe(2);
    expect(nextUntunedString(4, new Set([0, 1, 2, 3]), 1)).toBeNull();
  });
});
