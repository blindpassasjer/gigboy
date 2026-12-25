import { describe, expect, it } from 'vitest';
import { GUITAR_CHORDS } from './guitarChords';
import { UKULELE_CHORDS } from './ukuleleChords';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FIFTH = 7;

/** Semitones above the root for every kind of chord in the tables. */
const INTERVALS: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
};

function chordNotes(name: string) {
  const [, root, quality, bass] = name.match(/^([A-G]#?)([^/]*)(?:\/(.+))?$/)!;
  const note = (semitones: number) => NOTES[(NOTES.indexOf(root) + semitones) % 12];
  return { root, bass, all: INTERVALS[quality].map(note), fifth: note(FIFTH), size: INTERVALS[quality].length };
}

/** The notes that sound, from the lowest string up. */
const played = (openStrings: string[], frets: number[]) =>
  frets.flatMap((fret, i) => (fret < 0 ? [] : [NOTES[(NOTES.indexOf(openStrings[i]) + fret) % 12]]));

describe.each([
  ['guitar', GUITAR_CHORDS, ['E', 'A', 'D', 'G', 'B', 'E']],
  ['ukulele', UKULELE_CHORDS, ['G', 'C', 'E', 'A']],
] as const)('%s chord diagrams', (instrument, table, openStrings) => {
  it.each(Object.entries(table))('%s has the notes of its name', (name, frets) => {
    const chord = chordNotes(name);
    const notes = played([...openStrings], frets);
    expect(frets).toHaveLength(openStrings.length);
    expect(notes.filter((note) => !chord.all.includes(note) && note !== chord.bass)).toEqual([]);
    // On guitar, four-note chords are often played without their fifth.
    const needed = instrument === 'guitar' && chord.size === 4 ? chord.all.filter((note) => note !== chord.fifth) : chord.all;
    expect(notes).toEqual(expect.arrayContaining(needed));
  });
});

it.each(Object.entries(GUITAR_CHORDS))('guitar %s has the right note at the bottom', (name, frets) => {
  const { root, bass } = chordNotes(name);
  expect(played(['E', 'A', 'D', 'G', 'B', 'E'], frets)[0]).toBe(bass ?? root);
});
