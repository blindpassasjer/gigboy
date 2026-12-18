import { useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import { breaksAfterSongIndex, buildSetlistEntries, splitIntoSets } from '../lib/setlistBreaks';
import ConcertModeView from '../components/ConcertModeView';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useBandTransposePrefs } from '../hooks/useBandTransposePrefs';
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

  useEffect(() => {
    if (!bandId) return;
    if (bandSetlists.length === 0) {
      void refreshBandSetlists(bandId).catch(() => {});
    }
    if (bandSongs.length === 0) {
      void refreshBandSongs(bandId).catch(() => {});
    }
  }, [bandId, bandSetlists.length, bandSongs.length, refreshBandSetlists, refreshBandSongs]);

  // Started from a song page ("Concert" on a song opened from this setlist): leaving
  // concert mode returns to that song, with its own page state.
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: { path: string; state?: unknown } } | null)?.returnTo;
  const setlistRoute = bandId && setlistId
    ? `/bands/${bandId}/setlists/${setlistId}`
    : `/bands`;
  const backRoute = returnTo?.path ?? setlistRoute;

  const transposeBySongId = useBandTransposePrefs(bandId);
  const { user } = useAuth();
  const session = useSetlistSession({ bandId, setlistId, currentUserId: user?.id });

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
      transposeBySongId={transposeBySongId}
      session={session}
      breaksAfter={breaksAfter}
    />
  );
}
