import { describe, expect, it } from 'vitest';
import type { Song } from '../types';
import {
  breaksAfterSongIndex,
  buildSetlistEntries,
  sanitizeBreaks,
  songIdsOnly,
  splitIntoSets,
  totalBreakMinutes,
} from './setlistBreaks';

const song = (id: string, durationSeconds?: number) => ({ id, title: id, chordpro: '', durationSeconds }) as Song;
const songsById = new Map([song('a', 180), song('b', 240), song('c', 200), song('d')].map((s) => [s.id, s]));

describe('setlist breaks', () => {
  it('splits a setlist into sets with their own running times', () => {
    const entries = buildSetlistEntries(
      ['a', 'b', 'break:1', 'c', 'missing', 'break:2', 'd'],
      songsById,
      { 'break:1': { minutes: 15 }, 'break:2': { label: 'Encore' } },
    );
    const sets = splitIntoSets(entries);
    expect(sets.map((set) => set.songs.map((s) => s.id))).toEqual([['a', 'b'], ['c'], ['d']]);
    expect(sets.map((set) => set.durationSeconds)).toEqual([420, 200, 0]);
    expect(sets[1].breakAfter).toEqual({ id: 'break:2', info: { label: 'Encore' } });
    expect(totalBreakMinutes(sets)).toBe(15);
    expect([...breaksAfterSongIndex(sets).entries()]).toEqual([
      [1, { id: 'break:1', minutes: 15 }],
      [2, { id: 'break:2', label: 'Encore' }],
    ]);
  });

  it('ignores breaks with no songs before or after them', () => {
    const sets = splitIntoSets(buildSetlistEntries(['break:0', 'a', 'break:1', 'break:2', 'b', 'break:3'], songsById, {}));
    expect(sets.map((set) => set.songs.map((s) => s.id))).toEqual([['a'], ['b']]);
    expect([...breaksAfterSongIndex(sets).keys()]).toEqual([0]);
  });

  it('a setlist with no breaks is one set', () => {
    const sets = splitIntoSets(buildSetlistEntries(['a', 'b'], songsById, undefined));
    expect(sets).toHaveLength(1);
    expect(breaksAfterSongIndex(sets).size).toBe(0);
    expect(songIdsOnly(['a', 'break:x', 'b'])).toEqual(['a', 'b']);
  });

  it('keeps only well-formed break info', () => {
    expect(sanitizeBreaks({
      'break:1': { label: '  Encore  ', minutes: 4.6 },
      'break:2': { minutes: -3, label: '' },
      'not-a-break': { minutes: 10 },
      'break:3': 'nope',
    })).toEqual({ 'break:1': { label: 'Encore', minutes: 5 }, 'break:2': {} });
    expect(sanitizeBreaks(null)).toBeUndefined();
  });
});
