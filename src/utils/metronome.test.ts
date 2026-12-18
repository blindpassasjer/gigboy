import { describe, expect, it } from 'vitest';
import { flashFor, MAX_FLASH_EVERY_BEAT_BPM } from './metronome';

describe('flashFor', () => {
  it('flashes every beat, beat one marked, at a moderate tempo', () => {
    expect(flashFor(0, 100, 4)).toEqual({ isDownbeat: true, durationMs: 360 });
    expect(flashFor(1, 100, 4)).toEqual({ isDownbeat: false, durationMs: 320 });
    expect(flashFor(4, 100, 4)?.isDownbeat).toBe(true);
  });

  it('leaves a dark gap between beats at any tempo up to the cap', () => {
    for (let bpm = 40; bpm <= MAX_FLASH_EVERY_BEAT_BPM; bpm += 5) {
      const beatMs = 60000 / bpm;
      for (let n = 0; n < 4; n += 1) {
        expect(flashFor(n, bpm, 4)!.durationMs).toBeLessThan(beatMs * 0.65);
      }
    }
  });

  it('flashes only beat one above the cap, still with a gap before the next bar', () => {
    expect(flashFor(1, 200, 4)).toBeNull();
    expect(flashFor(3, 200, 4)).toBeNull();
    const downbeat = flashFor(4, 200, 4)!;
    expect(downbeat.isDownbeat).toBe(true);
    expect(downbeat.durationMs).toBeLessThan((60000 / 200) * 4);
  });
});
