import { formatDate as formatLocaleDate } from '../i18n/format';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Song } from '../types';
import { loadSongRevisions, restoreSongRevision, type SongRevision } from '../lib/songRevisions';
import { parseFeel } from '../utils/feel';
import { diffLines, fieldChanges } from '../utils/textDiff';
import { showConfirmToast } from '../utils/toastDialogs';
import toast from '../utils/anchoredToast';
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';

/** Field labels arrive in English from the server and from `fieldChanges`; show them in the UI language. */
const FIELD_LABEL_KEYS: Record<string, string> = {
  Title: 'title', Artist: 'artist', 'Music by': 'composer', 'Lyrics by': 'lyricist', Language: 'language', Languages: 'languages', Tags: 'tags',
  'Lyrics & chords': 'lyrics', Capo: 'capo', Key: 'key', Tempo: 'tempo', 'Time signature': 'timeSignature', Feel: 'feel', Date: 'date', Duration: 'duration',
};

function fieldLabel(label: string): string {
  const key = FIELD_LABEL_KEYS[label];
  return key ? i18n.t(`songHistory.fields.${key}`) : label;
}

/** A value as shown: a feel is stored as a keyword, the rest as people typed it. */
function fieldValue(label: string, value: string): string {
  const feel = label === 'Feel' ? parseFeel(value) : undefined;
  return feel ? i18n.t(`feel.${feel}`) : value;
}

interface Props {
  bandId: string;
  song: Song;
  canRestore: boolean;
  /** Called after a successful restore with the updated song. */
  onRestored: (song: Song) => void;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diffMs = Date.now() - then;
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return i18n.t('songHistory.justNow');
  if (mins < 60) return i18n.t('songHistory.minutesAgo', { count: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return i18n.t('songHistory.hoursAgo', { count: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return i18n.t('songHistory.daysAgo', { count: days });
  return formatLocaleDate(iso);
}

export default function SongHistoryPanel({ bandId, song, canRestore, onRestored }: Props) {
  const { t } = useTranslation();
  const [revisions, setRevisions] = useState<SongRevision[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    loadSongRevisions(bandId, song.id)
      .then((rows) => setRevisions(rows))
      .catch((err) => toast.error(err instanceof Error ? err.message : i18n.t('songHistory.loadFailed')))
      .finally(() => setLoading(false));
  }, [bandId, song.id]);

  useEffect(refresh, [refresh]);

  const selectedIndex = useMemo(
    () => revisions.findIndex((r) => r.id === selectedId),
    [revisions, selectedId],
  );
  const selected = selectedIndex >= 0 ? revisions[selectedIndex] : null;
  // Revisions are newest-first, so the "previous" version is the next index.
  const previous = selectedIndex >= 0 ? revisions[selectedIndex + 1] ?? null : null;

  const lyricDiff = useMemo(() => {
    if (!selected) return null;
    const before = String(previous?.snapshot.chordpro ?? '');
    const after = String(selected.snapshot.chordpro ?? '');
    if (before === after) return null;
    return diffLines(before, after);
  }, [selected, previous]);

  const metaChanges = useMemo(() => {
    if (!selected) return [];
    return fieldChanges(previous?.snapshot ?? {}, selected.snapshot);
  }, [selected, previous]);

  const handleRestore = useCallback(
    async (revision: SongRevision) => {
      const ok = await showConfirmToast(
        i18n.t('songHistory.restoreConfirm', { when: relativeTime(revision.createdAt) }),
        { confirmLabel: i18n.t('songHistory.restore') },
      );
      if (!ok) return;
      setRestoringId(revision.id);
      try {
        const updated = await restoreSongRevision(bandId, song.id, revision.id);
        onRestored(updated);
        toast.success(i18n.t('songHistory.restored'));
        refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : i18n.t('songHistory.restoreFailed'));
      } finally {
        setRestoringId(null);
      }
    },
    [bandId, song.id, onRestored, refresh],
  );

  if (loading) return <p className="song-history-empty">{t('songHistory.loading')}</p>;
  if (revisions.length === 0) return <p className="song-history-empty">{t('songHistory.empty')}</p>;

  return (
    <div className="song-history">
      <ol className="song-history-list">
        {revisions.map((revision, i) => (
          <li key={revision.id}>
            <button
              type="button"
              className={`song-history-item${revision.id === selectedId ? ' song-history-item--active' : ''}`}
              onClick={() => setSelectedId((cur) => (cur === revision.id ? null : revision.id))}
            >
              <span className="song-history-item-main">
                <strong>{revision.editorDisplayName || t('songHistory.someone')}</strong>
                <span className="song-history-item-changed">
                  {i === revisions.length - 1 && revision.changed[0] === 'Created'
                    ? t('songHistory.created')
                    : revision.changed.length
                      ? t('songHistory.changed', { fields: revision.changed.map(fieldLabel).join(', ') })
                      : t('songHistory.savedNoChanges')}
                </span>
              </span>
              <span className="song-history-item-time">{relativeTime(revision.createdAt)}</span>
            </button>
            {revision.id === selectedId && (
              <div className="song-history-detail">
                {metaChanges.length > 0 && (
                  <table className="song-history-fields">
                    <tbody>
                      {metaChanges.map((change) => (
                        <tr key={change.label}>
                          <th>{fieldLabel(change.label)}</th>
                          <td className="song-history-before">{fieldValue(change.label, change.before)}</td>
                          <td className="song-history-after">{fieldValue(change.label, change.after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {lyricDiff && (
                  <pre className="song-history-diff">
                    {lyricDiff.map((op, idx) => (
                      <span key={idx} className={`song-history-diff-line song-history-diff-line--${op.type}`}>
                        {op.type === 'add' ? '+ ' : op.type === 'del' ? '- ' : '  '}
                        {op.text || ' '}
                        {'\n'}
                      </span>
                    ))}
                  </pre>
                )}
                {!lyricDiff && metaChanges.length === 0 && (
                  <p className="song-history-empty">{t('songHistory.noFieldDiffs')}</p>
                )}
                {canRestore && i !== 0 && (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => { void handleRestore(revision); }}
                    disabled={restoringId === revision.id}
                  >
                    <RotateCcw size={13} /> {restoringId === revision.id ? t('songHistory.restoring') : t('songHistory.restoreThis')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
