import { useLocation } from 'react-router-dom';
import { useBands } from '../context/BandsContext';
import type { Song } from '../types';

type SongRouteState = { bandId?: string } | null;

/**
 * Band ids go into API paths (`/api/bands/<id>/…`), so one taken from a link must look like an id.
 * Otherwise `?bandId=../../admin/…` would point the page's requests at another endpoint.
 */
const BAND_ID = /^[A-Za-z0-9_-]{1,64}$/;

function asBandId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && BAND_ID.test(trimmed) ? trimmed : null;
}

/**
 * Resolves which band a song route belongs to: router state, then `?bandId=`,
 * then whichever loaded band library contains the song. A direct link carries
 * neither state nor query, so the band can only be inferred once the libraries
 * have loaded — `loading` stays true until then so pages don't redirect early.
 */
export function useSongBand(songId: string | undefined): {
  bandId: string | null;
  song: Song | null;
  loading: boolean;
} {
  const location = useLocation();
  const { bands, bandSongsByBandId, loading: bandsLoading } = useBands();
  const pageState = location.state as SongRouteState;
  const bandIdFromQuery = asBandId(new URLSearchParams(location.search).get('bandId'));

  const inferredBandId = songId
    ? (Object.entries(bandSongsByBandId).find(([, songs]) => songs.some((s) => s.id === songId))?.[0] ?? null)
    : null;
  const bandId = asBandId(pageState?.bandId) ?? bandIdFromQuery ?? inferredBandId ?? null;
  const song = bandId ? ((bandSongsByBandId[bandId] ?? []).find((s) => s.id === songId) ?? null) : null;

  const librariesLoading = bandsLoading
    || (bandId ? bandSongsByBandId[bandId] === undefined : bands.some((b) => bandSongsByBandId[b.id] === undefined));

  return { bandId, song, loading: !song && librariesLoading };
}
