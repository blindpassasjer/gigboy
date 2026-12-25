import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SongRecording } from '../lib/songRecordings';
import { useRecordingComments } from './useRecordingComments';
import { useSongRecordings } from './useSongRecordings';

const api = vi.hoisted(() => ({ load: vi.fn(), rename: vi.fn(), remove: vi.fn(), addComment: vi.fn(), toastError: vi.fn() }));
vi.mock('../lib/songRecordings', () => ({
  loadSongRecordings: api.load, renameSongRecording: api.rename, deleteSongRecording: api.remove, uploadSongRecording: vi.fn(),
}));
vi.mock('../lib/recordingComments', () => ({
  loadRecordingComments: async () => [], addRecordingComment: api.addComment, deleteRecordingComment: api.remove,
}));
vi.mock('../utils/anchoredToast', () => ({ default: { error: api.toastError } }));

const take = (id: string) => ({ id, name: id }) as SongRecording;
afterEach(() => { vi.resetAllMocks(); });

describe('useSongRecordings', () => {
  it('says so when a take cannot be renamed or deleted', async () => {
    api.load.mockResolvedValue([take('t1')]);
    api.rename.mockRejectedValue(new Error('No rename'));
    api.remove.mockRejectedValue(new Error('No delete'));
    const { result } = renderHook(() => useSongRecordings({ bandId: 'b', songId: 's' }));
    await waitFor(() => expect(result.current.recordings).toHaveLength(1));
    await act(() => result.current.renameRecording(take('t1'), 'New'));
    expect(api.toastError).toHaveBeenLastCalledWith('No rename');
    await act(() => result.current.deleteRecording(take('t1')));
    expect(api.toastError).toHaveBeenLastCalledWith('No delete');
    expect(result.current.recordings.map((r) => r.name)).toEqual(['t1']);
  });

  it('does not show the last song’s takes when they arrive late', async () => {
    let slow = (takes: SongRecording[]) => { void takes; };
    api.load.mockImplementationOnce(() => new Promise((resolve) => { slow = resolve; })).mockResolvedValueOnce([take('second')]);
    const { result, rerender } = renderHook(({ songId }) => useSongRecordings({ bandId: 'b', songId }), { initialProps: { songId: 's1' } });
    rerender({ songId: 's2' });
    await waitFor(() => expect(result.current.recordings).toHaveLength(1));
    await act(async () => slow([take('first')]));
    expect(result.current.recordings.map((r) => r.id)).toEqual(['second']);
  });
});

describe('useRecordingComments', () => {
  it('says so when a comment is not posted or deleted', async () => {
    api.addComment.mockRejectedValue(new Error('No post'));
    api.remove.mockRejectedValue(new Error('No delete'));
    const { result } = renderHook(() => useRecordingComments({ bandId: 'b', songId: 's', recordingId: 'r', enabled: true }));
    let posted: boolean | undefined;
    await act(async () => { posted = await result.current.add('hi', null); });
    expect(posted).toBe(false);
    expect(api.toastError).toHaveBeenLastCalledWith('No post');
    await act(() => result.current.remove('c1'));
    expect(api.toastError).toHaveBeenLastCalledWith('No delete');
  });
});
