// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Gig, InputList, PressKit, Setlist, Song, SongList } from '../../types';
import { OFFLINE_CACHE, preferOfflineFiles } from './offlineCache';
import { getOfflineSnapshot, removeOffline, resolveTarget, saveOffline, type OfflineTarget } from './offlineItems';

const songs = ['s1', 's2', 's3', 's4'].map((id) => ({ id, title: id })) as Song[];
const setlists = [{ id: 'set', name: 'Saturday', songIds: ['s1', 'break-1', 's2', 'deleted'] }] as unknown as Setlist[];
const songLists = [{ id: 'list', name: 'New ones', songIds: ['s2', 's4'] }] as unknown as SongList[];
const gigs = [
  { id: 'gig', kind: 'gig', title: 'The Pub', setlistId: 'set', songIds: ['s3', 's1'], songListIds: ['list'], pressKitId: 'kit' },
] as unknown as Gig[];
const riders = [{ id: 'rider', name: 'Club rider' }] as InputList[];
const pressKits = [{ id: 'kit', name: 'Main kit', imageIds: ['i1'] }] as unknown as PressKit[];
const data = { songs, songLists, setlists, gigs, riders, pressKits };

const setlist: OfflineTarget = { kind: 'setlist', bandId: 'b1', id: 'set' };
const songlist: OfflineTarget = { kind: 'songlist', bandId: 'b1', id: 'list' };
const pressKit: OfflineTarget = { kind: 'pressKit', bandId: 'b1', id: 'kit' };
const IMAGES = '/api/bands/b1/press-kit-images';
const RECORDING = '/api/bands/b1/songs/s2/recordings/r1/download';

describe('what a saved item needs', () => {
  it("takes a setlist's songs in order, without breaks and deleted songs", () => {
    expect(resolveTarget(setlist, data)).toMatchObject({ name: 'Saturday', songIds: ['s1', 's2'] });
  });

  it("takes a gig's setlist, own songs and song lists, each song once", () => {
    expect(resolveTarget({ kind: 'gig', bandId: 'b1', id: 'gig' }, data)).toMatchObject({
      name: 'The Pub', rehearsal: false, songIds: ['s1', 's2', 's3', 's4'],
    });
  });

  it('takes a rider and a press kit without any songs, and the kit linked to a gig', () => {
    expect(resolveTarget({ kind: 'rider', bandId: 'b1', id: 'rider' }, data)).toEqual({ name: 'Club rider', songIds: [] });
    expect(resolveTarget(pressKit, data)).toEqual({ name: 'Main kit', songIds: [], pressKit: pressKits[0] });
    expect(resolveTarget({ kind: 'gig', bandId: 'b1', id: 'gig' }, data)?.pressKit).toBe(pressKits[0]);
  });

  it('is nothing once the item is gone', () => {
    expect(resolveTarget({ ...pressKit, id: 'other' }, data)).toBeNull();
    expect(resolveTarget({ kind: 'rider', bandId: 'b1', id: 'other' }, data)).toBeNull();
    expect(resolveTarget({ ...songlist, id: 'other' }, data)).toBeNull();
  });
});

describe('saving and removing', () => {
  let stored: Map<string, Response>;
  let failOn: string | null;

  beforeEach(() => {
    stored = new Map();
    failOn = null;
    vi.stubGlobal('caches', {
      has: async () => true,
      open: async (name: string) => {
        expect(name).toBe(OFFLINE_CACHE);
        return {
          match: async (url: string) => stored.get(url),
          put: async (url: string, response: Response) => { stored.set(url, response); },
          delete: async (url: string) => stored.delete(url),
        };
      },
    });
    const answers: Record<string, unknown> = {
      songs: { songs }, setlists: { setlists }, 'song-lists': { songLists }, gigs: { gigs },
      riders: { riders }, 'press-kits': { pressKits },
      'press-kit-images': {
        images: ['i1', 'i2'].map((id) => ({
          id, url: `${IMAGES}/${id}/download`, thumbUrl: `${IMAGES}/${id}/thumb`, sizeBytes: 9, thumbSizeBytes: 2,
        })),
      },
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === failOn) return new Response('{}', { status: 500 });
      if (url === RECORDING) return new Response('sound');
      if (url.endsWith('/s2/recordings')) {
        return new Response(JSON.stringify({ recordings: [{ id: 'r1', downloadUrl: RECORDING, sizeBytes: 5 }] }));
      }
      return new Response(JSON.stringify(answers[url.split('/').pop() ?? ''] ?? {}));
    }));
  });

  afterEach(async () => {
    for (const item of getOfflineSnapshot().items) await removeOffline(item);
    vi.unstubAllGlobals();
  });

  it("stores each song's answers and files, and points links at the saved file", async () => {
    expect(await saveOffline(setlist)).toBe('saved');
    expect(getOfflineSnapshot().items).toMatchObject([{ id: 'set', name: 'Saturday', songCount: 2 }]);
    expect(stored.has('/api/bands/b1/songs/s1/hand-notes')).toBe(true);
    expect(stored.has('/api/bands/b1/songs/s3/hand-notes')).toBe(false);
    expect(stored.has(RECORDING)).toBe(true);
    const [here, away] = await preferOfflineFiles([{ downloadUrl: RECORDING }, { downloadUrl: '/api/other/download' }]);
    expect(here.downloadUrl).toBe(`${RECORDING}?offline=1`);
    expect(away.downloadUrl).toBe('/api/other/download');
  });

  it("stores a press kit's own pictures in full, and only thumbnails of the band's others", async () => {
    expect(await saveOffline(pressKit)).toBe('saved');
    expect([...stored.keys()].filter((url) => url.startsWith(`${IMAGES}/`)).sort()).toEqual([
      `${IMAGES}/i1/download`, `${IMAGES}/i1/thumb`, `${IMAGES}/i2/thumb`,
    ]);
    expect(stored.has('/api/bands/b1/press-kits/kit/share')).toBe(true);
    expect(stored.has('/api/bands/b1/songs/s1/hand-notes')).toBe(false);
  });

  it('keeps what another saved item still needs when one is removed', async () => {
    await saveOffline(setlist);
    await saveOffline(songlist);
    await removeOffline(setlist);
    expect(stored.has('/api/bands/b1/songs/s1/hand-notes')).toBe(false);
    expect(stored.has('/api/bands/b1/songs/s2/hand-notes')).toBe(true);
    expect(stored.has(RECORDING)).toBe(true);
    await removeOffline(songlist);
    expect(stored.size).toBe(0);
  });

  it('leaves nothing behind when saving fails, and keeps the old copy when an update fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failOn = RECORDING;
    expect(await saveOffline(setlist)).toBe('failed');
    expect(getOfflineSnapshot()).toMatchObject({ items: [], saving: {} });
    expect(stored.size).toBe(0);

    failOn = null;
    await saveOffline(setlist);
    const before = stored.size;
    failOn = '/api/bands/b1/songs/s1/attachments';
    expect(await saveOffline(setlist)).toBe('failed');
    expect(getOfflineSnapshot().items).toHaveLength(1);
    expect(stored.size).toBe(before);
    consoleError.mockRestore();
  });
});
