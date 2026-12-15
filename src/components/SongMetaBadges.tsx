import { useMemo } from 'react';
import { Gauge, KeyRound, StickyNote, Paperclip, Mic, Calendar, Clock, Guitar } from 'lucide-react';
import type { Song } from '../types';
import type { SongBadgeCounts } from '../hooks/useSongListBadges';
import { formatDuration } from '../utils/duration';
import { extractTabBlocks } from '../utils/tabParser';
import { useTranslation } from 'react-i18next';

interface Props {
  song: Song;
  counts?: SongBadgeCounts;
  pulseTempo?: boolean;
}

export default function SongMetaBadges({ song, counts, pulseTempo = false }: Props) {
  const { t } = useTranslation();
  // A song "has tabs" if its ChordPro contains at least one non-empty {start_of_tab} block — the same
  // definition the song view uses to render tablature.
  const hasTabs = useMemo(() => extractTabBlocks(song.chordpro ?? '').length > 0, [song.chordpro]);

  const hasAny =
    hasTabs || song.tempo || song.key || song.date || song.durationSeconds
    || (counts && (counts.notes > 0 || counts.attachments > 0 || counts.recordings > 0));

  if (!hasAny) return null;

  return (
    <>
      {song.key && (
        <span className="song-meta-badge" title={t('songMeta.key', { key: song.key })}>
          <KeyRound size={11} /> {song.key}
        </span>
      )}
      {hasTabs && (
        <span className="song-meta-badge song-meta-badge--tab" title={t('songMeta.hasTabs')}>
          <Guitar size={11} /> {t('songMeta.tabs')}
        </span>
      )}
      {song.date && (
        <span className="song-meta-badge" title={t('songMeta.date', { date: song.date })}>
          <Calendar size={11} /> {song.date}
        </span>
      )}
      {song.durationSeconds ? (
        <span className="song-meta-badge" title={t('songMeta.duration', { duration: formatDuration(song.durationSeconds) })}>
          <Clock size={11} /> {formatDuration(song.durationSeconds)}
        </span>
      ) : null}
      {song.tempo ? (
        <span
          className={`song-meta-badge${pulseTempo ? ' song-meta-badge--pulse' : ''}`}
          title={t('songMeta.tempo', { tempo: song.tempo })}
        >
          <Gauge size={11} /> {song.tempo}
          {pulseTempo && (
            <>
              <span
                className="tempo-pulse-ring"
                style={{ animationDuration: `${60000 / song.tempo}ms` }}
                aria-hidden="true"
              />
              <span
                className="tempo-pulse-dot"
                style={{ animationDuration: `${60000 / song.tempo}ms` }}
                aria-hidden="true"
              />
            </>
          )}
        </span>
      ) : null}
      {counts && counts.notes > 0 && (
        <span className="song-meta-badge" title={t('songMeta.notes', { count: counts.notes })}>
          <StickyNote size={11} /> {counts.notes}
        </span>
      )}
      {counts && counts.attachments > 0 && (
        <span className="song-meta-badge" title={t('songMeta.attachments', { count: counts.attachments })}>
          <Paperclip size={11} /> {counts.attachments}
        </span>
      )}
      {counts && counts.recordings > 0 && (
        <span className="song-meta-badge" title={t('songMeta.recordings', { count: counts.recordings })}>
          <Mic size={11} /> {counts.recordings}
        </span>
      )}
    </>
  );
}
