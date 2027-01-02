import { memo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ListMinus, SquarePen, Trash2 } from 'lucide-react';
import type { Song } from '../types';
import type { SongBadgeCounts } from '../hooks/useSongListBadges';
import { formatDuration } from '../utils/duration';
import { bandKey } from '../utils/chordParser';
import { useTranslation } from 'react-i18next';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';
import MoreMenu from './ui/MoreMenu';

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

/** The key in a tile, then title, artist, length and tempo: the same spot on every card. */
export const SongPreviewCard = memo(function SongPreviewCard({ song, counts, pageState, canDelete, onDelete, onRemove }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const key = bandKey(song);
  const facts = [
    song.durationSeconds ? formatDuration(song.durationSeconds) : '',
    song.tempo ? `${song.tempo} ${t('songForm.bpm')}` : '',
  ].filter(Boolean).join(' · ');

  return (
    <article className="song-preview-card">
      <Link to={`/songs/${song.id}`} state={pageState} className="song-preview-card-link" draggable={false}>
        {key ? (
          <span
            className={`song-preview-key${key.length > 3 ? ' song-preview-key--long' : ''}`}
            title={t('songMeta.key', { key })}
          >
            {key}
          </span>
        ) : (
          <span className="song-preview-key song-preview-key--none" aria-hidden="true">–</span>
        )}
        <div className="song-preview-card-main">
          <span className="song-preview-title">{song.title}</span>
          {song.artist && <span className="song-preview-artist">{song.artist}</span>}
          {facts && <span className="song-preview-facts">{facts}</span>}
        </div>
        <div className="song-preview-meta">
          <SongMetaBadges song={{ ...song, key: undefined, tempo: undefined, durationSeconds: undefined }} counts={counts} />
          <LanguageBadge code={song.language} size="sm" />
          {song.tags?.map((tag) => (
            <span key={tag} className="tag">
              {tag}
            </span>
          ))}
        </div>
      </Link>
      <MoreMenu
        label={`${t('pageHeader.moreActions')}: ${song.title}`}
        items={[
          {
            label: t('common.edit'),
            icon: <SquarePen size={15} aria-hidden="true" />,
            onSelect: () => navigate(`/songs/${song.id}/edit`, { state: pageState }),
          },
          onRemove && {
            label: t('bandMembers.remove'),
            icon: <ListMinus size={15} aria-hidden="true" />,
            onSelect: () => onRemove(song),
          },
          canDelete && {
            label: t('pageHeader.deleteSong'),
            icon: <Trash2 size={15} aria-hidden="true" />,
            onSelect: () => onDelete(song),
            danger: true,
          },
        ]}
      />
    </article>
  );
});
