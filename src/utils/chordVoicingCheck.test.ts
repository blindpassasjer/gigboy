import { describe, expect, it } from 'vitest';
import { checkVoicingAgainstChordName } from './chordVoicingCheck';

const check = checkVoicingAgainstChordName;

describe('checking a voicing against its chord name', () => {
  it('accepts another way to play the same notes', () => {
    expect(check('guitar', 'G', [3, 2, 0, 0, 3, 3])).toEqual({ matches: true });
    expect(check('guitar', 'Bb', [-1, 1, 3, 3, 3, 1])).toEqual({ matches: true });
  });
  it('suggests the chord the notes make instead', () => {
    expect(check('guitar', 'Am', [-1, 0, 2, 2, 2, 0])).toEqual({ matches: false, suggestedName: 'A' });
    expect(check('ukulele', 'C', [0, 0, 0, 2])).toEqual({ matches: false, suggestedName: 'Cmaj7' });
  });
  it('suggests nothing for notes that make no known chord', () => {
    expect(check('guitar', 'G', [3, 3, 3, 3, 3, 3])).toEqual({ matches: false, suggestedName: undefined });
  });
  it('says nothing about chords it does not know', () => expect(check('guitar', 'Gdim7', [0, 0, 0, 0, 0, 0])).toEqual({ matches: true }));
  it('ignores strings that are not played', () => expect(check('guitar', 'E', [0, 2, 2, 1, -1, -1])).toEqual({ matches: true }));
});
