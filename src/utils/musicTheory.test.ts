import { describe, expect, it } from 'vitest';
import { diatonicChords } from './musicTheory';

describe('the chords of a key', () => {
  it.each([
    ['C', 'C Dm Em F G Am Bdim'],
    ['G', 'G Am Bm C D Em F#dim'],
    ['Eb', 'Eb Fm Gm Ab Bb Cm Ddim'],
    ['Am', 'Am Bdim C Dm Em F G'],
    ['F#m', 'F#m G#dim A Bm C#m D E'],
    ['Bbm', 'Bbm Cdim Db Ebm Fm Gb Ab'],
    ['H', 'B C#m D#m E F# G#m A#dim'],
    ['Emin', 'Em F#dim G Am Bm C D'],
    ['Amaj', 'A Bm C#m D E F#m G#dim'],
  ])('%s: %s', (key, chords) => expect(diatonicChords(key).join(' ')).toBe(chords));

  it.each([
    ['F', 'F Gm Am Bb C Dm Edim'],
    ['Dm', 'Dm Edim F Gm Am Bb C'],
    ['Gm', 'Gm Adim Bb Cm Dm Eb F'],
    ['Cm', 'Cm Ddim Eb Fm Gm Ab Bb'],
    ['Fm', 'Fm Gdim Ab Bbm Cm Db Eb'],
  ])('%s is written with flats: %s', (key, chords) => expect(diatonicChords(key).join(' ')).toBe(chords));

  it.each(['', '?', 'loud'])('"%s" is not a key', (key) => expect(diatonicChords(key)).toEqual([]));
});
