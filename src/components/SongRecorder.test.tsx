import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SongRecorder from './SongRecorder';
import toast from '../utils/anchoredToast';
import type { Song } from '../types';
import type { User } from '../context/AuthContext';

import type { SongRecording } from '../lib/songRecordings';

const { uploadRecording, state } = vi.hoisted(() => ({
  uploadRecording: vi.fn(),
  state: { initial: [] as SongRecording[] },
}));

vi.mock('../hooks/useSongRecordings', async () => {
  const React = await import('react');
  return {
    useSongRecordings: () => {
      const [recordings, setRecordings] = React.useState<SongRecording[]>(state.initial);
      return {
        recordings,
        loading: false,
        uploading: false,
        uploadError: null,
        uploadRecording: async (blob: Blob, name: string, durationMs: number, recorder: SongRecording['recorder'], bars?: number[]) => {
          await uploadRecording(blob, name, durationMs, recorder, bars);
          const rec: SongRecording = {
            id: `new-${Date.now()}`, name, storagePath: '', downloadUrl: 'blob:saved', durationMs,
            sizeBytes: blob.size, mimeType: blob.type, createdAt: new Date().toISOString(), recorder,
          };
          setRecordings((prev) => [rec, ...prev]);
          return rec;
        },
        deleteRecording: vi.fn(),
        renameRecording: vi.fn(),
      };
    },
  };
});
vi.mock('../hooks/useRecordingComments', () => ({
  useRecordingComments: () => ({ comments: [], loading: false, error: null, add: vi.fn(), remove: vi.fn() }),
}));
vi.mock('../utils/anchoredToast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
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
  state = 'inactive';
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['take'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}

const song = { id: 'song-1', title: 'Wonderwall' } as Song;
const user = { id: 'u1', fullName: 'Sam Player', email: 'sam@example.com', avatar: null, storageQuotaBytes: 100 * 1024 * 1024 } as unknown as User;

describe('SongRecorder', () => {
  beforeEach(() => {
    uploadRecording.mockReset();
    state.initial = [];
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

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a take' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop and save' })); });

    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(1));
    const [blob, name, , recorder, bars] = uploadRecording.mock.calls[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(name).toMatch(/^Wonderwall - \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(recorder).toMatchObject({ userId: 'u1', displayName: 'Sam Player' });
    expect(Array.isArray(bars)).toBe(true);
    expect(await screen.findByText('Saved')).toBeTruthy();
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

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a take' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop and save' })); });

    const retry = await screen.findByRole('button', { name: /Try saving again/ });
    expect(screen.getByText('Network down')).toBeTruthy();

    await act(async () => { fireEvent.click(retry); });
    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('saves the take when the recorder is closed while recording', async () => {
    uploadRecording.mockResolvedValue(undefined);
    const { unmount } = render(<SongRecorder song={song} user={user} bandId="band-1" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a take' })); });
    unmount();
    await waitFor(() => expect(uploadRecording).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Your take of "Wonderwall" was saved.'));
  });

  it('says so when a take saved after closing the recorder fails', async () => {
    uploadRecording.mockRejectedValue(new Error('Network down'));
    const { unmount } = render(<SongRecorder song={song} user={user} bandId="band-1" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a take' })); });
    unmount();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Your take of "Wonderwall" was not saved. Network down'));
  });

  it('turns the microphone off again when the recorder was closed before it was allowed', async () => {
    const stop = vi.fn();
    let allow = (stream: unknown) => { void stream; };
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(() => new Promise((resolve) => { allow = resolve as typeof allow; }));
    const { unmount } = render(<SongRecorder song={song} user={user} bandId="band-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Record a take' }));
    unmount();
    await act(async () => allow({ getTracks: () => [{ stop }] }));
    expect(stop).toHaveBeenCalled();
  });

  it('opens the microphone once when Record is tapped twice', async () => {
    render(<SongRecorder song={song} user={user} bandId="band-1" />);
    const record = screen.getByRole('button', { name: 'Record a take' });
    await act(async () => { fireEvent.click(record); fireEvent.click(record); });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('asks before the page is closed during a recording', async () => {
    render(<SongRecorder song={song} user={user} bandId="band-1" />);
    const leave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(leave()).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record a take' })); });
    expect(leave()).toBe(false);
  });

  it('lists takes newest first, as "Take N" unless renamed, with the newest open', () => {
    const take = (id: string, name: string, at: string): SongRecording => ({
      id, name, storagePath: '', downloadUrl: `blob:${id}`, durationMs: 20000, sizeBytes: 1000, mimeType: 'audio/webm',
      createdAt: at, recorder: { userId: 'u1', displayName: 'Sam Player', avatar: null }, waveformBars: [0.2, 0.5, 0.9],
    });
    state.initial = [
      take('r3', 'Wonderwall - 2026-12-18 10:00', '2026-12-18T10:00:00Z'),
      take('r2', 'Good one', '2026-12-17T10:00:00Z'),
      take('r1', 'Wonderwall - 2026-12-16 10:00', '2026-12-16T10:00:00Z'),
    ];
    render(<SongRecorder song={song} user={user} bandId="band-1" />);
    const titles = screen.getAllByRole('button', { expanded: true }).concat(screen.getAllByRole('button', { expanded: false }));
    expect(titles.map((b) => b.querySelector('.take-row__name')?.textContent)).toEqual(['Take 3', 'Good one', 'Take 1']);
    expect(screen.getByRole('button', { name: /Take 3/, expanded: true })).toBeTruthy();
    // Only the open take shows its waveform and practice tools.
    expect(screen.getAllByRole('slider', { name: /Drag across to loop/ })).toHaveLength(1);
  });

  it('loops a section and changes speed on the open take', async () => {
    state.initial = [{
      id: 'r1', name: 'Wonderwall - 2026-12-16 10:00', storagePath: '', downloadUrl: 'blob:r1', durationMs: 30000,
      sizeBytes: 1000, mimeType: 'audio/webm', createdAt: '2026-12-16T10:00:00Z', waveformBars: [0.2, 0.5],
    }];
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { container } = render(<SongRecorder song={song} user={user} bandId="band-1" />);
    const audio = container.querySelector('audio') as HTMLAudioElement;

    fireEvent.click(screen.getByRole('button', { name: 'Loop' }));
    const loopBtn = screen.getByRole('button', { pressed: true });
    expect(loopBtn.textContent).toBe('0:00–0:08');
    expect(play).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: '75%' }));
    expect(audio.playbackRate).toBe(0.75);
    expect(screen.getByRole('radio', { name: '75%' }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(loopBtn);
    expect(screen.getByRole('button', { name: 'Loop' }).getAttribute('aria-pressed')).toBe('false');
    play.mockRestore();
  });
});
