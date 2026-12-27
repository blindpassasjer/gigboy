import type { Gig, InputList, PressKit, Setlist, Song, SongList } from '../../types';
import type { PressKitImage } from '../dataClient/types';
import type { SongAttachment } from '../songAttachments';
import type { SongRecording } from '../songRecordings';
import { isDemoMode } from '../demo/demoMode';
import { readStoredString, removeStoredString, writeStoredString } from '../safeStorage';
import { withoutReload } from '../reloadGuard';
import { API_CACHE, OFFLINE_CACHE } from './offlineCache';

/**
 * Gigs, setlists, songlists, technical riders and press kits saved to this device. Saving one stores
 * every API answer and file it needs in the offline cache, by URL, and the service worker
 * (src/sw/sw.ts) answers from there when the network can't. What is saved is listed in localStorage.
 */

export type OfflineKind = 'setlist' | 'songlist' | 'gig' | 'rider' | 'pressKit';

export interface OfflineTarget {
  kind: OfflineKind;
  bandId: string;
  id: string;
}

export interface OfflineItem extends OfflineTarget {
  name: string;
  /** Everything stored for it, with sizes. Items share entries, e.g. two gigs with the same song. */
  files: Record<string, number>;
  songCount: number;
  /** The gig is a rehearsal. */
  rehearsal?: boolean;
}

export type OfflineStatus =
  | { state: 'none' }
  | { state: 'saving'; progress: number }
  | { state: 'saved' }
  /** Saved before, but the browser has since dropped some of it. */
  | { state: 'incomplete' };

export type SaveResult = 'saved' | 'cancelled' | 'gone' | 'noSpace' | 'failed';

export interface OfflineSnapshot {
  items: OfflineItem[];
  /** Progress from 0 to 1 by item key, while an item is being saved for the first time. */
  saving: Record<string, number>;
  incomplete: string[];
  includeRecordings: boolean;
}

const ITEMS_KEY = 'gigboy-offline-items';
const OWNER_KEY = 'gigboy-offline-owner';
const RECORDINGS_KEY = 'gigboy-offline-recordings';
const PARALLEL_REQUESTS = 4;
/** A request that brings nothing for this long is given up on. */
const STALLED_AFTER_MS = 20_000;
const REFRESH_EVERY_MS = 15 * 60_000;

/** The band-wide answers the app asks for on its way to a saved item. Riders are whole in theirs. */
const BAND_RESOURCES = [
  'songs', 'song-lists', 'setlists', 'gigs', 'tours', 'riders', 'press-kits',
  'gig-availability', 'calendar-feed', 'chord-voicings', 'song-prefs',
];

export function offlineKey(target: OfflineTarget): string {
  return `${target.kind}:${target.bandId}:${target.id}`;
}

// ─── State ───────────────────────────────────────────────────────────────────

