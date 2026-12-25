import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../context/AuthContext';
import type { LyricNoteDocument, LyricTextNote } from '../types';
import { useSongHandNotes } from './useSongHandNotes';

const me = { id: 'me', email: 'me@example.com', username: 'me', fullName: 'Me', avatar: null } as User;
const text = (id: string) => ({ id, text: id, lineId: 1, fx: 0, fy: 0 }) as unknown as LyricTextNote;
const note = (authorUid: string, ids: string[], strokes: unknown[] = []) =>
  ({ authorUid, authorName: authorUid, updatedAt: '2026-01-01', strokes, textNotes: ids.map(text) }) as unknown as LyricNoteDocument;

/** The band's notes on the server, by song. A song in `unreachable` gets no answer. */
let stored: Record<string, LyricNoteDocument[]>;
let unreachable: Set<string>;
let saved: { song: string; ids: string[]; strokes: unknown[] }[];

beforeEach(() => {
  stored = { 'song-1': [note('me', ['mine']), note('ann', ['hers'])], 'song-2': [] };
  unreachable = new Set();
  saved = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const song = url.split('/')[5];
    if (unreachable.has(song)) throw new TypeError('Failed to fetch');
    if (init?.method === 'PUT') {
      const body = JSON.parse(init.body as string) as LyricNoteDocument;
      saved.push({ song, ids: body.textNotes!.map((n) => n.id), strokes: body.strokes });
    }
    return Response.json({ notes: structuredClone(stored[song]) });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (options = {}) => renderHook(
  ({ songId }) => useSongHandNotes({ bandId: 'band', songId, user: me, enabled: true, ...options }),
  { initialProps: { songId: 'song-1' } },
);
const ids = (notes: LyricNoteDocument[]) => notes.flatMap((n) => n.textNotes!.map((entry) => entry.id));

describe('notes on a song', () => {
  it("shows everyone's, or only your own to begin with", async () => {
    const { result } = open();
    await waitFor(() => expect(ids(result.current.visibleNotes)).toEqual(['mine', 'hers']));
    const own = open({ defaultToCurrentUser: true });
    await waitFor(() => expect(ids(own.result.current.visibleNotes)).toEqual(['mine']));
    act(() => own.result.current.toggleVisibleAuthor('ann'));
    expect(ids(own.result.current.visibleNotes)).toEqual(['mine', 'hers']);
  });

  it('saves your notes, along with drawings from older versions', async () => {
    stored['song-1'] = [note('me', ['mine'], ['drawing'])];
    const { result } = open();
    await waitFor(() => expect(result.current.myTextNotes).toHaveLength(1));
    await act(() => result.current.saveMyTextNotes([...result.current.myTextNotes, text('new')]));
    expect(saved).toEqual([{ song: 'song-1', ids: ['mine', 'new'], strokes: ['drawing'] }]);
    expect(result.current.saveState).toBe('saved');
  });

  it('are gone from the screen when another song is opened', async () => {
    unreachable.add('song-2');
    const { result, rerender } = open();
    await waitFor(() => expect(result.current.notes).toHaveLength(2));
    rerender({ songId: 'song-2' });
    expect(result.current.notes).toEqual([]);
  });

  it('are not overwritten by a note written before they have loaded', async () => {
    unreachable.add('song-1');
    stored['song-1'] = [note('me', ['mine'], ['drawing'])];
    const { result } = open();
    await act(async () => {});
    unreachable.clear();
    await act(() => result.current.saveMyTextNotes([text('new')]));
    expect(saved).toEqual([{ song: 'song-1', ids: ['mine', 'new'], strokes: ['drawing'] }]);
    expect(result.current.myTextNotes.map((entry) => entry.id)).toEqual(['mine', 'new']);
  });

  it('says so when a note could not be saved, and keeps it on the screen', async () => {
    unreachable.add('song-1');
    const { result } = open();
    await act(() => result.current.saveMyTextNotes([text('new')]));
    expect(result.current.saveState).toBe('error');
    expect(result.current.myTextNotes.map((entry) => entry.id)).toEqual(['new']);
  });

  it("lets only the band's owner delete someone else's", async () => {
    const member = open();
    await waitFor(() => expect(member.result.current.notes).toHaveLength(2));
    await act(() => member.result.current.deleteNotesByAuthor('ann'));
    expect(member.result.current.notes).toHaveLength(2);
    const owner = open({ isOwner: true });
    await waitFor(() => expect(owner.result.current.notes).toHaveLength(2));
    await act(() => owner.result.current.deleteNotesByAuthor('ann'));
    expect(ids(owner.result.current.notes)).toEqual(['mine']);
  });
});
