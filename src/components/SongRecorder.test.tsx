import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SongRecorder from './SongRecorder';
import type { Song } from '../types';
import type { User } from '../context/AuthContext';

const uploadRecording = vi.fn();

vi.mock('../hooks/useSongRecordings', () => ({
  useSongRecordings: () => ({
    recordings: [],
    loading: false,
    uploading: false,
    uploadError: null,
    uploadRecording,
    deleteRecording: vi.fn(),
    renameRecording: vi.fn(),
  }),
}));
vi.mock('../hooks/useStorageUsage', () => ({ useStorageUsage: () => ({ usedBytes: 0 }) }));
vi.mock('../lib/mediaAccess', () => ({ getMicrophoneUnavailableReason: () => null }));

const fakeNode = () => ({ connect: vi.fn(), frequency: { value: 0 }, threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, type: '' });
vi.mock('../lib/webAudio', () => ({
  setAudioSessionType: vi.fn(),
  pickRecordingMimeType: () => 'audio/webm',
  createResumedAudioContext: async () => ({
    createMediaStreamSource: fakeNode,
    createBiquadFilter: fakeNode,
    createDynamicsCompressor: fakeNode,
    createMediaStreamDestination: () => ({ stream: {} }),
    close: vi.fn(async () => {}),
  }),
}));

class FakeAudioContext {
  async decodeAudioData() {
    return { duration: 12.5, getChannelData: () => new Float32Array([0.1, 0.5, 0.2, 0.9]) };
  }
  async close() {}
}

class FakeMediaRecorder {
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {}
  stop() {
    this.ondataavailable?.({ data: new Blob(['take'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}

const song = { id: 'song-1', title: 'Wonderwall' } as Song;
const user = { id: 'u1', fullName: 'Sam Player', email: 'sam@example.com', avatar: null, storageQuotaBytes: 100 * 1024 * 1024 } as unknown as User;

describe('SongRecorder', () => {
  beforeEach(() => {
    uploadRecording.mockReset();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
    URL.createObjectURL = vi.fn(() => 'blob:take');
    URL.revokeObjectURL = vi.fn();
    // jsdom's Blob has no arrayBuffer(); the fake AudioContext ignores the bytes anyway.
    if (!Blob.prototype.arrayBuffer) {
      Blob.prototype.arrayBuffer = async () => new ArrayBuffer(8);
    }
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('saves a recording as soon as it stops, with no save step', async () => {
    uploadRecording.mockResolvedValue(undefined);
    render(<SongRecorder song={song} user={user} bandId="band-1" />);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start recording/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Stop/ })); });

    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(1));
    const [blob, name, , recorder, bars] = uploadRecording.mock.calls[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(name).toMatch(/^Wonderwall - \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(recorder).toMatchObject({ userId: 'u1', displayName: 'Sam Player' });
    expect(Array.isArray(bars)).toBe(true);
    expect(await screen.findByText(/Saved as/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Try saving again/ })).toBeNull();
  });

  it('saves a picked audio file straight away', async () => {
    uploadRecording.mockResolvedValue(undefined);
    const { container } = render(<SongRecorder song={song} user={user} bandId="band-1" />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['abc'], 'Rehearsal take.m4a', { type: 'audio/mp4' });

    await act(async () => { fireEvent.change(input, { target: { files: [file] } }); });

    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(1));
    expect(uploadRecording.mock.calls[0][1]).toBe('Rehearsal take');
    expect(uploadRecording.mock.calls[0][2]).toBe(12500);
  });

  it('keeps the take with a retry button when saving fails', async () => {
    uploadRecording.mockRejectedValueOnce(new Error('Network down')).mockResolvedValueOnce(undefined);
    render(<SongRecorder song={song} user={user} bandId="band-1" />);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start recording/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Stop/ })); });

    const retry = await screen.findByRole('button', { name: /Try saving again/ });
    expect(screen.getByText('Network down')).toBeTruthy();

    await act(async () => { fireEvent.click(retry); });
    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Saved as/)).toBeTruthy();
  });
});
