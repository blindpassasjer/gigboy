import i18n from '../i18n';
import { serverFetch } from './serverFetch';
import { translateServerError } from '../i18n/serverErrors';
import { isDemoMode } from './demo/demoMode';
import * as demoStore from './demo/demoStore';
import { preferOfflineFiles } from './offline/offlineCache';
import { extensionForRecordingMime } from './webAudio';

export interface RecorderIdentity {
  userId: string;
  displayName: string;
  avatar: string | null;
}

export interface SongRecording {
  id: string;
  name: string;
  storagePath: string;
  downloadUrl: string;
  durationMs: number;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
  recorder?: RecorderIdentity;
  waveformBars?: number[];
  /** Number of comments on this take (from the list endpoint). */
  commentCount?: number;
}

/**
 * Song recordings, talking to `/api/bands/:bandId/songs/:songId/recordings`
 * (see server/routes/songRecordings.ts).
 */
const API_BASE = '/api';

function recordingsUrl(bandId: string, songId: string): string {
  return `${API_BASE}/bands/${bandId}/songs/${songId}/recordings`;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await serverFetch(path, {
    ...init,
    credentials: 'include',
    headers: init?.body instanceof FormData
      ? { ...(init?.headers ?? {}) }
      : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });

  if (!response.ok) {
    let message = i18n.t('serverErrors.requestFailed', { status: response.status });
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = translateServerError(body.error);
    } catch {
      // Response wasn't JSON; fall back to the generic message.
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function loadSongRecordings(
  bandId: string,
  songId: string,
): Promise<SongRecording[]> {
  if (isDemoMode) return demoStore.delay(demoStore.listRecordings(bandId, songId));
  const data = await apiFetch<{ recordings: SongRecording[] }>(recordingsUrl(bandId, songId));
  return preferOfflineFiles(data.recordings ?? []);
}

export async function uploadSongRecording(
  bandId: string,
  songId: string,
  blob: Blob,
  name: string,
  durationMs: number,
  recorder: RecorderIdentity,
  waveformBars?: number[],
): Promise<SongRecording> {
  void recorder; // recorder identity is derived server-side from the session (matches uploader pattern elsewhere)
  if (isDemoMode) return demoStore.delay(demoStore.addRecording(bandId, songId, blob, name, durationMs, waveformBars));
  const ext = extensionForRecordingMime(blob.type || 'audio/webm');
  const formData = new FormData();
  formData.append('file', blob, `${name || 'recording'}.${ext}`);
  formData.append('name', name);
  formData.append('durationMs', String(durationMs));
  if (waveformBars && waveformBars.length > 0) {
    formData.append('waveformBars', JSON.stringify(waveformBars));
  }

  const data = await apiFetch<{ recording: SongRecording }>(recordingsUrl(bandId, songId), {
    method: 'POST',
    body: formData,
  });
  return data.recording;
}

export async function deleteSongRecording(
  bandId: string,
  songId: string,
  recording: SongRecording,
): Promise<void> {
  if (isDemoMode) return demoStore.delay(demoStore.removeRecording(bandId, songId, recording.id)).then(() => undefined);
  await apiFetch(`${recordingsUrl(bandId, songId)}/${recording.id}`, { method: 'DELETE' });
}

export async function renameSongRecording(
  bandId: string,
  songId: string,
  recording: SongRecording,
  newName: string,
): Promise<void> {
  if (isDemoMode) {
    return demoStore.delay(demoStore.renameRecording(bandId, songId, recording.id, newName)).then(() => undefined);
  }
  await apiFetch(`${recordingsUrl(bandId, songId)}/${recording.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: newName }),
  });
}
