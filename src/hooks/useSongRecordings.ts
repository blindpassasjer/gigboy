import i18n from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import toast from '../utils/anchoredToast';
import {
  deleteSongRecording,
  loadSongRecordings,
  uploadSongRecording,
  type RecorderIdentity,
  type SongRecording,
  renameSongRecording,
} from '../lib/songRecordings';

interface Params {
  bandId: string;
  songId: string;
}

export function useSongRecordings({ bandId, songId }: Params) {
  const [recordings, setRecordings] = useState<SongRecording[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    // Another song's recordings don't belong here, however long this song's take to load.
    setRecordings([]);
    if (!songId || !bandId) return;
    let cancelled = false;
    setLoading(true);
    loadSongRecordings(bandId, songId)
      .then((found) => { if (!cancelled) setRecordings(found); })
      .catch((err) => console.error('Failed to load recordings', err))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => {
      cancelled = true;
      setLoading(false);
    };
  }, [bandId, songId]);

  const uploadRecording = useCallback(
    async (blob: Blob, name: string, durationMs: number, recorder: RecorderIdentity, waveformBars?: number[]): Promise<SongRecording> => {
      setUploading(true);
      setUploadError(null);
      try {
        const rec = await uploadSongRecording(bandId, songId, blob, name, durationMs, recorder, waveformBars);
        setRecordings((prev) => [rec, ...prev]);
        return rec;
      } catch (err) {
        const msg = err instanceof Error ? err.message : i18n.t('recorder.saveFailed');
        console.error('Failed to upload recording', err);
        setUploadError(msg);
        throw err; // re-throw so SongRecorder keeps the take for a retry
      } finally {
        setUploading(false);
      }
    },
    [bandId, songId],
  );

  const renameRecording = useCallback(
    async (recording: SongRecording, newName: string) => {
      try {
        await renameSongRecording(bandId, songId, recording, newName);
        setRecordings((prev) =>
          prev.map((r) => (r.id === recording.id ? { ...r, name: newName } : r)),
        );
      } catch (err) {
        console.error('Failed to rename recording', err);
        toast.error(i18n.t('attachments.renameFailed', { name: recording.name }));
      }
    },
    [bandId, songId],
  );

  const deleteRecording = useCallback(
    async (recording: SongRecording) => {
      try {
        await deleteSongRecording(bandId, songId, recording);
        setRecordings((prev) => prev.filter((r) => r.id !== recording.id));
      } catch (err) {
        console.error('Failed to delete recording', err);
        toast.error(i18n.t('attachments.deleteFailed', { name: recording.name }));
      }
    },
    [bandId, songId],
  );

  return { recordings, loading, uploading, uploadError, uploadRecording, deleteRecording, renameRecording };
}
