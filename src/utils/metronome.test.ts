import { describe, expect, it } from 'vitest';
import {
  addTap,
  clampBpm,
  pulseBar,
  defaultAccents,
  flashFor,
  MAX_FLASH_EVERY_BEAT_BPM,
  nextAccent,
  parseBeatsPerBar,
  tempoMarking,
  TAP_RESET_MS,
} from './metronome';

describe('parseBeatsPerBar', () => {
  it('reads the top number of the time signature', () => {
    expect(parseBeatsPerBar('3/4')).toBe(3);
    expect(parseBeatsPerBar('7 / 8')).toBe(7);
    expect(parseBeatsPerBar(undefined)).toBe(4);
    expect(parseBeatsPerBar('nonsense')).toBe(4);
    expect(parseBeatsPerBar('19/8')).toBe(12);
  });
});

describe('clampBpm', () => {
  it('rounds and keeps the tempo in range', () => {
    expect(clampBpm(96.4)).toBe(96);
    expect(clampBpm(5)).toBe(30);
    expect(clampBpm(999)).toBe(300);
    expect(clampBpm(Number.NaN)).toBe(30);
  });
});

describe('accents', () => {
  it('accents beat one by default', () => {
    expect(defaultAccents(4)).toEqual([3, 2, 2, 2]);
  });

  it('steps accent → normal → soft → silent and round again', () => {
    expect(nextAccent(3)).toBe(2);
    expect(nextAccent(2)).toBe(1);
    expect(nextAccent(1)).toBe(0);
    expect(nextAccent(0)).toBe(3);
  });
});

describe('addTap', () => {
  it('needs two taps before it gives a tempo', () => {
    const first = addTap([], 1000);
    expect(first.bpm).toBeNull();
    const second = addTap(first.taps, 1500);
    expect(second.bpm).toBe(120);
  });

  it('averages the recent taps', () => {
    let taps: number[] = [];
    let bpm: number | null = null;
    for (const t of [0, 600, 1210, 1800, 2400]) ({ taps, bpm } = addTap(taps, t));
    expect(bpm).toBe(100);
  });

  it('starts a new count after a pause', () => {
    const { taps } = addTap([0, 500], 500 + TAP_RESET_MS + 1);
    expect(taps).toHaveLength(1);
  });
});

describe('tempoMarking', () => {
  it('names the tempo', () => {
    expect(tempoMarking(50)).toBe('Largo');
    expect(tempoMarking(96)).toBe('Andante');
    expect(tempoMarking(140)).toBe('Allegro');
    expect(tempoMarking(220)).toBe('Prestissimo');
  });
});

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

describe('pulseBar', () => {
  it('lights each beat at once, beat one strongest, and fades within the flash time', () => {
    const steps = pulseBar(120, 4); // 500 ms beats, 2 s bar
    expect(steps[0]).toEqual({ offset: 0, level: 1, isDownbeat: true });
    // Beat one fades over 300 ms (60% of the beat), as the edge flash does.
    expect(steps[1]).toEqual({ offset: 0.15, level: 0, isDownbeat: true });
    // Beat two: held at rest up to the beat, then lit at once.
    expect(steps[2]).toEqual({ offset: 0.25, level: 0, isDownbeat: false });
    expect(steps[3]).toEqual({ offset: 0.25, level: 0.6, isDownbeat: false });
    expect(steps.filter((s) => s.level > 0)).toHaveLength(4);
    expect(steps[steps.length - 1].offset).toBe(1);
  });

  it('keeps offsets in order', () => {
    for (const [bpm, beats] of [[40, 3], [100, 4], [180, 7], [240, 4]]) {
      const offsets = pulseBar(bpm, beats).map((s) => s.offset);
      expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
    }
  });

  it('lights beat one only above 180 BPM', () => {
    const lit = pulseBar(200, 4).filter((s) => s.level > 0);
    expect(lit).toEqual([{ offset: 0, level: 1, isDownbeat: true }]);
  });
});
