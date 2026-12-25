/**
 * What happens to saved items over time: refreshing, signing out, a device changing hands, a full
 * disk, a dead connection. offlineItems.test.ts covers what saving one stores.
 */
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_CACHE, OFFLINE_CACHE } from './offlineCache';

type Offline = typeof import('./offlineItems');
const setlist = { kind: 'setlist', bandId: 'b1', id: 'set' } as const;
const KEY = 'setlist:b1:set';
const RECORDING = '/api/bands/b1/songs/s1/recordings/r1/download';
const absolute = (url: string) => new URL(url, window.location.origin).href;

let stores: Map<string, Map<string, Response>>;
let server: { setlists: unknown[]; onRequest: (url: string, signal: AbortSignal) => void | Promise<unknown> };
let onPut: (url: string) => void;
let online: boolean;
let offline: Offline;
const stopFns: Array<() => void> = [];

const cacheKeys = () => [...(stores.get(OFFLINE_CACHE)?.keys() ?? [])];

/** A fresh page load: the module reads what the last one left in localStorage. */
async function openApp(): Promise<Offline> {
  stopFns.splice(0).forEach((stop) => stop());
  vi.resetModules();
  offline = await import('./offlineItems');
  return offline;
}
function signIn(userId: string) {
  stopFns.push(offline.startOffline(userId));
}

beforeEach(async () => {
  localStorage.clear();
  stores = new Map();
  server = { setlists: [{ id: 'set', name: 'Saturday', songIds: ['s1'] }], onRequest: () => undefined };
  onPut = () => undefined;
  online = true;
  vi.stubGlobal('Blob', NodeBlob); // jsdom's can't be read
  vi.stubEnv('PROD', true);
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
  vi.stubGlobal('caches', {
    has: async (name: string) => stores.has(name),
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        keys: async () => [...store.keys()].map((url) => ({ url })),
        match: async (url: string) => store.get(absolute(url)),
        put: async (url: string, response: Response) => { onPut(url); store.set(absolute(url), response); },
        delete: async (url: string) => store.delete(absolute(url)),
      };
    },
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    await server.onRequest(url, init.signal!);
    if (!online) throw new TypeError('Failed to fetch');
    const answers: Record<string, unknown> = {
      songs: { songs: [{ id: 's1', title: 'One' }] },
      setlists: { setlists: server.setlists },
      recordings: { recordings: [{ id: 'r1', downloadUrl: RECORDING, sizeBytes: 5 }] },
    };
    return url === RECORDING ? new Response('sound') : new Response(JSON.stringify(answers[url.split('/').pop()!] ?? {}));
  }));
  await openApp();
});

afterEach(() => {
  stopFns.splice(0).forEach((stop) => stop());
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const names = () => offline.getOfflineSnapshot().items.map((item) => item.name);
const status = () => offline.offlineStatus(offline.getOfflineSnapshot(), KEY).state;

describe('saving', () => {
  it('shows progress that only goes forward, then lasts until the next visit', async () => {
    const seen: number[] = [];
    offline.subscribeOffline(() => {
      const progress = offline.getOfflineSnapshot().saving[KEY];
      if (progress !== undefined) seen.push(progress);
    });
    expect(status()).toBe('none');
    const saving = offline.saveOffline(setlist);
    expect(status()).toBe('saving');
    await saving;
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen[seen.length - 1]).toBe(1);
    expect(status()).toBe('saved');

    await openApp();
    expect(names()).toEqual(['Saturday']);
  });

  it.each([
    ['halfway', '/api/bands/b1/songs/s1/recordings'],
    ['with the last file just in', RECORDING],
  ])('can be cancelled %s, leaving nothing behind', async (_when, during) => {
    server.onRequest = (url) => { if (url === during) offline.cancelSaving(setlist); };
    expect(await offline.saveOffline(setlist)).toBe('cancelled');
    expect(status()).toBe('none');
    expect(cacheKeys()).toEqual([]);
  });

  it('says when the device is full', async () => {
    onPut = (url) => { if (url === RECORDING) throw new DOMException('Full', 'QuotaExceededError'); };
    expect(await offline.saveOffline(setlist)).toBe('noSpace');
    expect(status()).toBe('none');
    expect(cacheKeys()).toEqual([]);
  });

  it('gives up on a connection that has gone dead', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();
    server.onRequest = (url, signal) => (url !== RECORDING ? undefined : new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    const saving = offline.saveOffline(setlist);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(status()).toBe('saving');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await saving).toBe('failed');
  });

  it('starts over when asked again meanwhile, and ends up with one item', async () => {
    const first = offline.saveOffline(setlist);
    const second = offline.saveOffline(setlist);
    expect(await Promise.all([first, second])).toEqual(['cancelled', 'saved']);
    expect(names()).toEqual(['Saturday']);
    expect(status()).toBe('saved');
  });

  it('leaves recordings out when they are switched off, and removes those saved before', async () => {
    await offline.saveOffline(setlist);
    expect(cacheKeys()).toContain(absolute(RECORDING));
    await offline.setIncludeRecordings(false);
    expect(cacheKeys()).not.toContain(absolute(RECORDING));
    expect(status()).toBe('saved');
    await openApp();
    expect(offline.getOfflineSnapshot().includeRecordings).toBe(false);
  });

  it('counts what items share once in the total', async () => {
    server.setlists = [
      { id: 'set', name: 'Saturday', songIds: ['s1'] }, { id: 'set2', name: 'Sunday', songIds: ['s1'] },
    ];
    await offline.saveOffline(setlist);
    await offline.saveOffline({ ...setlist, id: 'set2' });
    const { items } = offline.getOfflineSnapshot();
    expect(items).toHaveLength(2);
    expect(offline.offlineTotalBytes(items)).toBe(offline.offlineItemBytes(items[0]));
  });
});

