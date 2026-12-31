import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ListMinus, SquarePen, Trash2 } from 'lucide-react';
import type { Song } from '../types';
import type { SongBadgeCounts } from '../hooks/useSongListBadges';
import { parseChordPro } from '../utils/chordParser';
import { useTranslation } from 'react-i18next';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';

interface Props {
  song: Song;
  counts?: SongBadgeCounts;
  /** Tells the song's page where to lead back to. */
  pageState?: { backTo: string; backLabel: string; bandId?: string };
  canDelete: boolean;
  onDelete: (song: Song) => void;
  /** Takes the song out of the list it is shown in, when it can be. */
  onRemove?: (song: Song) => void;
}

/** The first lines of the lyrics, or null when there are none. */
function lyricPreview(chordpro: string): string | null {
  const lyricLines = parseChordPro(chordpro)
    .filter((line) => line.type === 'chord-lyric')
    .map((line) => line.segments?.map((segment) => segment.lyric).join('').trim() ?? '')
    .filter(Boolean);
  if (lyricLines.length === 0) return null;

  const preview = lyricLines.slice(0, 2).join(' ');
  return preview.length > 150 ? `${preview.slice(0, 147).trimEnd()}...` : preview;
}

// Memoized, so a letter typed in the search box only renders the songs that come and go: keep the props stable.
export const SongRow = memo(function SongRow({ song, counts, pageState, canDelete, onDelete, onRemove }: Props) {
  const { t } = useTranslation();

  return (
    <li>
      <div className="song-card">
        <Link to={`/songs/${song.id}`} state={pageState} className="song-card-link" draggable={false}>
          <div className="song-card-main">
            <span className="song-card-title">{song.title}</span>
            {song.artist && <span className="song-card-artist">{song.artist}</span>}
          </div>
          <div className="song-card-meta">
            <LanguageBadge code={song.language} size="sm" />
            {song.tags?.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
            <SongMetaBadges song={song} counts={counts} />
          </div>
        </Link>
        <div className="song-actions">
          <Link
            to={`/songs/${song.id}/edit`}
            draggable={false}
            state={pageState}
            className="song-action-btn song-action-btn--edit"
            title={t('songList.editSong', { title: song.title })}
            aria-label={t('songList.editSong', { title: song.title })}
          >
            <SquarePen size={14} />
          </Link>
          {onRemove && (
            <button
              className="song-action-btn song-action-btn--remove"
              onClick={() => onRemove(song)}
              title={t('songList.removeSong', { title: song.title })}
              aria-label={t('songList.removeSong', { title: song.title })}
            >
              <ListMinus size={14} />
            </button>
          )}
          {canDelete ? (
            <button
              className="song-action-btn song-action-btn--delete"
              onClick={() => onDelete(song)}
              title={t('songList.deleteSong', { title: song.title })}
              aria-label={t('songList.deleteSong', { title: song.title })}
            >
              <Trash2 size={14} />
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
});

export const SongPreviewCard = memo(function SongPreviewCard({ song, counts, pageState, canDelete, onDelete, onRemove }: Props) {
  const { t } = useTranslation();
  const preview = useMemo(() => lyricPreview(song.chordpro), [song.chordpro]) ?? t('songList.noLyricPreview');

  return (
    <article className="song-preview-card">
      <Link to={`/songs/${song.id}`} state={pageState} className="song-preview-card-link" draggable={false}>
        <div className="song-preview-card-main">
          <span className="song-card-title">{song.title}</span>
          {song.artist && <span className="song-card-artist">{song.artist}</span>}
        </div>
        <p className="song-preview-text">{preview}</p>
        <div className="song-card-meta">
          <LanguageBadge code={song.language} size="sm" />
          {song.tags?.map((tag) => (
            <span key={tag} className="tag">
              {tag}
            </span>
          ))}
          <SongMetaBadges song={song} counts={counts} />
        </div>
      </Link>
      <div className="song-actions song-actions--stacked">
        <Link
          to={`/songs/${song.id}/edit`}
          draggable={false}
          state={pageState}
          className="song-action-btn song-action-btn--edit"
          title={t('songList.editSong', { title: song.title })}
          aria-label={t('songList.editSong', { title: song.title })}
        >
          <SquarePen size={14} />
        </Link>
        {onRemove && (
          <button
            className="song-action-btn song-action-btn--remove"
            onClick={() => onRemove(song)}
            title={t('songList.removeSong', { title: song.title })}
            aria-label={t('songList.removeSong', { title: song.title })}
          >
            <ListMinus size={14} />
          </button>
        )}
        {canDelete ? (
          <button
            className="song-action-btn song-action-btn--delete"
            onClick={() => onDelete(song)}
            title={t('songList.deleteSong', { title: song.title })}
            aria-label={t('songList.deleteSong', { title: song.title })}
          >
            <Trash2 size={14} />
          </button>
        ) : null}
      </div>
    </article>
  );
});
