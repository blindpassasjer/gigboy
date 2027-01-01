import { parseBeatsPerBar } from './metronome';

/** How a song is counted between its beats. A song without one is straight. */
export const SONG_FEELS = ['eighths', 'sixteenths', 'swing'] as const;
export type SongFeel = (typeof SONG_FEELS)[number];

export function parseFeel(value: unknown): SongFeel | undefined {
  return SONG_FEELS.find((feel) => feel === value);
}

/** A small beat between two beats: how far into the beat it falls (0–1), and how it's counted. */
export interface OffBeat {
  at: number;
  label: string;
}

/** The ways of splitting a beat, in the order the metronome offers them. */
export const SPLITS = {
  quarter: [],
  eighth: [{ at: 1 / 2, label: '&' }],
  triplet: [{ at: 1 / 3, label: '&' }, { at: 2 / 3, label: 'a' }],
  sixteenth: [{ at: 1 / 4, label: 'e' }, { at: 1 / 2, label: '&' }, { at: 3 / 4, label: 'a' }],
  swing: [{ at: 2 / 3, label: '&' }],
} satisfies Record<string, OffBeat[]>;
export type Split = keyof typeof SPLITS;

/**
 * The split of the beat a feel asks for. In x/8 the beats counted are eighths already, so
 * syncopated eighths need no small beats and sixteenths fall halfway.
 */
export function splitFor(feel: SongFeel | undefined, timeSignature?: string): Split {
  if (!feel) return 'quarter';
  if (feel === 'swing') return 'swing';
  const inEighths = /\/\s*8\s*$/.test(timeSignature ?? '');
  if (feel === 'eighths') return inEighths ? 'quarter' : 'eighth';
  return inEighths ? 'eighth' : 'sixteenth';
}

export function offBeatsFor(feel: SongFeel | undefined, timeSignature?: string): OffBeat[] {
  return SPLITS[splitFor(feel, timeSignature)];
}

/** How the start of a bar is counted, e.g. "1 & 2 &" or "1 e & a". */
export function countHint(feel: SongFeel, timeSignature?: string): string {
  const offs = offBeatsFor(feel, timeSignature).map((off) => off.label);
  if (offs.length > 1) return ['1', ...offs].join(' ');
  const beats = offs.length ? 2 : Math.min(3, parseBeatsPerBar(timeSignature));
  return Array.from({ length: beats }, (_, i) => [i + 1, ...offs].join(' ')).join(' ');
}
