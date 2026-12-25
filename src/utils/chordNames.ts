import { GUITAR_CHORDS } from '../data/guitarChords';
import { UKULELE_CHORDS } from '../data/ukuleleChords';
import { CHORD_TOKEN_RE } from './chordGrammar';

const FLAT_NAMES: Record<string, string> = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb' };

// Union of every chord name we have a diagram for, also under its flat name, used to power typeahead
// suggestions in the ChordPro editor toolbar.
const ALL_CHORD_NAMES: string[] = Array.from(
  new Set([...Object.keys(GUITAR_CHORDS), ...Object.keys(UKULELE_CHORDS)].flatMap((name) => {
    const flat = name.replace(/[A-G]#/g, (note) => FLAT_NAMES[note] ?? note);
    return [name, flat];
  })),
).sort((a, b) => a.localeCompare(b));

// Ranks a startsWith match: exact match first, then natural-note continuations
// (Am, A7, Asus4...), then accidental continuations (A#, A#m...) — typing "A"
// should surface the common A-chords before the sharps/flats.
function rank(name: string, q: string): number {
  const lower = name.toLowerCase();
  if (lower === q) return 0;
  const next = lower[q.length];
  return next === '#' || next === 'b' ? 2 : 1;
}

const BRACKET_RE = /\[([^\]\s]+)\]/g;

/** Chords already used in a song's ChordPro text, most-frequent first, for one-tap re-entry. */
export function extractRecentChords(value: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  for (const match of value.matchAll(BRACKET_RE)) {
    const chord = match[1];
    if (!CHORD_TOKEN_RE.test(chord)) continue;
    counts.set(chord, (counts.get(chord) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([chord]) => chord)
    .slice(0, limit);
}

export function suggestChordNames(query: string, limit = 8): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const starts = ALL_CHORD_NAMES
    .filter((name) => name.toLowerCase().startsWith(q))
    .sort((a, b) => rank(a, q) - rank(b, q));
  const contains = ALL_CHORD_NAMES.filter(
    (name) => !name.toLowerCase().startsWith(q) && name.toLowerCase().includes(q),
  );
  return [...starts, ...contains].slice(0, limit);
}
