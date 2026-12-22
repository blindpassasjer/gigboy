import * as demoStore from '../demo/demoStore';
import { pressKitFiles, resolveTarget, type OfflineItem, type OfflineTarget } from './offlineItems';

const STEP_MS = 140;

/**
 * The demo's data already lives in the browser, so there is nothing to fetch: this walks through
 * the songs and pictures at a believable pace and reports the space it would have taken.
 */
export async function demoSave(
  target: OfflineTarget,
  includeRecordings: boolean,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<OfflineItem | null> {
  const { bandId } = target;
  const [songs, songLists, setlists, gigs, riders, pressKits] = await Promise.all([
    demoStore.songsCrud.list(bandId),
    demoStore.songListsCrud.list(bandId),
    demoStore.setlistsCrud.list(bandId),
    demoStore.gigsCrud.list(bandId),
    demoStore.ridersCrud.list(bandId),
    demoStore.pressKitsCrud.list(bandId),
  ]);
  const resolved = resolveTarget(target, { songs, songLists, setlists, gigs, riders, pressKits });
  if (!resolved) return null;

  const files: Record<string, number> = {};
  const pictures = resolved.pressKit ? pressKitFiles(resolved.pressKit, demoStore.listPressKitImages(bandId)) : [];
  const steps = resolved.songIds.length + pictures.length;
  const step = async (index: number) => {
    signal.throwIfAborted();
    await demoStore.delay(null, STEP_MS);
    onProgress((index + 1) / steps);
  };
  if (target.kind === 'rider') files[target.id] = JSON.stringify(riders.find((rider) => rider.id === target.id)).length;
  for (const [index, songId] of resolved.songIds.entries()) {
    await step(index);
    files[songId] = JSON.stringify(songs.find((song) => song.id === songId)).length;
    for (const attachment of demoStore.listAttachments(bandId, songId)) files[attachment.id] = attachment.sizeBytes;
    if (includeRecordings) {
      for (const recording of demoStore.listRecordings(bandId, songId)) files[recording.id] = recording.sizeBytes;
    }
  }
  for (const [index, picture] of pictures.entries()) {
    await step(resolved.songIds.length + index);
    files[picture.url] = picture.bytes;
  }
  return { ...target, name: resolved.name, rehearsal: resolved.rehearsal, songCount: resolved.songIds.length, files };
}
