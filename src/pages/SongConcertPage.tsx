import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ConcertModeView from '../components/ConcertModeView';
import { useSongBand } from '../hooks/useSongBand';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useBandTransposePrefs } from '../hooks/useBandTransposePrefs';
import { useTranslation } from 'react-i18next';

type SongPageState = {
  backTo?: string;
  bandId?: string;
};

export default function SongConcertPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const pageState = location.state as SongPageState | null;
  const { bandId, song, loading } = useSongBand(id);

  // Self-host has no plan gating — the metronome is always available.
  const canUseMetronome = true;

  const backRoute = pageState?.backTo ?? (id ? `/songs/${id}` : '/');

  const transposeBySongId = useBandTransposePrefs(bandId);

  useDocumentTitle(song ? t('setlistPages.concertDocTitle', { name: song.title }) : t('setlistPages.concertMode'));

  if (loading) {
    return <p className="bands-status">{t('songPages.loadingSong')}</p>;
  }

  if (!bandId) {
    return <Navigate to="/" replace />;
  }

  if (!song) {
    return (
      <div className="not-found">
        <p>{t('songPages.songNotFound')}</p>
        <Link to={backRoute} className="back-link"><ArrowLeft size={16} /> {t('setlistPages.back')}</Link>
      </div>
    );
  }

  return (
    <ConcertModeView
      songs={[song]}
      title=""
      backRoute={backRoute}
      bandId={bandId}
      canUseMetronome={canUseMetronome}
      transposeBySongId={transposeBySongId}
    />
  );
}
