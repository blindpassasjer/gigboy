/**
 * A member's own capo on one song. By default it's only noted: neither the band's key nor the
 * chords change. With `movesSong` the capo transposes the song: the band's key follows it up
 * and down, and this member keeps the chords they play while the others see the new key.
 */
export interface MyCapo {
  /** 0 = no capo. */
  fret: number;
  movesSong: boolean;
  /** The band's transpose before this capo moved it. */
  movedFrom: number;
}

export const NO_CAPO: MyCapo = { fret: 0, movesSong: false, movedFrom: 0 };
const MAX_CAPO = 12;
const MAX_TRANSPOSE = 11;

/** The capo, and the band's transpose that goes with it. */
export interface CapoChange { capo: MyCapo; transpose: number }

/** How far below the band's key this member's chords are. */
export function capoShift(capo?: Pick<MyCapo, 'fret' | 'movesSong'>): number {
  return capo?.movesSong ? capo.fret : 0;
}

/** Whether the key is still where this capo put it. If someone has changed it since, their key stays. */
function keyFollows({ fret, movesSong, movedFrom }: MyCapo, transpose: number): boolean {
  return movesSong && (fret === 0 || transpose - fret === movedFrom);
}

/** One fret up or down, or null when the capo or the key is at its end. */
export function stepCapo(capo: MyCapo, transpose: number, by: 1 | -1, canEditKey: boolean): CapoChange | null {
  const fret = capo.fret + by;
  if (fret < 0 || fret > MAX_CAPO) return null;
  if (!canEditKey || !keyFollows(capo, transpose)) return { capo: { ...capo, fret }, transpose };
  if (Math.abs(transpose + by) > MAX_TRANSPOSE) return null;
  return { capo: { ...capo, fret, movedFrom: transpose - capo.fret }, transpose: transpose + by };
}

/** Ticks or unticks "Capo moves the song", which moves the key by the capo that's on. Null when it can't go that far. */
export function setCapoMovesSong(capo: MyCapo, transpose: number, movesSong: boolean): CapoChange | null {
  if (!movesSong) {
    const back = keyFollows(capo, transpose) ? capo.fret : 0;
    return { capo: { ...capo, movesSong, movedFrom: 0 }, transpose: transpose - back };
  }
  if (Math.abs(transpose + capo.fret) > MAX_TRANSPOSE) return null;
  return { capo: { ...capo, movesSong, movedFrom: transpose }, transpose: transpose + capo.fret };
}
