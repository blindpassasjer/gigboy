// @vitest-environment node
/** Deleting things and getting them back: everything has to return as it was. */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Router } from 'express';
import type { PGlite } from '@electric-sql/pglite';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR = `/tmp/gigboy-trash-${process.pid}`;
  return { client: null as unknown as PGlite };
});
vi.mock('../db/client.js', async () => {
  const { client, db } = await (await import('../test/testDb.js')).createTestDb();
  h.client = client;
  return { db };
});

const { serve } = await import('../test/testDb.js');
const { bandTrashRouter } = await import('./bandTrash.js');
const { bandSongsRouter } = await import('./bandSongs.js');
const { bandSongScrollRouter } = await import('./songScroll.js');
const { bandSongListsRouter } = await import('./bandSongLists.js');
const { bandSetlistsRouter } = await import('./bandSetlists.js');
const { bandGigsRouter } = await import('./bandGigs.js');
const { bandToursRouter } = await import('./bandTours.js');
const { bandRidersRouter } = await import('./bandRiders.js');
const { bandPressKitsRouter } = await import('./bandPressKits.js');
const { bandPressKitSharesRouter } = await import('./bandPressKitShares.js');
const { bandPressKitImagesRouter } = await import('./bandPressKitImages.js');
const { bandAttachmentsRouter } = await import('./bandAttachments.js');

let app: Awaited<ReturnType<typeof serve>>;
const B = '/api/bands/b1';
const filesDir = process.env.ATTACHMENTS_DIR!;

beforeAll(async () => {
  app = await serve({
    '/api/bands/:bandId/trash': bandTrashRouter,
    '/api/bands/:bandId/songs/:songId/attachments': bandAttachmentsRouter,
    '/api/bands/:bandId/songs/:songId/scroll': bandSongScrollRouter,
    '/api/bands/:bandId/songs': bandSongsRouter,
    '/api/bands/:bandId/song-lists': bandSongListsRouter,
    '/api/bands/:bandId/setlists': bandSetlistsRouter,
    '/api/bands/:bandId/gigs': bandGigsRouter,
    '/api/bands/:bandId/tours': bandToursRouter,
    '/api/bands/:bandId/riders': bandRidersRouter,
    '/api/bands/:bandId/press-kits': Router({ mergeParams: true }).use(bandPressKitSharesRouter, bandPressKitsRouter),
    '/api/bands/:bandId/press-kit-images': bandPressKitImagesRouter,
  });
});
afterAll(async () => {
  await app.close();
  rmSync(filesDir, { recursive: true, force: true });
});
beforeEach(async () => {
  await h.client.exec('DELETE FROM trash_items; DELETE FROM gigs; DELETE FROM press_kits; DELETE FROM press_kit_images; DELETE FROM songs;');
});

