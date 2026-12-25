import { useCallback, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import { breaksAfterSongIndex, buildSetlistEntries, songIdsOnly, splitIntoSets } from '../lib/setlistBreaks';
import ConcertModeView from '../components/ConcertModeView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRefreshOnReturn } from '../hooks/useRefreshOnReturn';
import { useBandCapos } from '../hooks/useBandCapos';
import { useSetlistSession } from '../hooks/useSetlistSession';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';

export default function BandSetlistConcertPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { bandId, setlistId } = useParams<{ bandId: string; setlistId: string }>();
  const {
    bandSetlistsByBandId,
    bandSongsByBandId,
    refreshBandSetlists,
    refreshBandSongs,
  } = useBands();

  const bandSetlists = useMemo(() => (bandId ? (bandSetlistsByBandId[bandId] ?? []) : []), [bandId, bandSetlistsByBandId]);
  const bandSongs = useMemo(() => (bandId ? (bandSongsByBandId[bandId] ?? []) : []), [bandId, bandSongsByBandId]);

  const setlist = useMemo(
    () => bandSetlists.find((entry) => entry.id === setlistId) ?? null,
    [bandSetlists, setlistId],
  );
  const songsById = useMemo(() => new Map(bandSongs.map((song) => [song.id, song])), [bandSongs]);
  const sets = useMemo(
    () => splitIntoSets(buildSetlistEntries(setlist?.songIds ?? [], songsById, setlist?.breaks)),
    [setlist?.songIds, setlist?.breaks, songsById],
  );
  const setlistSongs = useMemo(() => sets.flatMap((set) => set.songs), [sets]);
  const breaksAfter = useMemo(() => breaksAfterSongIndex(sets), [sets]);

  // Always, not only when nothing is cached: everyone in the band has to be on the same list, and
  // a phone may have had this one open since before it was last changed.
  const refresh = useCallback(() => {
    if (!bandId) return;
    void refreshBandSetlists(bandId).catch(() => {});
    void refreshBandSongs(bandId).catch(() => {});
  }, [bandId, refreshBandSetlists, refreshBandSongs]);
  useEffect(refresh, [refresh]);
  useRefreshOnReturn(refresh);

  // Started from a song page ("Concert" on a song opened from this setlist): leaving
  // concert mode returns to that song, with its own page state.
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: { path: string; state?: unknown } } | null)?.returnTo;
  const setlistRoute = bandId && setlistId
    ? `/bands/${bandId}/setlists/${setlistId}`
    : `/bands`;
  const backRoute = returnTo?.path ?? setlistRoute;

  const capoBySongId = useBandCapos(bandId);
  const { user } = useAuth();
  const session = useSetlistSession({ bandId, setlistId, currentUserId: user?.id });

  // Playing together, everyone goes by their place in the list, so all must have the same one:
  // look at each new song whether someone has changed it.
  const bandSongIndex = session.state?.songIndex;
  useEffect(() => {
    if (bandId && bandSongIndex !== undefined) void refreshBandSetlists(bandId).catch(() => {});
  }, [bandId, bandSongIndex, refreshBandSetlists]);

  // A song that is new to the library as well isn't here yet, and would be left out of the list.
  const unknownSongIds = songIdsOnly(setlist?.songIds ?? []).filter((id) => !songsById.has(id)).join();
  useEffect(() => {
    if (bandId && unknownSongIds) void refreshBandSongs(bandId).catch(() => {});
  }, [bandId, unknownSongIds, refreshBandSongs]);

  useDocumentTitle(setlist ? t('setlistPages.concertDocTitle', { name: setlist.name }) : t('setlistPages.concertMode'));

  if (!setlist) {
    return (
      <div className="not-found">
        <p>{t('setlistPages.notFound')}</p>
        <Link to={setlistRoute} className="back-link"><ArrowLeft size={16} /> {t('setlistPages.backToSetlist')}</Link>
      </div>
    );
  }

  if (setlistSongs.length === 0) {
    return (
      <div className="not-found">
        <p>{t('setlistPages.noSongs')}</p>
        <button type="button" className="btn btn--primary" onClick={() => navigate(setlistRoute)}>{t('setlistPages.backToSetlist')}</button>
      </div>
    );
  }

  return (
    <ConcertModeView
      songs={setlistSongs}
      title={setlist.name}
      backRoute={backRoute}
      backState={returnTo?.state}
      songNotes={setlist.songNotes}
      bandId={bandId}
      canUseMetronome={true}
      capoBySongId={capoBySongId}
      session={session}
      breaksAfter={breaksAfter}
    />
  );
}
