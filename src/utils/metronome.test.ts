import { describe, expect, it } from 'vitest';
import { addTap, clampBpm, defaultAccents, nextAccent, parseBeatsPerBar, tempoMarking, TAP_RESET_MS } from './metronome';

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
