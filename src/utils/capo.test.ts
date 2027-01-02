import { describe, expect, it } from 'vitest';
import { capoShift, NO_CAPO, setCapoMovesSong, stepCapo, type CapoChange, type MyCapo } from './capo';

const TICKED: MyCapo = { ...NO_CAPO, movesSong: true };

function steps(capo: MyCapo, transpose: number, by: 1 | -1, times: number): CapoChange {
  let now: CapoChange = { capo, transpose };
  for (let i = 0; i < times; i += 1) now = stepCapo(now.capo, now.transpose, by, true)!;
  return now;
}

describe('my capo', () => {
  it('changes neither the key nor the chords by default', () => {
    const { capo, transpose } = steps(NO_CAPO, 0, 1, 2);
    expect(capo.fret).toBe(2);
    expect(transpose).toBe(0);
    expect(capoShift(capo)).toBe(0);
  });

  it('takes the key along when ticked, keeps the chords, and brings the key back', () => {
    const on = steps(TICKED, -3, 1, 2);
    expect(on.transpose).toBe(-1);
    expect(on.transpose - capoShift(on.capo)).toBe(-3);
    expect(steps(on.capo, on.transpose, -1, 2)).toMatchObject({ capo: { fret: 0, movesSong: true }, transpose: -3 });
  });

  it('moves the key by the capo that is on when ticked, and back when unticked', () => {
    const ticked = setCapoMovesSong({ ...NO_CAPO, fret: 2 }, 0, true)!;
    expect(ticked.transpose).toBe(2);
    expect(ticked.transpose - capoShift(ticked.capo)).toBe(0);
    expect(setCapoMovesSong(ticked.capo, 2, false)).toEqual({ capo: { ...NO_CAPO, fret: 2 }, transpose: 0 });
  });

  it('leaves alone a key someone else has set since', () => {
    const { capo } = steps(TICKED, 0, 1, 2);
    expect(steps(capo, 5, -1, 2).transpose).toBe(5);
    expect(setCapoMovesSong(capo, 0, false)!.transpose).toBe(0);
    // With the capo off, the next one moves the song from there.
    expect(steps(steps(capo, 5, -1, 2).capo, 5, 1, 1).transpose).toBe(6);
  });

  it('stops at the ends, and never moves the key for someone who may not', () => {
    expect(stepCapo(NO_CAPO, 0, -1, true)).toBeNull();
    expect(stepCapo({ ...TICKED, fret: 11 }, 11, 1, true)).toBeNull();
    expect(setCapoMovesSong({ ...NO_CAPO, fret: 4 }, 9, true)).toBeNull();
    expect(stepCapo(TICKED, 0, 1, false)!.transpose).toBe(0);
  });
});