function readItems(): OfflineItem[] {
  try {
    const parsed: unknown = JSON.parse(readStoredString(ITEMS_KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as OfflineItem[]) : [];
  } catch {
    return [];
  }
}

let snapshot: OfflineSnapshot = {
  items: readItems(),
  saving: {},
  incomplete: [],
  includeRecordings: readStoredString(RECORDINGS_KEY) !== 'no',
};
const listeners = new Set<() => void>();

function update(patch: Partial<OfflineSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  if (patch.items) writeStoredString(ITEMS_KEY, JSON.stringify(patch.items));
  listeners.forEach((listener) => listener());
}

export function subscribeOffline(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOfflineSnapshot(): OfflineSnapshot {
  return snapshot;
}

export function offlineStatus(state: OfflineSnapshot, key: string): OfflineStatus {
  if (key in state.saving) return { state: 'saving', progress: state.saving[key] };
  if (!state.items.some((item) => offlineKey(item) === key)) return { state: 'none' };
  return { state: state.incomplete.includes(key) ? 'incomplete' : 'saved' };
}

/** Bytes used by all saved items together, counting what they share once. */
export function offlineTotalBytes(items: OfflineItem[]): number {
  return Object.values(Object.assign({}, ...items.map((item) => item.files)) as Record<string, number>)
    .reduce((sum, bytes) => sum + bytes, 0);
}

export function offlineItemBytes(item: OfflineItem): number {
  return Object.values(item.files).reduce((sum, bytes) => sum + bytes, 0);
}

/**
 * Whether this browser can keep things offline. Needs the service worker, which browsers only allow
 * over HTTPS (or on localhost), and which development builds don't have.
 */
export function offlineSupported(): boolean {
  if (isDemoMode) return true;
  return import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window;
}

// ─── Saving ──────────────────────────────────────────────────────────────────

class RequestError extends Error {
  constructor(readonly status: number, url: string) {
    super(`${url} answered ${status}`);
  }
}

/** Saves one item: fetches into the cache, counting what it stored. */
class SaveJob {
  readonly files: Record<string, number> = {};
  /** Set once the item has failed, so requests still under way don't store anything more. */
  stopped = false;

  constructor(private readonly cache: Cache, private readonly signal: AbortSignal) {}

  /**
   * Fetches the whole of a URL, giving up when nothing arrives for a while: a connection that
   * stalls would otherwise hold up every save after this one.
   */
  private async fetch(url: string, onBytes?: (bytes: number) => void): Promise<{ body: Blob; headers: Headers }> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    let timer = setTimeout(abort, STALLED_AFTER_MS);
    const stillAlive = () => {
      clearTimeout(timer);
      timer = setTimeout(abort, STALLED_AFTER_MS);
    };
    this.signal.addEventListener('abort', abort);
    try {
      this.signal.throwIfAborted();
      // `no-store` makes the service worker step aside, so this is the server's answer or an error.
      const response = await fetch(url, { credentials: 'include', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new RequestError(response.status, url);
      const chunks: BlobPart[] = [];
      const reader = response.body?.getReader();
      for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
        stillAlive();
        chunks.push(part.value);
        onBytes?.(part.value.byteLength);
      }
      return { body: new Blob(chunks), headers: response.headers };
    } finally {
      clearTimeout(timer);
      this.signal.removeEventListener('abort', abort);
    }
  }

  private async store(url: string, body: Blob, headers: Headers): Promise<void> {
    if (this.stopped) throw new Error('Saving stopped.');
    await this.cache.put(url, new Response(body, { headers }));
  }

  /** Fetches an API answer afresh, stores it and returns it. */
  async json<T>(url: string): Promise<T> {
    const { body, headers } = await this.fetch(url);
    const data = JSON.parse(await body.text()) as T;
    await this.store(url, body, headers);
    this.files[url] = body.size;
    return data;
  }

  /** Stores a file unless it already is: a file never changes under the same URL. */
  async file(url: string, sizeBytes: number, onBytes: (bytes: number) => void): Promise<void> {
    if (!(await this.cache.match(url))) {
      try {
        const { body, headers } = await this.fetch(url, onBytes);
        await this.store(url, body, headers);
      } catch (error) {
        // Deleted since it was listed, or missing on the server: nothing to save.
        if (error instanceof RequestError && error.status === 404) return;
        throw error;
      }
    }
    this.files[url] = sizeBytes;
  }
}

async function inParallel<T>(tasks: T[], run: (task: T) => Promise<void>): Promise<void> {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, async () => {
    for (let task = queue.shift(); task !== undefined; task = queue.shift()) await run(task);
  }));
}

export interface BandData {
  songs: Song[];
  songLists: SongList[];
  setlists: Setlist[];
  gigs: Gig[];
  riders: InputList[];
  pressKits: PressKit[];
}

interface ResolvedTarget {
  name: string;
  songIds: string[];
  /** The press kit itself, or the one linked to the gig. */
  pressKit?: PressKit;
  rehearsal?: boolean;
}

/** The songs and press kit an item needs, or null if it no longer exists. */
export function resolveTarget(target: OfflineTarget, data: BandData): ResolvedTarget | null {
  if (target.kind === 'rider') {
    const rider = data.riders.find((r) => r.id === target.id);
    return rider ? { name: rider.name, songIds: [] } : null;
  }
  if (target.kind === 'pressKit') {
    const pressKit = data.pressKits.find((k) => k.id === target.id);
    return pressKit ? { name: pressKit.name, songIds: [], pressKit } : null;
  }
  let name: string;
  let songIds: string[];
  let pressKit: PressKit | undefined;
  let rehearsal: boolean | undefined;
  if (target.kind !== 'gig') {
    const list = (target.kind === 'setlist' ? data.setlists : data.songLists).find((l) => l.id === target.id);
    if (!list) return null;
    name = list.name;
    songIds = list.songIds;
  } else {
    const gig = data.gigs.find((g) => g.id === target.id);
    if (!gig) return null;
    name = gig.title;
    rehearsal = gig.kind === 'rehearsal';
    pressKit = data.pressKits.find((k) => k.id === gig.pressKitId);
    const setlistSongs = data.setlists.find((s) => s.id === gig.setlistId)?.songIds ?? [];
    const listSongs = (gig.songListIds ?? []).flatMap((id) => data.songLists.find((l) => l.id === id)?.songIds ?? []);
    songIds = [...setlistSongs, ...(gig.songIds ?? []), ...listSongs];
  }
  const existing = new Set(data.songs.map((song) => song.id));
  // Setlists hold break ids next to song ids, and may still name a deleted song.
  return { name, rehearsal, pressKit, songIds: [...new Set(songIds)].filter((id) => existing.has(id)) };
}

