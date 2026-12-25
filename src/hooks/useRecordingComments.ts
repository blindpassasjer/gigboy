import i18n from '../i18n';
import toast from '../utils/anchoredToast';
import { useCallback, useEffect, useState } from 'react';
import {
  addRecordingComment,
  deleteRecordingComment,
  loadRecordingComments,
  type RecordingComment,
} from '../lib/recordingComments';

interface Params {
  bandId: string;
  songId: string;
  recordingId: string;
  /** Only fetch once this is true (e.g. the comments section is expanded). */
  enabled: boolean;
}

function showFailure(err: unknown) {
  toast.error(err instanceof Error ? err.message : i18n.t('serverErrors.somethingWentWrongPleaseTryAgain'));
}

export function useRecordingComments({ bandId, songId, recordingId, enabled }: Params) {
  const [comments, setComments] = useState<RecordingComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadRecordingComments(bandId, songId, recordingId)
      .then((rows) => {
        if (!cancelled) setComments(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : i18n.t('recorder.loadCommentsFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, songId, recordingId, enabled]);

  /** Whether the comment was posted; if not, the reason has been shown. */
  const add = useCallback(
    async (body: string, atMs: number | null): Promise<boolean> => {
      try {
        const created = await addRecordingComment(bandId, songId, recordingId, { body, atMs });
        setComments((prev) => [...prev, created]);
        return true;
      } catch (err) {
        showFailure(err);
        return false;
      }
    },
    [bandId, songId, recordingId],
  );

  const remove = useCallback(
    async (commentId: string) => {
      try {
        await deleteRecordingComment(bandId, songId, recordingId, commentId);
        setComments((prev) => prev.filter((c) => c.id !== commentId));
      } catch (err) {
        showFailure(err);
      }
    },
    [bandId, songId, recordingId],
  );

  return { comments, loading, error, add, remove };
}
