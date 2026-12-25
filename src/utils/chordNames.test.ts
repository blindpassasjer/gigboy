import { describe, expect, it } from 'vitest';
import { extractRecentChords, suggestChordNames } from './chordNames';

describe('chords already used in a song', () => {
  it('come most used first, then in the order they appear', () => {
    expect(extractRecentChords('[G]a [C]b [D]c [C]d')).toEqual(['C', 'G', 'D']);
  });
  it('do not include other text in brackets', () => {
    expect(extractRecentChords('[Chorus] [G]la [x2] [N.C.] stop')).toEqual(['G', 'N.C.']);
  });
  it('are kept to a handful', () => expect(extractRecentChords('[A][B][C][D]', 2)).toEqual(['A', 'B']));
});

describe('chord suggestions while typing', () => {
  it('put the chord itself first and its sharps last', () => {
    const names = suggestChordNames('a', 40);
    expect(names[0]).toBe('A');
    expect(names.indexOf('Am')).toBeLessThan(names.indexOf('A#'));
  });
  it('find chords by the end of their name too', () => expect(suggestChordNames('sus4', 40)).toContain('Dsus4'));
  it('find chords with flats', () => expect(suggestChordNames('Bb')).toContain('Bbm'));
  it('are empty with nothing typed', () => expect(suggestChordNames(' ')).toEqual([]));
});
