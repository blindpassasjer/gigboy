import { useLocation, useParams, Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import SongView from '../components/SongView';
import { useSongBand } from '../hooks/useSongBand';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

type SongPageState = {
  backTo?: string;
  backLabel?: string;
  bandId?: string;
};

export default function SongPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const pageState = location.state as SongPageState | null;
  const { bandId, song, loading } = useSongBand(id);

  useDocumentTitle(song ? song.title : loading ? t('songPages.loadingSongTitle') : t('songPages.songNotFoundTitle'));

  if (loading) {
    return <p className="bands-status">{t('songPages.loadingSong')}</p>;
  }

  if (!bandId) {
    return <Navigate to="/" replace />;
  }

  const backTo = pageState?.backTo ?? '/';
  const backLabel = pageState?.backLabel?.trim();
  const backLinkText = backLabel ? t('songPages.returnTo', { label: backLabel }) : t('songPages.allSongs');

  if (!song) {
    return (
      <div className="not-found">
        <p>{t('songPages.songNotFound')}</p>
        <Link to={backTo} className="back-link"><ArrowLeft size={16} /> {backLinkText}</Link>
      </div>
    );
  }

  return (
    <div>
      <Link to={backTo} className="back-link"><ArrowLeft size={16} /> {backLinkText}</Link>
      <SongView song={song} bandId={bandId} />
    </div>
  );
}