/** The pictures a press kit's page shows: its own in full, and a thumbnail of every one the band has. */
export function pressKitFiles(kit: PressKit, images: PressKitImage[]): Array<{ url: string; bytes: number }> {
  return images.flatMap((image) => [
    { url: image.thumbUrl, bytes: image.thumbSizeBytes },
    ...(kit.imageIds.includes(image.id) ? [{ url: image.url, bytes: image.sizeBytes }] : []),
  ]);
}

async function fetchItem(
  target: OfflineTarget,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<OfflineItem | null> {
  const cache = await caches.open(OFFLINE_CACHE);
  const job = new SaveJob(cache, signal);
  const band = `/api/bands/${target.bandId}`;

  try {
    await job.json('/api/auth/me');
    await job.json('/api/bands');
    const answers: Record<string, unknown> = {};
    await inParallel(BAND_RESOURCES, async (resource) => {
      answers[resource] = await job.json(`${band}/${resource}`);
    });
    const resolved = resolveTarget(target, {
      songs: (answers.songs as { songs?: Song[] }).songs ?? [],
      songLists: (answers['song-lists'] as { songLists?: SongList[] }).songLists ?? [],
      setlists: (answers.setlists as { setlists?: Setlist[] }).setlists ?? [],
      gigs: (answers.gigs as { gigs?: Gig[] }).gigs ?? [],
      riders: (answers.riders as { riders?: InputList[] }).riders ?? [],
      pressKits: (answers['press-kits'] as { pressKits?: PressKit[] }).pressKits ?? [],
    });
    if (!resolved) return null;
    onProgress(0.1);

    // Charts, notes and lists of files are small; the files themselves are most of the wait.
    const files: Array<{ url: string; bytes: number }> = [];
    if (resolved.pressKit) {
      await job.json(`${band}/press-kits/${resolved.pressKit.id}/share`);
      const { images = [] } = await job.json<{ images?: PressKitImage[] }>(`${band}/press-kit-images`);
      files.push(...pressKitFiles(resolved.pressKit, images));
    }
    let songsDone = 0;
    await inParallel(resolved.songIds, async (songId) => {
      const song = `${band}/songs/${songId}`;
      await job.json(`${song}/hand-notes`);
      await job.json(`${song}/capo`);
      const { attachments = [] } = await job.json<{ attachments?: SongAttachment[] }>(`${song}/attachments`);
      const { recordings = [] } = await job.json<{ recordings?: SongRecording[] }>(`${song}/recordings`);
      files.push(...attachments.map((a) => ({ url: a.downloadUrl, bytes: a.sizeBytes })));
      if (snapshot.includeRecordings) {
        files.push(...recordings.map((r) => ({ url: r.downloadUrl, bytes: r.sizeBytes })));
        for (const recording of recordings) {
          if (recording.commentCount) await job.json(`${song}/recordings/${recording.id}/comments`);
        }
      }
      songsDone += 1;
      onProgress(0.1 + 0.3 * (songsDone / resolved.songIds.length));
    });

    const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
    let bytesDone = 0;
    await inParallel(files, async (file) => {
      await job.file(file.url, file.bytes, (bytes) => {
        bytesDone += bytes;
        onProgress(0.4 + 0.6 * Math.min(1, bytesDone / Math.max(1, totalBytes)));
      });
    });

    signal.throwIfAborted(); // cancelled while the last file was being stored: clean up below
    return { ...target, name: resolved.name, rehearsal: resolved.rehearsal, songCount: resolved.songIds.length, files: job.files };
  } catch (error) {
    job.stopped = true;
    // Drop what a failed first save left behind; what other items use stays.
    await removeUnused(Object.keys(job.files));
    throw error;
  }
}

/** Removes those of the given entries that no saved item needs. */
async function removeUnused(urls: string[]): Promise<void> {
  const needed = new Set(snapshot.items.flatMap((item) => Object.keys(item.files)));
  const cache = await caches.open(OFFLINE_CACHE);
  await Promise.all(urls.filter((url) => !needed.has(url)).map((url) => cache.delete(url)));
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key));
}

function findItem(key: string): OfflineItem | undefined {
  return snapshot.items.find((entry) => offlineKey(entry) === key);
}

/** Adds or replaces an item and clears out what nothing needs any more. */
async function storeItem(key: string, item: OfflineItem): Promise<void> {
  const previous = findItem(key);
  update({
    items: previous ? snapshot.items.map((entry) => (entry === previous ? item : entry)) : [...snapshot.items, item],
    saving: withoutKey(snapshot.saving, key),
    incomplete: snapshot.incomplete.filter((entry) => entry !== key),
  });
  if (previous && !isDemoMode) await removeUnused(Object.keys(previous.files));
}

// One at a time: items share entries, so two at once could remove what the other just stored.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

const controllers = new Map<string, AbortController>();

