import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../context/AuthContext';
import type { LyricNoteDocument, LyricTextNote } from '../types';
import { useSongHandNotes } from './useSongHandNotes';

const api = vi.hoisted(() => ({
  update: null as null | ((notes: unknown[], startedAt: number) => void),
  load: vi.fn(), save: vi.fn(), remove: vi.fn(), toastError: vi.fn(),
}));
vi.mock('../lib/songHandNotes', () => ({
  subscribeToSongHandNotes: (_b: string, _s: string, onUpdate: typeof api.update) => { api.update = onUpdate; return () => {}; },
  loadSongHandNotes: api.load, saveSongHandNote: api.save, deleteSongHandNote: api.remove,
}));
vi.mock('../utils/anchoredToast', () => ({ default: { error: api.toastError } }));

const user = { id: 'anna', username: 'anna' } as User;
const text = (id: string) => ({ id, text: id }) as LyricTextNote;
const doc = (authorUid: string, ...ids: string[]): LyricNoteDocument => ({
  authorUid, authorName: authorUid, updatedAt: '2026-01-01T00:00:00.000Z', strokes: [], textNotes: ids.map(text),
});
const savedIds = (call: number) => api.save.mock.calls[call][0].note.textNotes?.map((n: LyricTextNote) => n.id);
const open = () => renderHook(() => useSongHandNotes({ bandId: 'b', songId: 's', user, enabled: true, isOwner: true }));

beforeEach(() => { api.save.mockResolvedValue(undefined); });
afterEach(() => { vi.resetAllMocks(); });

describe('useSongHandNotes', () => {
  it('keeps notes that had not loaded yet when the first new one is written', async () => {
    api.load.mockResolvedValue([doc('anna', 'old')]);
    const { result } = open();
    await act(() => result.current.saveMyTextNotes([text('new')]));
    expect(savedIds(0)).toEqual(['old', 'new']);
    expect(result.current.myTextNotes.map((n) => n.id)).toEqual(['old', 'new']);
  });

  it('saves nothing over notes it cannot load', async () => {
    api.load.mockRejectedValue(new Error('offline'));
    const { result } = open();
    await act(() => result.current.saveMyTextNotes([text('new')]));
    expect(api.save).not.toHaveBeenCalled();
    expect(result.current.saveState).toBe('error');
  });

  it('sends one save at a time, ending with the newest', async () => {
    const { result } = open();
    act(() => api.update!([], Date.now()));
    let finish = () => {};
    api.save.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    act(() => { void result.current.saveMyTextNotes([text('1')]); });
    act(() => { void result.current.saveMyTextNotes([text('1'), text('2')]); });
    act(() => { void result.current.saveMyTextNotes([text('1'), text('2'), text('3')]); });
    expect(api.save).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(savedIds(1)).toEqual(['1', '2', '3']);
  });

  it('does not take a new note away when an older answer arrives', async () => {
    const { result } = open();
    act(() => api.update!([doc('anna', 'old')], Date.now()));
    const before = Date.now() - 1;
    await act(() => result.current.saveMyTextNotes([text('old'), text('new')]));
    act(() => api.update!([doc('anna', 'old'), doc('bob', 'hi')], before));
    expect(result.current.myTextNotes.map((n) => n.id)).toEqual(['old', 'new']);
    expect(result.current.authors.map((a) => a.uid).sort()).toEqual(['anna', 'bob']);
  });

  it('keeps everyone hidden when notes change', () => {
    const { result } = open();
    act(() => api.update!([doc('bob', 'hi')], Date.now()));
    act(() => result.current.toggleVisibleAuthor('bob'));
    expect(result.current.visibleNotes).toEqual([]);
    act(() => api.update!([doc('bob', 'hi', 'again')], Date.now()));
    expect(result.current.visibleNotes).toEqual([]);
  });

  it('says so when a bandmate’s notes cannot be removed', async () => {
    api.remove.mockRejectedValue(new Error('No delete'));
    const { result } = open();
    act(() => api.update!([doc('bob', 'hi')], Date.now()));
    await act(() => result.current.deleteNotesByAuthor('bob'));
    expect(api.toastError).toHaveBeenCalledWith('No delete');
    expect(result.current.notes).toHaveLength(1);
  });
});
