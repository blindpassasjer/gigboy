import i18n from '../i18n';
import { serverFetch } from './serverFetch';
import { translateServerError } from '../i18n/serverErrors';
import { isDemoMode } from './demo/demoMode';
import * as demoStore from './demo/demoStore';
import { savesSettled } from './saveLatest';

/**
 * How a song's chords are moved: the band's transpose, and each member's own capo
 * (see server/routes/songTranspose.ts and songMemberPrefs.ts).
 */
const API_BASE = '/api';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await serverFetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let message = i18n.t('serverErrors.requestFailed', { status: response.status });
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = translateServerError(body.error);
    } catch {
      // not JSON
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

/** The fret the current user's capo is on for a song, 0 for none. */
export async function loadMyCapo(bandId: string, songId: string): Promise<number> {
  if (isDemoMode) return demoStore.getSongCapo(bandId, songId);
  const data = await apiFetch<{ capo?: number }>(`/bands/${bandId}/songs/${songId}/capo`);
  return data.capo ?? 0;
}

export async function saveMyCapo(bandId: string, songId: string, capo: number): Promise<number> {
  if (isDemoMode) return demoStore.setSongCapo(bandId, songId, capo);
  const data = await apiFetch<{ capo: number }>(
    `/bands/${bandId}/songs/${songId}/capo`,
    { method: 'PUT', body: JSON.stringify({ capo }) },
  );
  return data.capo;
}

/** All of the current user's capos in a band, keyed by song id (songs without one left out). */
export async function loadBandCapos(bandId: string): Promise<Record<string, number>> {
  // Concert Mode can open right after a tap on the song page's capo.
  await savesSettled();
  if (isDemoMode) return demoStore.listBandCapos(bandId);
  const data = await apiFetch<{ capos?: Record<string, number> }>(`/bands/${bandId}/song-prefs`);
  return data.capos ?? {};
}

/** Saves the key the whole band sees a song in, as semitones from its chart (editors only). */
export async function saveBandTranspose(bandId: string, songId: string, transpose: number): Promise<number> {
  if (isDemoMode) return demoStore.setBandTranspose(bandId, songId, transpose);
  const data = await apiFetch<{ transpose: number }>(
    `/bands/${bandId}/songs/${songId}/band-transpose`,
    { method: 'PUT', body: JSON.stringify({ transpose }) },
  );
  return data.transpose;
}
