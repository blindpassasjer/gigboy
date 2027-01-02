import { useMemo } from 'react';
import { Gauge, KeyRound, StickyNote, Paperclip, Mic, Calendar, Clock, Guitar, Music2 } from 'lucide-react';
import type { Song } from '../types';
import type { SongBadgeCounts } from '../hooks/useSongListBadges';
import { formatDuration } from '../utils/duration';
import { bandKey } from '../utils/chordParser';
import { extractTabBlocks } from '../utils/tabParser';
import { useTranslation } from 'react-i18next';
import TempoPulse from './TempoPulse';

interface Props {
  song: Song;
  counts?: SongBadgeCounts;
  pulseTempo?: boolean;
  /** Show the time signature and feel too: on the song's own page, lists have no room. */
  showTime?: boolean;
}

export default function SongMetaBadges({ song, counts, pulseTempo = false, showTime = false }: Props) {
  const { t } = useTranslation();
  // A song "has tabs" if its ChordPro contains at least one non-empty {start_of_tab} block — the same
  // definition the song view uses to render tablature.
  const hasTabs = useMemo(() => extractTabBlocks(song.chordpro ?? '').length > 0, [song.chordpro]);

  // A feel is only worth a badge when it isn't the ordinary one.
  const time = showTime ? [song.timeSignature, song.feel && t(`feel.${song.feel}`)].filter(Boolean).join(' · ') : '';

  const key = bandKey(song);

  const hasAny =
    hasTabs || time || song.tempo || key || song.date || song.durationSeconds
    || (counts && (counts.notes > 0 || counts.attachments > 0 || counts.recordings > 0));

  if (!hasAny) return null;

  return (
    <>
      {key && (
        <span className="song-meta-badge song-meta-badge--key" title={t('songMeta.key', { key })}>
          <KeyRound size={11} /> {key}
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
        <span className="song-meta-badge song-meta-badge--duration" title={t('songMeta.duration', { duration: formatDuration(song.durationSeconds) })}>
          <Clock size={11} /> {formatDuration(song.durationSeconds)}
        </span>
      ) : null}
      {song.tempo ? (
        <span
          className={`song-meta-badge song-meta-badge--tempo${pulseTempo ? ' song-meta-badge--pulse' : ''}`}
          title={t('songMeta.tempo', { tempo: song.tempo })}
        >
          <Gauge size={11} /> {song.tempo}
          {pulseTempo && <TempoPulse bpm={song.tempo} timeSignature={song.timeSignature} ring />}
        </span>
      ) : null}
      {time && (
        <span className="song-meta-badge" title={t('songMeta.time', { time })}>
          <Music2 size={11} /> {time}
        </span>
      )}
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
