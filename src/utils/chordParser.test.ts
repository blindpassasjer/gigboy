import { describe, expect, it } from 'vitest';
import { bandKey, convertChordNotation, lineHasChords, parseChordPro, replaceChordOccurrence, transposeChord, transposeKey } from './chordParser';

describe('transposeChord', () => {
  it.each([
    ['C', 2, 'D'],
    ['B', 1, 'C'],
    ['C', -1, 'B'],
    ['F#m7', 3, 'Am7'],
    ['Bb', 2, 'C'],
    ['Eb', 3, 'Gb'],
    ['D/F#', 2, 'E/G#'],
    ['C6/9', 2, 'D6/9'],
    ['G7sus4', -5, 'D7sus4'],
    ['Cb', 1, 'C'],
    ['E', 14, 'F#'],
    ['N.C.', 5, 'N.C.'],
  ])('%s by %i is %s', (chord, semitones, expected) => expect(transposeChord(chord, semitones)).toBe(expected));

  it.each([
    ['B♭', 2, 'C'],
    ['F♯m', 1, 'Gm'],
    ['C/B♭', 2, 'D/C'],
    ['Cm7♭5', 2, 'Dm7♭5'],
  ])('reads the music signs in %s', (chord, semitones, expected) =>
    expect(transposeChord(chord, semitones)).toBe(expected));

  it('leaves a chord as written when nothing is transposed', () => expect(transposeChord('B♭', 0)).toBe('B♭'));
});

describe('bandKey', () => {
  it('is the written key moved by the band', () => {
    expect(bandKey({ key: 'C', preferredTranspose: 2 })).toBe('D');
    expect(bandKey({ key: 'Am' })).toBe('Am');
    expect(bandKey({ preferredTranspose: 2 })).toBe('');
  });
});

describe('transposeKey', () => {
  it.each([
    ['Am', 2, 'Bm'],
    [' G ', 2, 'A'],
    ['H', 1, 'C'],
    ['Hm', 3, 'Dm'],
    ['em', 5, 'Am'],
    ['H', 0, 'H'],
  ])('%s by %i is %s', (key, semitones, expected) => expect(transposeKey(key, semitones)).toBe(expected));
});

describe('convertChordNotation', () => {
  it.each([
    ['Am7', 'Lam7'],
    ['Bb/D', 'Sib/Re'],
    ['F#', 'Fa#'],
    ['N.C.', 'N.C.'],
  ])('%s is %s in Spanish', (chord, expected) => expect(convertChordNotation(chord, 'spanish')).toBe(expected));
  it('keeps English names', () => expect(convertChordNotation('Am7', 'anglo')).toBe('Am7'));
});

describe('replaceChordOccurrence', () => {
  const text = 'one [G]two [G]three\n[spoken] four [G]five';
  it('changes only the chord that was pointed at', () => {
    expect(replaceChordOccurrence(text, 0, 1, 'Gadd9')).toBe('one [G]two [Gadd9]three\n[spoken] four [G]five');
  });
  it('does not count brackets that are not chords', () => {
    expect(replaceChordOccurrence(text, 1, 0, 'C')).toBe('one [G]two [G]three\n[spoken] four [C]five');
  });
  it('changes nothing when there is no such chord', () => {
    expect(replaceChordOccurrence(text, 0, 2, 'C')).toBe(text);
    expect(replaceChordOccurrence(text, 9, 0, 'C')).toBe(text);
  });
});

describe('parseChordPro', () => {
  const segments = (line: string) => parseChordPro(line)[0].segments;

  it('gives each chord the words that follow it', () => {
    expect(segments('Oh [G]Danny [C]boy')).toEqual([
      { chord: '', lyric: 'Oh ' }, { chord: 'G', lyric: 'Danny ' }, { chord: 'C', lyric: 'boy' },
    ]);
  });
  it('keeps a chord at the end of a line, and chords in a row', () => {
    expect(segments('boy [G][D]')).toEqual([
      { chord: '', lyric: 'boy ' }, { chord: 'G', lyric: '' }, { chord: 'D', lyric: '' },
    ]);
  });
  it('shows other text in brackets or braces as words', () => {
    expect(segments('[repeat x2] go')).toEqual([{ chord: '', lyric: '[repeat x2] go' }]);
    expect(segments('{la la la}')).toEqual([{ chord: '', lyric: '{la la la}' }]);
  });
  it('knows which lines have chords', () => {
    expect(parseChordPro('[G]la\nla').map(lineHasChords)).toEqual([true, false]);
  });
  it('reads directives with and without a value', () => {
    expect(parseChordPro('{Title: Danny Boy}\n{hold}')).toMatchObject([
      { type: 'directive', directive: 'title', directiveValue: 'Danny Boy' }, { type: 'directive', directive: 'hold' },
    ]);
  });
  it('groups sections, keeping the label as written', () => {
    expect(parseChordPro('{start_of_verse: Verse One}\nla\n{end_of_verse}\nlast')).toMatchObject([
      { type: 'section', sectionType: 'verse', sectionLabel: 'Verse One', sectionLines: [{ type: 'chord-lyric', sourceLine: 1 }] },
      { type: 'chord-lyric', sourceLine: 3 },
    ]);
  });
  it('keeps the rest of the song when a section is never closed', () => {
    const [section] = parseChordPro('{start_of_chorus}\none\n{start_of_bridge}\ntwo\n{end_of_bridge}\nthree');
    expect(section.sectionLines?.map((line) => line.type)).toEqual(['chord-lyric', 'section', 'chord-lyric']);
  });
  it.each(['{start_of_tab}', '{sot}', '{Start_of_Tab}'])('reads the tab after %s', (start) => {
    expect(parseChordPro(`${start}\ne|--0--|\nB|--1--|\n{end_of_tab}\nla`)).toMatchObject([
      { type: 'tab', tabLines: ['e|--0--|', 'B|--1--|'] }, { type: 'chord-lyric' },
    ]);
  });
  it('reads a tab with a name of its own', () => {
    expect(parseChordPro('{start_of_tab: Solo}\ne|--0--|\n{end_of_tab}')).toMatchObject([
      { type: 'tab', tabLines: ['e|--0--|'] },
    ]);
  });
  it('reads the short names other apps write sections with', () => {
    expect(parseChordPro('{soc}\n[G]la\n{eoc}\n{sov: Verse 2}\nla\n{eov}\n{sob}\nla\n{eob}\nlast')).toMatchObject([
      { type: 'section', sectionType: 'chorus', sectionLabel: undefined },
      { type: 'section', sectionType: 'verse', sectionLabel: 'Verse 2' },
      { type: 'section', sectionType: 'bridge' },
      { type: 'chord-lyric', sourceLine: 9 },
    ]);
  });
  it('stops an unclosed tab or strum pattern before the words after it', () => {
    expect(parseChordPro('{sot}\ne|--0--|\n{chorus}\nla').map((line) => line.type)).toEqual(['tab', 'directive', 'chord-lyric']);
    expect(parseChordPro('{start_of_strum: Slow}\nD-DU\nhello')).toMatchObject([
      { type: 'strum', strumLabel: 'Slow', strumLines: ['D-DU'] }, { type: 'chord-lyric' },
    ]);
  });
});
