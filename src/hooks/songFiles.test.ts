import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSongAttachments } from './useSongAttachments';
import { useSongRecordings } from './useSongRecordings';

const files = vi.hoisted(() => ({ list: vi.fn(), rename: vi.fn(), remove: vi.fn() }));

vi.mock('../lib/dataClient', () => ({ dataClient: { bandAttachments: files } }));
vi.mock('../lib/songRecordings', () => ({
  loadSongRecordings: files.list, renameSongRecording: files.rename, deleteSongRecording: files.remove,
}));

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../utils/anchoredToast', () => ({ default: toast }));

const file = (id: string) => ({ id, name: id });

describe.each([
  ['recordings', ['No connection', 'No connection'], (props: { songId: string }) => {
    const { recordings, renameRecording, deleteRecording } = useSongRecordings({ bandId: 'band', ...props });
    return { files: recordings, rename: renameRecording, remove: deleteRecording };
  }],
  ['attachments', ['Could not rename "one". Try again.', 'Could not delete "one". Try again.'], (props: { songId: string }) => {
    const { attachments, renameAttachment, deleteAttachment } = useSongAttachments({ bandId: 'band', ...props });
    return { files: attachments, rename: renameAttachment, remove: deleteAttachment };
  }],
] as const)('the %s of a song', (_kind, failures, useFiles) => {
  const answers: Record<string, (found: unknown[]) => void> = {};
  const open = () => renderHook(useFiles as (props: { songId: string }) => {
    files: { id: string; name: string }[];
    rename: (item: never, name: string) => Promise<void>;
    remove: (item: never) => Promise<void>;
  }, { initialProps: { songId: 'song-1' } });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    toast.error.mockReset();
    files.rename.mockReset().mockResolvedValue(undefined);
    files.remove.mockReset().mockResolvedValue(undefined);
    files.list.mockReset().mockImplementation((_band: string, song: string) => new Promise((resolve) => { answers[song] = resolve; }));
  });

  it('are not shown on the next song that is opened', async () => {
    const { result, rerender } = open();
    await act(async () => answers['song-1']([file('one')]));
    expect(result.current.files).toHaveLength(1);
    rerender({ songId: 'song-2' });
    expect(result.current.files).toEqual([]);
  });

  it('do not replace those of the next song when they arrive late', async () => {
    const { result, rerender } = open();
    rerender({ songId: 'song-2' });
    await act(async () => answers['song-2']([file('two')]));
    await act(async () => answers['song-1']([file('one')]));
    expect(result.current.files.map((entry) => entry.id)).toEqual(['two']);
  });

  it('can be renamed and removed, and stay as they were when that fails', async () => {
    const { result } = open();
    await act(async () => answers['song-1']([file('one'), file('two')]));
    await act(() => result.current.rename(file('one') as never, 'First'));
    await act(() => result.current.remove(file('two') as never));
    expect(result.current.files).toEqual([{ id: 'one', name: 'First' }]);

    files.rename.mockRejectedValue(new Error('No connection'));
    files.remove.mockRejectedValue(new Error('No connection'));
    await act(() => result.current.rename(file('one') as never, 'Again'));
    await act(() => result.current.remove(file('one') as never));
    await waitFor(() => expect(result.current.files).toEqual([{ id: 'one', name: 'First' }]));
    expect(toast.error.mock.calls.map(([message]) => message)).toEqual(failures);
  });
});
