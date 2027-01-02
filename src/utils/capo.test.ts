import { describe, expect, it } from 'vitest';
import { capoMovesSong, NO_CAPO, setCapoMovesSong, stepCapo, type CapoChange, type MyCapo } from './capo';

function steps(capo: MyCapo, transpose: number, by: 1 | -1, times: number, canMoveSong = true): CapoChange {
  let now: CapoChange = { capo, transpose };
  for (let i = 0; i < times; i += 1) now = stepCapo(now.capo, now.transpose, by, canMoveSong)!;
  return now;
}

describe('a capo that moves the song', () => {
  it('takes the key along, keeps the chords, and brings the key back', () => {
    const on = steps(NO_CAPO, 0, 1, 2);
    expect(on.transpose).toBe(2);
    expect(on.transpose - on.capo.fret).toBe(0);
    expect(steps(on.capo, on.transpose, -1, 2)).toEqual({ capo: NO_CAPO, transpose: 0 });
  });

  it('leaves the key alone for a second guitarist, also once their chords match the original', () => {
    const second = steps(NO_CAPO, 2, 1, 3);
    expect(second.transpose).toBe(2);
    expect(second.capo.fret).toBe(3);
    expect(capoMovesSong(steps(NO_CAPO, 2, 1, 2).capo, 2)).toBe(false);
  });

  it('does not undo a key someone else has set since', () => {
    const { capo } = steps(NO_CAPO, 0, 1, 2);
    expect(steps(capo, 0, -1, 2).transpose).toBe(0);
    expect(steps(capo, 5, -1, 2).transpose).toBe(5);
  });

  it('moves the key by the capo when ticked and unticked, from any key', () => {
    const shapesOnly: MyCapo = { fret: 2, movesSong: false, movedFrom: 0 };
    const ticked = setCapoMovesSong(shapesOnly, -3, true)!;
    expect(ticked.transpose).toBe(-1);
    expect(capoMovesSong(ticked.capo, ticked.transpose)).toBe(true);
    expect(steps(ticked.capo, ticked.transpose, -1, 2).transpose).toBe(-3);
    expect(setCapoMovesSong(ticked.capo, -1, false)!.transpose).toBe(-3);
  });

  it('does not move the song twice when ticked again after the key was changed', () => {
    const { capo } = steps(NO_CAPO, 0, 1, 2);
    const again = setCapoMovesSong(capo, 3, true)!;
    expect(again.transpose).toBe(3);
    expect(capoMovesSong(again.capo, 3)).toBe(true);
    expect(setCapoMovesSong(capo, 0, true)!.transpose).toBe(2);
  });

  it('sees a capo and key raised by hand as one that moves the song', () => {
    expect(capoMovesSong({ fret: 2, movesSong: null, movedFrom: 0 }, 2)).toBe(true);
    expect(capoMovesSong({ fret: 2, movesSong: null, movedFrom: 0 }, 0)).toBe(false);
  });

  it('stops at the ends, and never moves the key for someone who may not', () => {
    expect(stepCapo(NO_CAPO, 0, -1, true)).toBeNull();
    expect(stepCapo({ fret: 11, movesSong: true, movedFrom: 0 }, 11, 1, true)).toBeNull();
    expect(setCapoMovesSong({ fret: 4, movesSong: false, movedFrom: 0 }, 9, true)).toBeNull();
    expect(steps(NO_CAPO, 0, 1, 2, false)).toEqual({ capo: { ...NO_CAPO, fret: 2 }, transpose: 0 });
  });
});
