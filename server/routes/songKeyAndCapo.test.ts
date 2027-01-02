// @vitest-environment node
/**
 * The key is the band's (editors only, one column); a capo is each member's own, viewers
 * included. Same PGlite-over-real-migrations setup as permissions.test.ts.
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
  h.query = (sql) => client.query(sql) as Promise<{ rows: Record<string, unknown>[] }>;
  h.ready = (async () => {
    const dir = join(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      for (const stmt of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
        if (stmt.trim()) await client.exec(stmt);
      }
    }
    await client.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
        ('editor', 'e@x', 'e@x', 'editor', 'x'),
        ('viewer', 'v@x', 'v@x', 'viewer', 'x'),
        ('other',  'o@x', 'o@x', 'other',  'x');
      INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'One', 'editor'), ('b2', 'Other', 'other');
      INSERT INTO band_members (band_id, user_id, role) VALUES
        ('b1', 'editor', 'editor'), ('b1', 'viewer', 'viewer'), ('b2', 'other', 'editor');
      INSERT INTO songs (id, band_id, title, language, chordpro) VALUES
        ('song1', 'b1', 'Song', 'en', '[C]La');
    `);
  })();
  return { db };
});

const { bandSongTransposeRouter } = await import('./songTranspose.js');
const { bandSongCapoRouter, bandSongPrefsRouter } = await import('./songMemberPrefs.js');

let base: string;
let server: ReturnType<express.Express['listen']>;

async function call(method: string, path: string, user?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-user-id': user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { json = JSON.parse(text); } catch { /* plain text */ }
  return { status: res.status, json };
}

beforeAll(async () => {
  await h.ready;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const u = req.header('x-user-id');
    if (u) (req as unknown as { userId?: string }).userId = u;
    next();
  });
  app.use('/api/bands/:bandId/songs/:songId/band-transpose', bandSongTransposeRouter);
  app.use('/api/bands/:bandId/songs/:songId/capo', bandSongCapoRouter);
  app.use('/api/bands/:bandId/song-prefs', bandSongPrefsRouter);
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const KEY = '/api/bands/b1/songs/song1/band-transpose';
const CAPO = '/api/bands/b1/songs/song1/capo';

describe('band key', () => {
  it('is saved by editors only, clamped, without touching the chart', async () => {
    expect((await call('PUT', KEY, undefined, { transpose: 2 })).status).toBe(401);
    expect((await call('PUT', KEY, 'viewer', { transpose: 2 })).status).toBe(403);
    expect((await call('PUT', KEY, 'other', { transpose: 2 })).status).toBe(403);
    expect((await call('PUT', '/api/bands/b2/songs/song1/band-transpose', 'other', { transpose: 2 })).status).toBe(404);
    expect((await call('PUT', KEY, 'editor', { transpose: null })).status).toBe(400);
    expect((await call('PUT', KEY, 'editor', { transpose: 40 })).json.transpose).toBe(11);
    expect((await call('PUT', KEY, 'editor', { transpose: -2 })).json.transpose).toBe(-2);
    const { rows } = await h.query(`SELECT preferred_transpose, chordpro FROM songs WHERE id = 'song1'`);
    expect(rows[0]).toEqual({ preferred_transpose: -2, chordpro: '[C]La' });
  });
});

describe('member capo', () => {
  it('belongs to the member who set it, viewers included', async () => {
    const unticked = { movesSong: false, movedFrom: 0 };
    expect((await call('GET', CAPO, 'viewer')).json).toEqual({ capo: 0, ...unticked });
    expect((await call('PUT', CAPO, 'viewer', { capo: 3 })).json).toEqual({ capo: 3, ...unticked });
    expect((await call('GET', CAPO, 'viewer')).json).toEqual({ capo: 3, ...unticked });
    expect((await call('GET', CAPO, 'editor')).json).toEqual({ capo: 0, ...unticked });
    expect((await call('GET', '/api/bands/b1/song-prefs', 'viewer')).json).toEqual({ capos: { song1: 3 }, moving: [] });
    expect((await call('GET', '/api/bands/b1/song-prefs', 'editor')).json).toEqual({ capos: {}, moving: [] });
  });

  it('remembers whether it moves the song, also when an older app saves only the fret', async () => {
    const moving = { capo: 2, movesSong: true, movedFrom: -1 };
    expect((await call('PUT', CAPO, 'editor', moving)).json).toEqual(moving);
    expect((await call('GET', '/api/bands/b1/song-prefs', 'editor')).json).toEqual({ capos: { song1: 2 }, moving: ['song1'] });
    expect((await call('PUT', CAPO, 'editor', { capo: 1 })).json).toEqual({ ...moving, capo: 1 });
    expect((await call('PUT', CAPO, 'editor', { capo: 0, movesSong: false, movedFrom: 0 })).json)
      .toEqual({ capo: 0, movesSong: false, movedFrom: 0 });
  });

  it('refuses outsiders and bad values', async () => {
    expect((await call('PUT', CAPO, 'other', { capo: 3 })).status).toBe(403);
    expect((await call('PUT', CAPO, 'viewer', { capo: 'x' })).status).toBe(400);
    expect((await call('PUT', CAPO, 'viewer', { capo: 99 })).json.capo).toBe(12);
  });

  it('is not a personal transpose left from before', async () => {
    await h.query(`INSERT INTO song_member_prefs (song_id, user_id, band_id, transpose) VALUES ('song1', 'editor', 'b1', 5)
      ON CONFLICT (song_id, user_id) DO UPDATE SET transpose = 5`);
    expect((await call('GET', '/api/bands/b1/song-prefs', 'editor')).json).toEqual({ capos: {}, moving: [] });
  });
});
