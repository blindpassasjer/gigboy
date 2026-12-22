import * as demoStore from '../demo/demoStore';
import { resolveTarget, type OfflineItem, type OfflineTarget } from './offlineItems';

const STEP_MS = 140;

/**
 * The demo's data already lives in the browser, so there is nothing to fetch: this walks through
 * the songs at a believable pace and reports the space it would have taken.
 */
export async function demoSave(
  target: OfflineTarget,
  includeRecordings: boolean,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<OfflineItem | null> {
  const { bandId } = target;
  const [songs, songLists, setlists, gigs] = await Promise.all([
    demoStore.songsCrud.list(bandId),
    demoStore.songListsCrud.list(bandId),
    demoStore.setlistsCrud.list(bandId),
    demoStore.gigsCrud.list(bandId),
  ]);
  const resolved = resolveTarget(target, { songs, songLists, setlists, gigs });
  if (!resolved) return null;

  const files: Record<string, number> = {};
  for (const [index, songId] of resolved.songIds.entries()) {
    signal.throwIfAborted();
    await demoStore.delay(null, STEP_MS);
    files[songId] = JSON.stringify(songs.find((song) => song.id === songId)).length;
    for (const attachment of demoStore.listAttachments(bandId, songId)) files[attachment.id] = attachment.sizeBytes;
    if (includeRecordings) {
      for (const recording of demoStore.listRecordings(bandId, songId)) files[recording.id] = recording.sizeBytes;
    }
    onProgress((index + 1) / resolved.songIds.length);
  }
  return { ...target, name: resolved.name, rehearsal: resolved.rehearsal, songCount: resolved.songIds.length, files };
}