describe('keeping up to date', () => {
  it('brings saved items up to date on opening the app, and lets go of deleted ones', async () => {
    server.setlists = [
      { id: 'set', name: 'Saturday', songIds: ['s1'] }, { id: 'set2', name: 'Sunday', songIds: [] },
    ];
    await offline.saveOffline(setlist);
    await offline.saveOffline({ ...setlist, id: 'set2' });
    server.setlists = [{ id: 'set', name: 'Saturday, late show', songIds: ['s1'] }];
    await openApp();
    signIn('me');
    await vi.waitFor(() => expect(names()).toEqual(['Saturday, late show']));
  });

  it('keeps everything when opened without a connection, and updates once it is back', async () => {
    await offline.saveOffline(setlist);
    const stored = cacheKeys();
    server.setlists = [{ id: 'set', name: 'Renamed', songIds: ['s1'] }];
    online = false;
    await openApp();
    signIn('me');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(names()).toEqual(['Saturday']);
    expect(cacheKeys()).toEqual(stored);

    online = true;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(names()).toEqual(['Renamed']));
  });

  it('asks again at most every 15 minutes, but sooner after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await offline.saveOffline(setlist);
    const now = vi.spyOn(Date, 'now');
    const requests = async (at: number) => {
      vi.mocked(fetch).mockClear();
      now.mockReturnValue(at);
      await offline.refreshOffline();
      return vi.mocked(fetch).mock.calls.length;
    };
    const start = Date.now();
    const MINUTE = 60_000;
    expect(await requests(start)).toBeGreaterThan(0);
    expect(await requests(start + 14 * MINUTE)).toBe(0);
    server.onRequest = () => { throw new TypeError('Failed to fetch'); };
    expect(await requests(start + 16 * MINUTE)).toBeGreaterThan(0);
    server.onRequest = () => undefined;
    expect(await requests(start + 17 * MINUTE)).toBeGreaterThan(0);
    expect(status()).toBe('saved');
  });

  it('notices when the browser has dropped part of a saved item', async () => {
    await offline.saveOffline(setlist);
    stores.get(OFFLINE_CACHE)!.delete(absolute(RECORDING));
    online = false;
    await openApp();
    signIn('me');
    await vi.waitFor(() => expect(status()).toBe('incomplete'));
    online = true;
    await offline.saveOffline(setlist);
    expect(status()).toBe('saved');
  });
});

describe('whose device it is', () => {
  it('forgets everything on signing out, also what was only opened', async () => {
    await offline.saveOffline(setlist);
    stores.set(API_CACHE, new Map());
    await offline.clearOffline();
    expect(names()).toEqual([]);
    expect([...stores.keys()]).toEqual([]);
    await openApp();
    expect(names()).toEqual([]);
  });

  it("removes the last person's songs when someone else signs in", async () => {
    signIn('me');
    await offline.saveOffline(setlist);
    online = false; // so nothing is fetched again
    await openApp();
    signIn('me');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(names()).toEqual(['Saturday']);

    signIn('someone-else');
    await vi.waitFor(() => expect(names()).toEqual([]));
    expect(stores.has(OFFLINE_CACHE)).toBe(false);
  });

  it('stores nothing after signing out in the middle of saving', async () => {
    let signedOut: Promise<void> | undefined;
    server.onRequest = (url) => { if (url === RECORDING) signedOut = offline.clearOffline(); };
    expect(await offline.saveOffline(setlist)).toBe('cancelled');
    await signedOut;
    expect(names()).toEqual([]);
    expect(cacheKeys()).toEqual([]);
  });
});
