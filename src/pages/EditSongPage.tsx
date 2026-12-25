import { useLocation, useParams, Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import AddSongForm from '../components/AddSongForm';
import { useSongBand } from '../hooks/useSongBand';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Song } from '../types';
import { useTranslation } from 'react-i18next';

type SongPageState = {
  backTo?: string;
  backLabel?: string;
  bandId?: string;
  returnTo?: { path: string; state?: unknown };
};

export default function EditSongPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { bandSongListsByBandId, addSongToBandSongList, removeSongFromBandSongList, updateBandSong } = useBands();
  const pageState = location.state as SongPageState | null;
  const { bandId: scopedBandId, song, loading } = useSongBand(id);

  useDocumentTitle(song ? t('songList.editSong', { title: song.title }) : t('songPages.editSong'));

  if (loading) {
    return <p className="bands-status">{t('songPages.loadingSong')}</p>;
  }

  if (!scopedBandId) {
    return <Navigate to="/" replace />;
  }

  const bandId: string = scopedBandId;

  const songListOptions = (bandSongListsByBandId[bandId] ?? []).map((list) => ({
    id: list.id,
    label: list.name,
  }));

  const initialSongListId =
    (bandSongListsByBandId[bandId] ?? []).find((list) => (song ? list.songIds.includes(song.id) : false))?.id ?? '';

  async function handleSave(updatedSong: Song, base?: Song): Promise<string | null> {
    return updateBandSong(bandId, updatedSong, base);
  }

  if (!song) {
    return (
      <div className="not-found">
        <p>{t('songPages.songNotFound')}</p>
        <Link to={pageState?.backTo ?? '/'} className="back-link"><ArrowLeft size={16} /> {t('songPages.backToList')}</Link>
      </div>
    );
  }

  return (
    <div>
      {pageState?.returnTo ? (
        <Link to={pageState.returnTo.path} state={pageState.returnTo.state} replace className="back-link"><ArrowLeft size={16} /> {t('songPages.backToConcert')}</Link>
      ) : (
        <Link to={`/songs/${song.id}`} state={pageState ?? undefined} className="back-link"><ArrowLeft size={16} /> {t('songPages.backToSong')}</Link>
      )}
      <AddSongForm
        mode="edit"
        initialSong={song}
        onSave={handleSave}
        songListOptions={songListOptions}
        initialSongListId={initialSongListId}
        onSongListChange={(nextSongListId, previousSongListId, songId) => {
          if (previousSongListId && previousSongListId !== nextSongListId) {
            void removeSongFromBandSongList(bandId, previousSongListId, songId);
          }
          if (nextSongListId) {
            void addSongToBandSongList(bandId, nextSongListId, songId);
          }
        }}
        songPageState={pageState ?? undefined}
      />
    </div>
  );
}
