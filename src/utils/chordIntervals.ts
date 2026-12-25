import { normalizeChordSymbols } from './chordGrammar';

const ROOT_MAP: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5,
  F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'B#': 0,
};

/** Semitones above the root for the extensions and added notes a name can ask for. */
const DEGREES: Record<string, number> = { 2: 2, 4: 5, 5: 7, 6: 9, 9: 2, 11: 5, 13: 9 };

export interface ChordModel {
  rootPc: number;
  triadIntervals: number[];
  fullIntervals: number[];
}

function uniqSorted(intervals: number[]): number[] {
  return Array.from(new Set(intervals)).sort((a, b) => a - b);
}

function containsStandaloneNumber(text: string, n: number): boolean {
  const re = new RegExp(`(^|[^0-9])${n}($|[^0-9])`);
  return re.test(text);
}

/** `s` is the lowercase quality, with a capital "M" already spelled out as "maj". */
function getTriadIntervals(s: string): number[] {
  const startsMinor = (s.startsWith('m') && !s.startsWith('maj')) || s.startsWith('-');
  const startsDim = s.startsWith('o') || s.includes('dim');
  const startsAug = s.startsWith('+') || s.includes('aug');
  const hasSus2 = s.includes('sus2');
  const hasSus4 = s.includes('sus') && !hasSus2;

  let triad = [0, 4, 7];
  if (startsDim) triad = [0, 3, 6];
  else if (startsAug) triad = [0, 4, 8];
  else if (startsMinor) triad = [0, 3, 7];

  if (hasSus2) triad = [0, 2, 7];
  else if (hasSus4) triad = [0, 5, 7];

  // A power chord, as opposed to the altered fifth of "7b5" or "m7b5".
  if (/^5(?!\d)/.test(s)) triad = [0, 7];

  if (s.includes('b5')) triad = triad.map((n) => (n === 7 ? 6 : n));
  if (s.includes('#5') || s.includes('+5')) triad = triad.map((n) => (n === 7 ? 8 : n));

  if (s.includes('no3')) triad = triad.filter((n) => n === 0 || n >= 6);
  if (s.includes('no5')) triad = triad.filter((n) => n < 6);

  return triad;
}

function getFullIntervals(s: string): number[] {
  const intervals = new Set(getTriadIntervals(s));

  // "add9" only adds the ninth, where a plain "9" brings the seventh along.
  const stacked = s.replace(/add[b#]?\d+/g, '');
  const isSixNine = /6\/?9/.test(stacked);

  if (!isSixNine) {
    if (/dim7|o7/.test(stacked)) intervals.add(9);
    else if (/maj?(7|9|11|13)/.test(stacked)) intervals.add(11);
    else if ([7, 9, 11, 13].some((n) => containsStandaloneNumber(stacked, n))) intervals.add(10);
  }
  if (isSixNine || containsStandaloneNumber(stacked, 6)) intervals.add(DEGREES[6]);
  for (const degree of [9, 11, 13]) {
    if ((isSixNine && degree === 9) || containsStandaloneNumber(stacked, degree)) intervals.add(DEGREES[degree]);
  }

  for (const [, accidental, degree] of stacked.matchAll(/([b#])(5|9|11|13)/g)) {
    intervals.delete(DEGREES[degree]);
    intervals.add(DEGREES[degree] + (accidental === 'b' ? -1 : 1));
  }
  for (const [, accidental, degree] of s.matchAll(/add([b#]?)(\d+)/g)) {
    if (degree in DEGREES) intervals.add(DEGREES[degree] + (accidental === 'b' ? -1 : accidental === '#' ? 1 : 0));
  }

  return uniqSorted([...intervals]);
}

/** What a chord name says to play: its root, and semitones above it. Null when it has no root (N.C.). */
export function parseChordModel(chord: string): ChordModel | null {
  const match = normalizeChordSymbols(chord).match(/^([A-G][#b]?)(.*?)(?:\/[A-G][#b]?)?$/);
  if (!match) return null;
  const quality = match[2].replace(/M(?![aA])/g, 'maj').toLowerCase();
  return {
    rootPc: ROOT_MAP[match[1]],
    triadIntervals: getTriadIntervals(quality),
    fullIntervals: getFullIntervals(quality),
  };
}
