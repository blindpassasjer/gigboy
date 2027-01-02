/**
 * A member's own capo on one song. With `movesSong` the capo transposes the song: the band's
 * key follows it up and down, and this member's chords stay as they were. Without it, the key
 * stays and the chords turn into the shapes played above the capo.
 */
export interface MyCapo {
  /** 0 = no capo. */
  fret: number;
  /** Null until the member has decided, see `capoMovesSong`. */
  movesSong: boolean | null;
  /** The band's transpose before this capo moved it. */
  movedFrom: number;
}

export const NO_CAPO: MyCapo = { fret: 0, movesSong: null, movedFrom: 0 };
export const MAX_CAPO = 12;
const MAX_TRANSPOSE = 11;

/** The capo, and the band's transpose that goes with it. */
export interface CapoChange { capo: MyCapo; transpose: number }

/**
 * Whether the band's key follows this capo. Undecided members move the song only while it's in
 * its original key, so a second guitarist's capo doesn't move it again. Once someone else has
 * changed the key, it no longer follows, so taking the capo off can't undo their change.
 */
export function capoMovesSong({ fret, movesSong, movedFrom }: MyCapo, transpose: number): boolean {
  if (movesSong === false) return false;
  return transpose - fret === (movesSong ? movedFrom : 0);
}

/** One fret up or down, or null when the capo or the key is at its end. */
export function stepCapo(capo: MyCapo, transpose: number, by: 1 | -1, canMoveSong: boolean): CapoChange | null {
  const fret = capo.fret + by;
  if (fret < 0 || fret > MAX_CAPO) return null;
  if (!canMoveSong) return { capo: { ...capo, fret }, transpose };
  if (!capoMovesSong(capo, transpose)) return { capo: { ...capo, fret, movesSong: false }, transpose };
  if (Math.abs(transpose + by) > MAX_TRANSPOSE) return null;
  return {
    // Off again: the next capo starts undecided.
    capo: fret === 0 ? NO_CAPO : { fret, movesSong: true, movedFrom: transpose - capo.fret },
    transpose: transpose + by,
  };
}

/**
 * Ticks or unticks "Capo moves the song", which moves the key by the capo that's on. Null when
 * it can't go that far. A capo that had already moved the song before someone else changed the
 * key isn't counted twice: ticking it again only makes it follow from the new key.
 */
export function setCapoMovesSong(capo: MyCapo, transpose: number, movesSong: boolean): CapoChange | null {
  if (movesSong && capo.movesSong && transpose !== 0) {
    return { capo: { ...capo, movedFrom: transpose - capo.fret }, transpose };
  }
  const next = transpose + (movesSong ? capo.fret : -capo.fret);
  if (Math.abs(next) > MAX_TRANSPOSE) return null;
  return { capo: { ...capo, movesSong, movedFrom: movesSong ? transpose : 0 }, transpose: next };
}
