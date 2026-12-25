// @vitest-environment node
/**
 * Two bandmates editing the same things, and getting things back afterwards: partial saves, trash
 * restore and song history. Real Express app on PGlite with the real migrations, like
 * permissions.test.ts.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR ??= '/tmp/gigboy-test-attachments';
  return {
    ready: null as unknown as Promise<void>,
    query: null as unknown as (sql: string) => Promise<{ rows: Record<string, unknown>[] }>,
  };
});

vi.mock('../db/client.js', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const schema = await import('../db/schema.js');
  const client = new PGlite();
  const db = drizzle(client, { schema: schema as unknown as Record<string, unknown> });
  h.query = (sql) => client.query(sql);
  h.ready = (async () => {
    const dir = join(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      for (const stmt of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
        if (stmt.trim()) await client.exec(stmt);
      }
    }
    await client.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
        ('anna', 'a@x', 'a@x', 'anna', 'x'), ('bob', 'b@x', 'b@x', 'bob', 'x'),
        ('viewer', 'v@x', 'v@x', 'viewer', 'x'), ('other', 'o@x', 'o@x', 'other', 'x');
      INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'One', 'anna'), ('b2', 'Two', 'other');
      INSERT INTO band_members (band_id, user_id, role) VALUES
        ('b1', 'anna', 'editor'), ('b1', 'bob', 'editor'), ('b1', 'viewer', 'viewer'), ('b2', 'other', 'editor');
    `);
  })();
  return { db };
});

const { bandSetlistsRouter } = await import('./bandSetlists.js');
const { bandTrashRouter } = await import('./bandTrash.js');
const { bandSongsRouter } = await import('./bandSongs.js');
const { bandToursRouter } = await import('./bandTours.js');
const { bandGigsRouter } = await import('./bandGigs.js');
const { bandRidersRouter } = await import('./bandRiders.js');
const { bandSongRevisionsRouter } = await import('./songRevisions.js');

let base: string;
let server: ReturnType<express.Express['listen']>;

async function call(method: string, path: string, user: string, body?: unknown) {
  const res = await fetch(`${base}/api/bands/b1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user-id': user },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { status: res.status, json };
}

/** Deletes something and restores it from the trash again. */
async function deleteAndRestore(path: string) {
  expect((await call('DELETE', path, 'anna')).status).toBe(200);
  await restoreNewest();
}

async function restoreNewest() {
  const { rows } = await h.query('SELECT id FROM trash_items ORDER BY deleted_at DESC LIMIT 1');
  const restored = await call('POST', `trash/${rows[0].id}/restore`, 'anna');
  expect(restored).toMatchObject({ status: 200 });
}

beforeAll(async () => {
  await h.ready;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { userId?: string }).userId = req.header('x-user-id');
    next();
  });
  app.use('/api/bands/:bandId/setlists', bandSetlistsRouter);
  app.use('/api/bands/:bandId/trash', bandTrashRouter);
  app.use('/api/bands/:bandId/songs/:songId/revisions', bandSongRevisionsRouter);
  app.use('/api/bands/:bandId/songs', bandSongsRouter);
  app.use('/api/bands/:bandId/tours', bandToursRouter);
  app.use('/api/bands/:bandId/gigs', bandGigsRouter);
  app.use('/api/bands/:bandId/riders', bandRidersRouter);
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => { server.close(); });

describe('saving only what changed', () => {
  it('leaves a bandmate’s newer changes to other fields alone', async () => {
    await call('POST', 'setlists', 'anna', { id: 'p1', name: 'Friday', songIds: ['a'], songNotes: { a: 'loud' } });
    await call('PATCH', 'setlists/p1', 'bob', { songIds: ['a', 'b'] });
    const renamed = await call('PATCH', 'setlists/p1', 'anna', { name: 'Saturday' });

    expect(renamed.json.setlist).toMatchObject({ name: 'Saturday', songIds: ['a', 'b'], songNotes: { a: 'loud' } });
  });

  it('clears a field sent as null', async () => {
    await call('POST', 'setlists', 'anna', { id: 'p2', name: 'Friday', songIds: ['a'], songNotes: { a: 'loud' } });
    const cleared = await call('PATCH', 'setlists/p2', 'anna', { songNotes: null });
    expect(cleared.json.setlist.songNotes).toBeUndefined();
    expect(cleared.json.setlist.songIds).toEqual(['a']);
  });

  it('is for editors of the band only', async () => {
    await call('POST', 'setlists', 'anna', { id: 'p3', name: 'Friday', songIds: [] });
    expect((await call('PATCH', 'setlists/p3', 'viewer', { name: 'x' })).status).toBe(403);
    expect((await call('PATCH', 'setlists/p3', 'other', { name: 'x' })).status).toBe(403);
    expect((await call('PATCH', 'setlists/nope', 'anna', { name: 'x' })).status).toBe(404);
  });

  it('is not offered for gigs, whose saves are checked as a whole', async () => {
    await call('POST', 'gigs', 'anna', { id: 'pg', title: 'Gig', startsAt: '2027-01-01T20:00:00.000Z' });
    expect((await call('PATCH', 'gigs/pg', 'anna', { title: '' })).status).toBe(404);
  });

  it('records the change in the song’s history', async () => {
    await call('POST', 'songs', 'anna', { id: 'ps', title: 'Song', chordpro: '[C]la', key: 'C' });
    const saved = await call('PATCH', 'songs/ps', 'bob', { key: 'D' });
    expect(saved.json.song).toMatchObject({ title: 'Song', chordpro: '[C]la', key: 'D' });
    await vi.waitFor(async () => {
      const { json } = await call('GET', 'songs/ps/revisions', 'anna');
      expect(json.revisions.map((r: { changed: string[] }) => r.changed)).toEqual([['Key'], ['Created']]);
    });
  });
});

