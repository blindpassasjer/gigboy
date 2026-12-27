/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import type { WorkboxPlugin } from 'workbox-core/types';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { createPartialResponse } from 'workbox-range-requests';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { API_CACHE, OFFLINE_CACHE, OFFLINE_FILE_PARAM, offlineFileKey } from '../lib/offline/offlineCache';
import { createSavedResponder } from './savedResponses';

declare const self: ServiceWorkerGlobalScope;

// A new version waits until the app says it is a good moment (src/lib/appUpdate.ts). Versions up to
// 0.7.4 never say so: the first version after them takes over at once, and leaves this mark behind.
const UPDATES_WAIT_MARK = 'gigboy-updates-wait';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.has(UPDATES_WAIT_MARK).then((waits) => (waits ? undefined : self.skipWaiting())));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.open(UPDATES_WAIT_MARK));
});
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

// ─── Saved files ────────────────────────────────────────────────────────

// Only links marked as saved (see preferOfflineFiles) come through here.
registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin && url.pathname.startsWith('/api/') && url.searchParams.has(OFFLINE_FILE_PARAM),
  async ({ request, url }) => {
    const cache = await caches.open(OFFLINE_CACHE);
    const saved = await cache.match(offlineFileKey(url), { ignoreVary: true });
    if (!saved) return fetch(request);
    // Audio elements ask for the file in pieces.
    return request.headers.has('range') ? createPartialResponse(request, saved) : saved;
  },
);

// ─── API answers ─────────────────────────────────────────────────────────────

// A request that never gets an answer holds on to one of the few connections a browser allows, so
// a spell of dead signal could block the app after the signal is back. Files may take their time.
const giveUpWhenStalled: WorkboxPlugin = {
  requestWillFetch: async ({ request }) =>
    request.mode === 'navigate' || request.url.endsWith('/download')
      ? request
      : new Request(request, { signal: AbortSignal.timeout(30_000) }),
};

const recentlyOpened = new NetworkFirst({
  cacheName: API_CACHE,
  networkTimeoutSeconds: 10,
  plugins: [giveUpWhenStalled, new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 })],
});

const respondWithSaved = createSavedResponder({
  fetch: (request, signal) => fetch(request, { signal }),
  update: async (request, response) => {
    const cache = await caches.open(OFFLINE_CACHE);
    // The item may have been removed while the request was under way.
    if (await cache.match(request, { ignoreVary: true })) await cache.put(request, response);
  },
  isOnline: () => self.navigator.onLine,
});

registerRoute(
  ({ url, sameOrigin, request }) =>
    sameOrigin
    && url.pathname.startsWith('/api/')
    // `no-store` asks for the server's own answer: the clock reading (a stale or delayed one
    // would put the shared beat off), and items being saved for offline use.
    && request.cache !== 'no-store'
    // An endless event stream, and sound files (Range / 206 partial answers): neither may be
    // cached or reassembled here. Both misbehave badly in the installed app.
    && !url.pathname.endsWith('/session/stream')
    && !/\/recordings\/[^/]+\/download$/.test(url.pathname),
  async ({ request, event }) => {
    const cache = await caches.open(OFFLINE_CACHE);
    const saved = await cache.match(request, { ignoreVary: true });
    if (!saved) return recentlyOpened.handle({ request, event });
    // A press kit's picture never changes under the same URL, so there is no need to ask again.
    if (/\/press-kit-images\/[^/]+\/(download|thumb)$/.test(new URL(request.url).pathname)) return saved;
    const { response, done } = respondWithSaved(request, saved);
    event.waitUntil(done);
    return response;
  },
);
