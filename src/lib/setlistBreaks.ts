import type { SetlistBreak, Song } from '../types';
import { generateId } from './uuid';

/**
 * Breaks live in a setlist's `songIds` as entries starting with this prefix, so reordering and
 * removing work the same as for songs. Their label and length are in `setlist.breaks`, keyed by
 * the whole entry. Code that wants only songs filters them out (unknown ids already were).
 */
export const BREAK_ID_PREFIX = 'break:';

export function isBreakId(id: string): boolean {
  return id.startsWith(BREAK_ID_PREFIX);
}

export function newBreakId(): string {
  return `${BREAK_ID_PREFIX}${generateId()}`;
}

/** The setlist's song ids without its breaks. */
export function songIdsOnly(ids: readonly string[]): string[] {
  return ids.filter((id) => !isBreakId(id));
}

export type SetlistEntry =
  | { kind: 'song'; id: string; song: Song }
  | { kind: 'break'; id: string; info: SetlistBreak };

/** The setlist in order: its songs (skipping ids with no song) and its breaks. */
export function buildSetlistEntries(
  ids: readonly string[],
  songsById: ReadonlyMap<string, Song>,
  breaks: Record<string, SetlistBreak> | undefined,
): SetlistEntry[] {
  const entries: SetlistEntry[] = [];
  for (const id of ids) {
    if (isBreakId(id)) {
      entries.push({ kind: 'break', id, info: breaks?.[id] ?? {} });
    } else {
      const song = songsById.get(id);
      if (song) entries.push({ kind: 'song', id, song });
    }
  }
  return entries;
}

export interface SetlistSet {
  /** 1-based set number. */
  number: number;
  songs: Song[];
  durationSeconds: number;
  /** The break that ends this set, if any. */
  breakAfter?: { id: string; info: SetlistBreak };
}

/**
 * Splits the setlist into sets at its breaks. A break with no songs before it (at the top, or
 * straight after another break) doesn't start an empty set.
 */
export function splitIntoSets(entries: readonly SetlistEntry[]): SetlistSet[] {
  const sets: SetlistSet[] = [];
  let current: SetlistSet = { number: 1, songs: [], durationSeconds: 0 };
  for (const entry of entries) {
    if (entry.kind === 'song') {
      current.songs.push(entry.song);
      current.durationSeconds += entry.song.durationSeconds ?? 0;
    } else if (current.songs.length > 0) {
      current.breakAfter = { id: entry.id, info: entry.info };
      sets.push(current);
      current = { number: sets.length + 1, songs: [], durationSeconds: 0 };
    }
  }
  if (current.songs.length > 0) sets.push(current);
  return sets;
}

/** Total break time in minutes, counting only breaks that fall between sets. */
export function totalBreakMinutes(sets: readonly SetlistSet[]): number {
  return sets.reduce((sum, set, index) => (
    index < sets.length - 1 ? sum + (set.breakAfter?.info.minutes ?? 0) : sum
  ), 0);
}

/**
 * For concert mode, which plays songs only: the break that follows each song, keyed by the
 * song's position among the songs. A break at the very end (nothing after it) is left out.
 */
export function breaksAfterSongIndex(sets: readonly SetlistSet[]): Map<number, SetlistBreak & { id: string }> {
  const map = new Map<number, SetlistBreak & { id: string }>();
  let songCount = 0;
  sets.forEach((set, index) => {
    songCount += set.songs.length;
    if (set.breakAfter && index < sets.length - 1) {
      map.set(songCount - 1, { id: set.breakAfter.id, ...set.breakAfter.info });
    }
  });
  return map;
}

export const MAX_BREAK_MINUTES = 600;
export const MAX_BREAK_LABEL_LENGTH = 60;

/** Keeps only well-formed entries; used on data from the API and on import. */
export function sanitizeBreaks(value: unknown): Record<string, SetlistBreak> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Record<string, SetlistBreak> = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!isBreakId(id) || !raw || typeof raw !== 'object') continue;
    const { label, minutes } = raw as { label?: unknown; minutes?: unknown };
    const entry: SetlistBreak = {};
    if (typeof label === 'string' && label.trim()) entry.label = label.trim().slice(0, MAX_BREAK_LABEL_LENGTH);
    if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) {
      entry.minutes = Math.min(Math.round(minutes), MAX_BREAK_MINUTES);
    }
    result[id] = entry;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}