const trash = async (user = 'editor') => (await app.call(user, 'GET', `${B}/trash`)).json.items;
/** The one item of `plural`, without what may differ after a restore. */
async function only(plural: string, path: string) {
  const { json } = await app.call('viewer', 'GET', `${B}/${path}`);
  expect(json[plural]).toHaveLength(1);
  const item = { ...json[plural][0] };
  delete item.sortOrder;
  delete item.updatedAt;
  return item;
}
async function ok(method: string, path: string, body?: unknown) {
  const answer = await app.call('editor', method, `${B}/${path}`, body);
  expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.json)}`).toBe(200);
  return answer.json;
}
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
function form(files: Record<string, [Buffer, string, string]>) {
  const data = new FormData();
  for (const [field, [bytes, type, name]] of Object.entries(files)) data.append(field, new Blob([new Uint8Array(bytes)], { type }), name);
  return data;
}

describe('deleting and restoring', () => {
  const things: Array<{ path: string; plural: string; type: string; name: string; make: () => Promise<string> }> = [
    {
      path: 'songs', plural: 'songs', type: 'song', name: 'Danny Boy',
      make: async () => {
        await ok('POST', 'songs', {
          id: 'song', title: 'Danny Boy', artist: 'Trad.', composer: 'C', lyricist: 'L', playbackUrl: 'https://example.com/a',
          language: 'en', secondaryLanguages: ['ga'], tags: ['slow'], chordpro: '[G]Oh', capo: 2, key: 'G', preferredTranspose: -1,
          tempo: 70, timeSignature: '3/4', feel: 'swing', date: '2026-03-17', durationSeconds: 240,
        });
        await ok('PUT', 'songs/song/scroll', { scrollSeconds: 200 });
        return 'song';
      },
    },
    {
      path: 'song-lists', plural: 'songLists', type: 'songlist', name: 'New ones',
      make: async () => (await ok('POST', 'song-lists', { id: 'list', name: 'New ones', songIds: ['a', 'b'], icon: '🎵' })).songList.id,
    },
    {
      path: 'setlists', plural: 'setlists', type: 'setlist', name: 'Friday',
      make: async () => (await ok('POST', 'setlists', {
        id: 'set', name: 'Friday', icon: '🎸', songIds: ['a', 'break:b1', 'b'], songNotes: { a: 'slowly' }, breaks: { 'break:b1': { minutes: 15 } },
      })).setlist.id,
    },
    {
      path: 'tours', plural: 'tours', type: 'tour', name: 'Summer',
      make: async () => (await ok('POST', 'tours', { id: 'tour', name: 'Summer', icon: '☀️' })).tour.id,
    },
    {
      path: 'gigs', plural: 'gigs', type: 'gig', name: 'The Pub',
      make: async () => {
        await ok('POST', 'songs', { id: 'gig-song', title: 'Encore', language: 'en', chordpro: '' });
        return (await ok('POST', 'gigs', {
          id: 'gig', title: 'The Pub', startsAt: '2027-01-02T20:00:00.000Z', endsAt: '2027-01-02T23:00:00.000Z',
          getInAt: '2027-01-02T16:00:00.000Z', soundCheckAt: '2027-01-02T17:00:00.000Z', timezone: 'Europe/Oslo', venue: 'Pub',
          address: 'Street 1', contactName: 'Kari', contactPhone: '123', contactEmail: 'k@example.com', notes: 'Bring lights',
          status: 'tentative', songIds: ['gig-song'],
        })).gig.id;
      },
    },
    {
      path: 'riders', plural: 'riders', type: 'technicalRider', name: 'Club',
      make: async () => {
        const { rider } = await ok('POST', 'riders', { name: 'Club' });
        await ok('PUT', `riders/${rider.id}`, {
          icon: '🎛️', hospitalityNotes: 'Water', logisticsNotes: 'Van', contactName: 'Kari', contactPhone: '123', contactEmail: 'k@example.com', items: [{ id: 'i', name: 'Vocal' }], drawingLayers: [{ id: 'd' }], publicShareEnabled: true,
        });
        return rider.id;
      },
    },
    {
      path: 'press-kits', plural: 'pressKits', type: 'pressKit', name: 'Festival',
      make: async () => {
        const { pressKit } = await ok('POST', 'press-kits', { name: 'Festival' });
        await ok('PUT', `press-kits/${pressKit.id}`, {
          icon: '📰', richText: '<p>Hi</p>', imageIds: ['x'], videoUrls: ['https://example.com/v'], selectedVideoUrls: ['https://example.com/v'],
          presaveReleaseName: 'EP', presaveReleaseDate: '2027-02-01', presaveUrls: ['https://example.com/p'], selectedPresaveUrls: ['https://example.com/p'],
          tagline: 'Loud', contactName: 'Kari', contactPhone: '123', contactEmail: 'k@example.com', links: ['https://example.com'],
        });
        return pressKit.id;
      },
    },
  ];

  it('creates an imported press kit with everything it came with', async () => {
    const sent = {
      name: 'Festival', icon: '📰', richText: '<p>Hi</p>', imageIds: ['x'], videoUrls: ['https://example.com/v'], tagline: 'Loud',
      contactEmail: 'k@example.com', links: ['https://example.com'], presaveReleaseName: 'EP',
    };
    const { pressKit } = await ok('POST', 'press-kits', { ...sent, id: '', links: [...sent.links, 'javascript:alert(1)'] });
    expect(pressKit).toMatchObject(sent);
  });

  it('keeps both bandmates’ changes to a press kit text', async () => {
    const id = (await ok('POST', 'press-kits', { name: 'Festival' })).pressKit.id;
    const was = '<p>One</p><p>Two</p>';
    await ok('PUT', `press-kits/${id}`, { richText: was });
    await ok('PUT', `press-kits/${id}`, { richText: '<p>One!</p><p>Two</p>', richTextBase: was });
    const { pressKit } = await ok('PUT', `press-kits/${id}`, { richText: '<p>One</p><p>Two!</p>', richTextBase: was });
    expect(pressKit.richText).toBe('<p>One!</p><p>Two!</p>');
  });

  it('refuses a press kit text no one could have written, and keeps the one there was', async () => {
    const id = (await ok('POST', 'press-kits', { name: 'Festival', richText: '<p>One</p>' })).pressKit.id;
    const endless = '<'.repeat(200_001);
    for (const body of [{ richText: endless }, { richText: '<p>x</p>', richTextBase: endless }]) {
      expect((await app.call('editor', 'PUT', `${B}/press-kits/${id}`, body)).status).toBe(413);
    }
    expect((await app.call('editor', 'POST', `${B}/press-kits`, { richText: endless })).status).toBe(413);
    const { pressKits } = await ok('GET', 'press-kits');
    expect(pressKits.find((kit: { id: string }) => kit.id === id).richText).toBe('<p>One</p>');
  });

  it('brings a press kit back at the link already sent out, but not one that was turned off', async () => {
    const id = (await ok('POST', 'press-kits', { name: 'Festival' })).pressKit.id;
    const off = (await ok('POST', `press-kits/${id}/share`)).share.token;
    await ok('POST', `press-kits/${id}/share/disable`);
    const { token } = (await ok('POST', `press-kits/${id}/share`)).share;
    expect(token).not.toBe(off);
    await ok('DELETE', `press-kits/${id}`);
    await ok('POST', `trash/${(await trash())[0].trashId}/restore`);
    const { rows } = await h.client.query('SELECT token, status FROM press_kit_shares');
    expect(rows).toEqual([{ token, status: 'active' }]);
  });

  it.each(things)('brings a $type back with everything it had', async ({ path, plural, type, name, make }) => {
    const id = await make();
    const before = await only(plural, path);
    await ok('DELETE', `${path}/${id}`);
    expect((await app.call('viewer', 'GET', `${B}/${path}`)).json[plural]).toEqual([]);
    const [item] = await trash('viewer');
    expect(item).toMatchObject({ itemType: type, name });

    await ok('POST', `trash/${item.trashId}/restore`);
    expect(await only(plural, path)).toEqual(before);
    expect(await trash()).toEqual([]);
  });

  it('brings a gig back without the tour, setlist, kit and rider that were deleted since', async () => {
    await ok('POST', 'setlists', { id: 'gone', name: 'Gone', songIds: [] });
    await ok('POST', 'gigs', { id: 'gig', title: 'Pub', startsAt: '2027-01-02T20:00:00.000Z', setlistId: 'gone' });
    await ok('DELETE', 'gigs/gig');
    await ok('DELETE', 'setlists/gone');
    const item = (await trash()).find((entry: { itemType: string }) => entry.itemType === 'gig');
    await ok('POST', `trash/${item.trashId}/restore`);
    expect(await only('gigs', 'gigs')).not.toHaveProperty('setlistId');
  });

  it("brings a picture back into the press kits it was in, with its file", async () => {
    const { image } = await ok('POST', 'press-kit-images', form({ file: [png, 'image/png', 'stage.png'], thumb: [png, 'image/png', 't.png'] }));
    const { pressKit } = await ok('POST', 'press-kits', { name: 'Kit' });
    await ok('PUT', `press-kits/${pressKit.id}`, { imageIds: [image.id] });
    await ok('DELETE', `press-kit-images/${image.id}`);
    expect((await only('pressKits', 'press-kits')).imageIds).toEqual([]);

    await ok('POST', `trash/${(await trash())[0].trashId}/restore`);
    expect((await only('pressKits', 'press-kits')).imageIds).toEqual([image.id]);
    const file = await app.call('viewer', 'GET', image.url);
    expect(file.body.equals(png)).toBe(true);
  });

  it("can't bring back a PDF whose song is gone, and keeps it in the trash", async () => {
    await ok('POST', 'songs', { id: 'song', title: 'Song', language: 'en', chordpro: '' });
    const { attachment } = await ok('POST', 'songs/song/attachments', form({ file: [Buffer.from('%PDF-1.4'), 'application/pdf', 'chart.pdf'] }));
    await ok('DELETE', `songs/song/attachments/${attachment.id}`);
    const [item] = await trash();
    expect(item).toMatchObject({ itemType: 'attachment', name: 'chart.pdf' });
    await ok('DELETE', 'songs/song');
    expect((await app.call('editor', 'POST', `${B}/trash/${item.trashId}/restore`)).status).toBe(409);
    expect(await trash()).toHaveLength(2);
  });

  it('puts a restored setlist, tour, rider and press kit back on their gigs, unless the gig has another by now', async () => {
    const { rider } = await ok('POST', 'riders', { name: 'Rider' });
    const { pressKit } = await ok('POST', 'press-kits', { name: 'Kit' });
    await ok('POST', 'setlists', { id: 'linked', name: 'Set', songIds: [] });
    await ok('POST', 'setlists', { id: 'other', name: 'Other', songIds: [] });
    await ok('POST', 'tours', { id: 'linked', name: 'Tour' });
    const links = { setlistId: 'linked', tourId: 'linked', riderId: rider.id, pressKitId: pressKit.id };
    const gig = { title: 'Gig', startsAt: '2027-05-01T18:00:00.000Z', ...links };
    await ok('POST', 'gigs', { id: 'g1', ...gig });
    await ok('POST', 'gigs', { id: 'g2', ...gig });
    for (const path of ['setlists/linked', 'tours/linked', `riders/${rider.id}`, `press-kits/${pressKit.id}`]) await ok('DELETE', path);
    await ok('PUT', 'gigs/g2', { ...gig, setlistId: 'other', tourId: null, riderId: null, pressKitId: null });

    for (const item of await trash()) await ok('POST', `trash/${item.trashId}/restore`);

    const { gigs } = await ok('GET', 'gigs');
    expect(gigs.find((entry: { id: string }) => entry.id === 'g1')).toMatchObject(links);
    expect(gigs.find((entry: { id: string }) => entry.id === 'g2')).toMatchObject({ ...links, setlistId: 'other' });
    for (const path of ['setlists/linked', 'setlists/other', 'tours/linked', `riders/${rider.id}`]) await ok('DELETE', path);
  });

  it('says so when the item is already back', async () => {
    await ok('POST', 'tours', { id: 'twice', name: 'Twice' });
    await ok('DELETE', 'tours/twice');
    await ok('POST', 'tours', { id: 'twice', name: 'Twice' });
    expect((await app.call('editor', 'POST', `${B}/trash/${(await trash())[0].trashId}/restore`)).status).toBe(409);
    await ok('DELETE', 'tours/twice');
  });
});

describe('emptying the trash', () => {
  const pictureInTrash = async () => {
    const { image } = await ok('POST', 'press-kit-images', form({ file: [png, 'image/png', 'a.png'], thumb: [png, 'image/png', 't.png'] }));
    await ok('DELETE', `press-kit-images/${image.id}`);
  };
  const files = () => (existsSync(join(filesDir, 'b1/press-kit')) ? readdirSync(join(filesDir, 'b1/press-kit')) : []);
  beforeEach(() => rmSync(filesDir, { recursive: true, force: true }));

  it('removes the files too, once 30 days have passed', async () => {
    await pictureInTrash();
    await h.client.exec("UPDATE trash_items SET purge_at = now() + interval '1 day'");
    expect(await trash()).toHaveLength(1);
    expect(files()).toHaveLength(2);
    await h.client.exec("UPDATE trash_items SET purge_at = now() - interval '1 minute'");
    expect(await trash()).toEqual([]);
    expect(files()).toEqual([]);
  });

  it('is for the owner only, and leaves other bands alone', async () => {
    await pictureInTrash();
    await h.client.exec(`INSERT INTO trash_items (id, band_id, item_type, payload, deleted_at, purge_at)
      VALUES ('foreign', 'b2', 'tour', '{"name":"Theirs"}', now(), now() + interval '30 days')`);
    const [item] = await trash();
    expect((await app.call('editor', 'DELETE', `${B}/trash/${item.trashId}`)).status).toBe(403);
    expect((await app.call('editor', 'DELETE', `${B}/trash`)).status).toBe(403);
    expect((await app.call('stranger', 'GET', `${B}/trash`)).status).toBe(403);
    expect((await app.call('viewer', 'POST', `${B}/trash/${item.trashId}/restore`)).status).toBe(403);
    // Another band's item can't be reached through this one.
    expect((await app.call('owner', 'POST', `${B}/trash/foreign/restore`)).status).toBe(404);
    expect((await app.call('owner', 'DELETE', `${B}/trash/foreign`)).status).toBe(404);

    expect((await app.call('owner', 'DELETE', `${B}/trash`)).status).toBe(200);
    expect(files()).toEqual([]);
    expect((await app.call('stranger', 'GET', '/api/bands/b2/trash')).json.items).toHaveLength(1);
  });
});