describe('restoring from the trash', () => {
  it('puts a restored setlist last even after others were deleted', async () => {
    await call('POST', 'setlists', 'anna', { id: 'o1', name: 'One', songIds: [], sortOrder: 50 });
    await call('POST', 'setlists', 'anna', { id: 'o2', name: 'Two', songIds: [], sortOrder: 60 });
    await deleteAndRestore('setlists/o1');
    const { json } = await call('GET', 'setlists', 'anna');
    const order = Object.fromEntries(json.setlists.map((s: { id: string; sortOrder: number }) => [s.id, s.sortOrder]));
    expect(order.o1).toBeGreaterThan(order.o2);
  });

  it('keeps a song’s autoscroll time, length and date', async () => {
    await call('POST', 'songs', 'anna', { id: 'scroll', title: 'Song', chordpro: '', durationSeconds: 200, date: '1999' });
    await h.query(`UPDATE songs SET scroll_seconds = 187 WHERE id = 'scroll'`);
    await deleteAndRestore('songs/scroll');
    const { rows } = await h.query(`SELECT scroll_seconds, duration_seconds, date FROM songs WHERE id = 'scroll'`);
    expect(rows[0]).toEqual({ scroll_seconds: 187, duration_seconds: 200, date: '1999' });
  });

  it('keeps the tour, setlist and rider of a gig when the band still has them', async () => {
    await call('POST', 'tours', 'anna', { id: 't1', name: 'Tour' });
    await call('POST', 'setlists', 'anna', { id: 'gs', name: 'Gig set', songIds: [] });
    const riderId = (await call('POST', 'riders', 'anna', { name: 'Rider' })).json.rider.id as string;
    await call('POST', 'gigs', 'anna', {
      id: 'g1', title: 'Gig', startsAt: '2027-01-01T20:00:00.000Z', tourId: 't1', setlistId: 'gs', riderId,
    });
    expect((await call('DELETE', 'gigs/g1', 'anna')).status).toBe(200);
    await call('DELETE', 'tours/t1', 'anna');
    const { rows } = await h.query(`SELECT id FROM trash_items WHERE item_type = 'gig'`);
    expect((await call('POST', `trash/${rows[0].id}/restore`, 'anna')).status).toBe(200);

    const { json } = await call('GET', 'gigs', 'anna');
    const gig = json.gigs.find((g: { id: string }) => g.id === 'g1');
    expect(gig).toMatchObject({ setlistId: 'gs', riderId });
    expect(gig.tourId).toBeUndefined();
  });

  it('brings back a file and a picture whose uploader has deleted their account', async () => {
    await call('POST', 'songs', 'anna', { id: 'att', title: 'Song', chordpro: '' });
    await h.query(`INSERT INTO trash_items (id, band_id, item_type, payload, deleted_at, purge_at) VALUES
      ('ta', 'b1', 'attachment', '${JSON.stringify({ songId: 'att', storageKey: 'k', attachment: { id: 'a1', name: 'x.pdf', uploader: { userId: 'gone', displayName: 'Gone' } } })}', now(), now() + interval '1 day'),
      ('ti', 'b1', 'pressKitImage', '${JSON.stringify({ id: 'i1', title: 'Pic', storageKey: 'k1', thumbStorageKey: 'k2', createdBy: 'gone' })}', now(), now() + interval '1 day')`);
    expect((await call('POST', 'trash/ta/restore', 'anna')).status).toBe(200);
    expect((await call('POST', 'trash/ti/restore', 'anna')).status).toBe(200);
    const { rows } = await h.query(`SELECT uploader_display_name FROM attachments WHERE id = 'a1'`);
    expect(rows[0].uploader_display_name).toBe('Gone');
  });
});

describe('song history', () => {
  type Revision = { id: string; changed: string[]; snapshot: { chordpro: string } };
  const history = async (songId: string): Promise<Revision[]> =>
    (await call('GET', `songs/${songId}/revisions`, 'anna')).json.revisions;

  it('keeps the version you restored away from', async () => {
    await call('POST', 'songs', 'anna', { id: 'h1', title: 'Song', chordpro: 'first' });
    await vi.waitFor(async () => expect(await history('h1')).toHaveLength(1));
    await h.query(`UPDATE song_revisions SET created_at = now() - interval '1 hour' WHERE song_id = 'h1'`);
    await call('PATCH', 'songs/h1', 'anna', { chordpro: 'second' });
    await vi.waitFor(async () => expect(await history('h1')).toHaveLength(2));

    const first = (await history('h1'))[1];
    expect((await call('POST', `songs/h1/revisions/${first.id}/restore`, 'anna')).status).toBe(200);

    expect((await history('h1')).map((r) => r.snapshot.chordpro)).toEqual(['first', 'second', 'first']);
  });

  it('keeps the original of a song that has no history yet', async () => {
    await h.query(`INSERT INTO songs (id, band_id, title, language, chordpro, updated_at) VALUES ('h2', 'b1', 'Old', 'en', 'original', now() - interval '1 year')`);
    await call('PATCH', 'songs/h2', 'anna', { chordpro: 'edited' });
    await vi.waitFor(async () => {
      expect((await history('h2')).map((r) => r.snapshot.chordpro)).toEqual(['edited', 'original']);
    });
  });
});
