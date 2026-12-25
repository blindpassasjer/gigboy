import { describe, expect, it } from 'vitest';
import { parseChordModel } from './chordIntervals';

const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const spelled = (chord: string) => {
  const model = parseChordModel(chord)!;
  return model.fullIntervals.map((interval) => NOTES[(model.rootPc + interval) % 12]).join(' ');
};

describe('the notes of a chord name', () => {
  it.each([
    ['C', 'C E G'],
    ['Cm', 'C Eb G'],
    ['C5', 'C G'],
    ['Csus2', 'C D G'],
    ['Csus4', 'C F G'],
    ['Csus', 'C F G'],
    ['C7sus4', 'C F G Bb'],
    ['Caug', 'C E Ab'],
    ['C+', 'C E Ab'],
    ['Cdim', 'C Eb Gb'],
    ['Cdim7', 'C Eb Gb A'],
    ['C6', 'C E G A'],
    ['Cm6', 'C Eb G A'],
    ['C7', 'C E G Bb'],
    ['Cm7', 'C Eb G Bb'],
    ['Cmaj7', 'C E G B'],
    ['C9', 'C D E G Bb'],
    ['Cmaj9', 'C D E G B'],
    ['C7b9', 'C Db E G Bb'],
    ['C7#9', 'C Eb E G Bb'],
  ])('%s is %s', (chord, notes) => expect(spelled(chord)).toBe(notes));

  it.each([
    ['Cm7b5', 'C Eb Gb Bb'],
    ['C7b5', 'C E Gb Bb'],
    ['C7#5', 'C E Ab Bb'],
    ['Cmaj7#5', 'C E Ab B'],
  ])('%s keeps its third: %s', (chord, notes) => expect(spelled(chord)).toBe(notes));

  it.each([
    ['Cadd9', 'C D E G'],
    ['Cmadd9', 'C D Eb G'],
    ['Cadd11', 'C E F G'],
    ['Cadd#11', 'C E Gb G'],
    ['C6/9', 'C D E G A'],
    ['C69', 'C D E G A'],
  ])('%s has no seventh: %s', (chord, notes) => expect(spelled(chord)).toBe(notes));

  it.each([
    ['CM', 'C E G'],
    ['CM7', 'C E G B'],
    ['CmM7', 'C Eb G B'],
  ])('%s has a capital M for major: %s', (chord, notes) => expect(spelled(chord)).toBe(notes));

  it.each([
    ['B♭', 'Bb D F'],
    ['F♯m', 'Gb A Db'],
    ['C°7', 'C Eb Gb A'],
    ['Cø', 'C Eb Gb Bb'],
    ['CΔ7', 'C E G B'],
    ['Cb', 'B Eb Gb'],
  ])('%s is read like its plain spelling: %s', (chord, notes) => expect(spelled(chord)).toBe(notes));

  it('leaves the bass note out', () => {
    expect(spelled('C/G')).toBe('C E G');
    expect(spelled('Am7/G')).toBe('A C E G');
  });

  it('has nothing for "no chord"', () => expect(parseChordModel('N.C.')).toBeNull());
});
