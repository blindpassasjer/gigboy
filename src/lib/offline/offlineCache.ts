/**
 * Names shared by the page (which fills the offline cache, see offlineItems.ts) and the
 * service worker (which answers from it, see src/sw/sw.ts).
 */

/** Everything saved for offline use: API answers and files, by URL. Only removed on request. */
export const OFFLINE_CACHE = 'gigboy-offline';

/** Recently opened API answers, kept for a day. Not a promise: entries come and go. */
export const API_CACHE = 'api-cache';

/**
 * Marks a file's link as "there is a saved copy". The service worker leaves files alone
 * unless a link says so, because sound and video requests are fragile to pass through it.
 */
export const OFFLINE_FILE_PARAM = 'offline';

/** The URL a saved file is stored under: its link without the marker. */
export function offlineFileKey(url: URL): string {
  const key = new URL(url.href);
  key.searchParams.delete(OFFLINE_FILE_PARAM);
  return key.href;
}

export function withOfflineMarker(downloadUrl: string): string {
  return `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}${OFFLINE_FILE_PARAM}=1`;
}

/** Points files that are saved to their saved copy; the rest keep their normal link. */
export async function preferOfflineFiles<T extends { downloadUrl: string }>(files: T[]): Promise<T[]> {
  if (files.length === 0 || typeof caches === 'undefined') return files;
  try {
    if (!(await caches.has(OFFLINE_CACHE))) return files;
    const cache = await caches.open(OFFLINE_CACHE);
    return await Promise.all(files.map(async (file) => (
      (await cache.match(file.downloadUrl)) ? { ...file, downloadUrl: withOfflineMarker(file.downloadUrl) } : file
    )));
  } catch {
    return files;
  }
}