function failureReason(error: unknown, signal: AbortSignal): SaveResult {
  if (signal.aborted) return 'cancelled';
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'noSpace';
  return 'failed';
}

/** Saves an item, or brings a saved one up to date (without showing progress). */
export function saveOffline(target: OfflineTarget): Promise<SaveResult> {
  const key = offlineKey(target);
  // Asked again while still at it (the setlist changed meanwhile, say): start over.
  controllers.get(key)?.abort();
  const controller = new AbortController();
  controllers.set(key, controller);
  const showProgress = offlineStatus(snapshot, key).state !== 'saved';
  const onProgress = (progress: number) => {
    if (showProgress && !controller.signal.aborted) update({ saving: { ...snapshot.saving, [key]: progress } });
  };
  onProgress(0);

  return enqueue(async (): Promise<SaveResult> => {
    try {
      controller.signal.throwIfAborted();
      const item = isDemoMode
        ? await (await import('./demoOffline')).demoSave(target, snapshot.includeRecordings, controller.signal, onProgress)
        : await withoutReload(() => fetchItem(target, controller.signal, onProgress));
      controller.signal.throwIfAborted();
      if (!item) {
        void removeOffline(target);
        return 'gone';
      }
      await storeItem(key, item);
      // Ask the browser not to clear them when the device runs low on space.
      void navigator.storage?.persist?.().catch(() => false);
      return 'saved';
    } catch (error) {
      const reason = failureReason(error, controller.signal);
      if (reason === 'failed') console.error('Failed to save for offline use.', error);
      return reason;
    } finally {
      if (controllers.get(key) === controller) {
        controllers.delete(key);
        if (key in snapshot.saving) update({ saving: withoutKey(snapshot.saving, key) });
      }
    }
  });
}

export function cancelSaving(target: OfflineTarget): void {
  const key = offlineKey(target);
  controllers.get(key)?.abort();
  update({ saving: withoutKey(snapshot.saving, key) });
}

/** Takes an item off the list at once; its files go when nothing is being saved. */
export async function removeOffline(target: OfflineTarget): Promise<void> {
  const key = offlineKey(target);
  controllers.get(key)?.abort();
  const item = findItem(key);
  if (!item) return;
  update({
    items: snapshot.items.filter((entry) => entry !== item),
    incomplete: snapshot.incomplete.filter((entry) => entry !== key),
  });
  if (!isDemoMode) await enqueue(() => removeUnused(Object.keys(item.files)));
}

// ─── Keeping up to date ──────────────────────────────────────────────────────

let refreshedAt = 0;

/** Brings every saved item up to date, at most every 15 minutes unless forced. */
export async function refreshOffline(force = false): Promise<void> {
  if (isDemoMode || !offlineSupported() || !navigator.onLine || snapshot.items.length === 0) return;
  if (!force && Date.now() - refreshedAt < REFRESH_EVERY_MS) return;
  refreshedAt = Date.now();
  const results = await Promise.all(snapshot.items.map((item) => saveOffline(item)));
  // No connection after all: try again next time rather than in 15 minutes.
  if (results.includes('failed')) refreshedAt = 0;
}

/** Finds saved items the browser has dropped parts of. */
async function checkComplete(): Promise<void> {
  const cache = await caches.open(OFFLINE_CACHE);
  const stored = new Set((await cache.keys()).map((request) => request.url));
  const missing = (url: string) => !stored.has(new URL(url, window.location.origin).href);
  update({
    incomplete: snapshot.items.filter((item) => Object.keys(item.files).some(missing)).map(offlineKey),
  });
}

export async function setIncludeRecordings(include: boolean): Promise<void> {
  writeStoredString(RECORDINGS_KEY, include ? 'yes' : 'no');
  update({ includeRecordings: include });
  await refreshOffline(true);
}

/** Forgets everything kept on this device: on signing out, or when someone else signs in. */
export async function clearOffline(): Promise<void> {
  controllers.forEach((controller) => controller.abort());
  removeStoredString(OWNER_KEY);
  update({ items: [], saving: {}, incomplete: [] });
  if (typeof caches === 'undefined') return;
  await Promise.all([caches.delete(OFFLINE_CACHE), caches.delete(API_CACHE)]).catch(() => undefined);
}

/** Call once a user is known. Returns a function that stops the background updates. */
export function startOffline(userId: string): () => void {
  if (isDemoMode || !offlineSupported()) return () => undefined;
  const refresh = () => {
    if (document.visibilityState === 'visible') void refreshOffline();
  };
  void (async () => {
    const owner = readStoredString(OWNER_KEY);
    if (owner && owner !== userId) await clearOffline();
    writeStoredString(OWNER_KEY, userId);
    if (snapshot.items.length > 0) await checkComplete();
    refresh();
  })().catch((error) => console.error('Failed to check what is saved offline.', error));
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    window.removeEventListener('online', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
