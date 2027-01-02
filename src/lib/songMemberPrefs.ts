import i18n from '../i18n';
import { serverFetch } from './serverFetch';
import { translateServerError } from '../i18n/serverErrors';
import { isDemoMode } from './demo/demoMode';
import * as demoStore from './demo/demoStore';
import { savesSettled } from './saveLatest';
import { NO_CAPO, type MyCapo } from '../utils/capo';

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

/** A member's capos in a band, keyed by song id. */
export type BandCapos = Record<string, Pick<MyCapo, 'fret' | 'movesSong'>>;

type CapoResponse = { capo?: number } & Partial<Omit<MyCapo, 'fret'>>;

function fromResponse({ capo, movesSong, movedFrom }: CapoResponse): MyCapo {
  return {
    fret: capo ?? NO_CAPO.fret,
    movesSong: movesSong ?? NO_CAPO.movesSong,
    movedFrom: movedFrom ?? NO_CAPO.movedFrom,
  };
}

/** The current user's own capo on a song. */
export async function loadMyCapo(bandId: string, songId: string): Promise<MyCapo> {
  if (isDemoMode) return demoStore.getSongCapo(bandId, songId);
  return fromResponse(await apiFetch<CapoResponse>(`/bands/${bandId}/songs/${songId}/capo`));
}

export async function saveMyCapo(bandId: string, songId: string, { fret, ...moves }: MyCapo): Promise<MyCapo> {
  if (isDemoMode) return demoStore.setSongCapo(bandId, songId, { fret, ...moves });
  return fromResponse(await apiFetch<CapoResponse>(
    `/bands/${bandId}/songs/${songId}/capo`,
    { method: 'PUT', body: JSON.stringify({ capo: fret, ...moves }) },
  ));
}

/** All of the current user's capos in a band, keyed by song id (songs without one left out). */
export async function loadBandCapos(bandId: string): Promise<BandCapos> {
  // Concert Mode can open right after a tap on the song page's capo.
  await savesSettled();
  if (isDemoMode) return demoStore.listBandCapos(bandId);
  const { capos = {}, moving = [] } = await apiFetch<{ capos?: Record<string, number>; moving?: string[] }>(
    `/bands/${bandId}/song-prefs`,
  );
  return Object.fromEntries(
    Object.entries(capos).map(([songId, fret]) => [songId, { fret, movesSong: moving.includes(songId) }]),
  );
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
