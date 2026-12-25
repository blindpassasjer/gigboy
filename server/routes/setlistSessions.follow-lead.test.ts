// @vitest-environment node
/**
 * End-to-end check of the "solo / follow lead" setlist session flow (server/routes/setlistSessions.ts):
 * a real Express app + real HTTP + real Server-Sent-Events stream, backed by an in-memory Postgres
 * (pg-mem). Auth is shimmed to an `x-user-id` header so the test stays hermetic; everything else —
 * the rooms map, claim/release, the SSE broadcast, the position clamp, membership checks and the
 * per-user stream cap added for DoS hardening — is exercised as written.
 */
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ db: null as unknown as import('drizzle-orm/node-postgres').NodePgDatabase<Record<string, unknown>>, ready: null as unknown as Promise<void>, client: null as unknown as import('@electric-sql/pglite').PGlite }));

vi.mock('../db/client.js', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const schema = await import('../db/schema.js');

  const client = new PGlite();
  const db = drizzle(client, { schema: schema as unknown as Record<string, unknown> });

  h.ready = (async () => {
    const pool = client;
    await pool.exec(`
      CREATE TABLE users (id text primary key, email text, email_lower text, username text,
        password_hash text, avatar text, full_name text, role text default 'member',
        storage_quota_bytes bigint, created_at timestamptz default now());
      CREATE TABLE bands (id text primary key, name text, description text, icon text, logo text,
        owner_id text, created_at timestamptz default now(), updated_at timestamptz default now());
      CREATE TABLE band_members (band_id text, user_id text, role text default 'editor',
        joined_at timestamptz default now(), primary key (band_id, user_id));
      CREATE TABLE setlists (id text primary key, band_id text, name text, icon text,
        song_ids jsonb default '[]', song_notes jsonb, sort_order integer,
        created_at timestamptz default now(), updated_at timestamptz default now());
      CREATE TABLE setlist_sessions (setlist_id text primary key, band_id text,
        song_index integer not null default 0, page_index integer not null default 0,
        line_id integer, last_line_id integer,
        transpose integer not null default 0, updated_at timestamptz default now());
    `);
    await pool.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
        ('leader',   'l@x', 'l@x', 'leader',   'x'),
        ('follower', 'f@x', 'f@x', 'follower', 'x'),
        ('outsider', 'o@x', 'o@x', 'outsider', 'x');
      INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'Band', 'leader');
      INSERT INTO band_members (band_id, user_id, role) VALUES
        ('b1', 'leader', 'editor'), ('b1', 'follower', 'editor');
      INSERT INTO setlists (id, band_id, name) VALUES
        ('s1','b1','Set 1'),('s2','b1','Set 2'),('s3','b1','Set 3'),
        ('s4','b1','Set 4'),('s5','b1','Set 5'),('s6','b1','Set 6'),
        ('s7','b1','Set 7'),('s8','b1','Set 8'),('s9','b1','Set 9'),('s10','b1','Set 10');
    `);
  })();

  h.db = db as never;
  h.client = client;
  return { db };
});

const { bandSetlistSessionRouter } = await import('./setlistSessions.js');

let baseUrl: string;
let server: ReturnType<express.Express['listen']>;

beforeAll(async () => {
  await h.ready;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const u = req.header('x-user-id');
    if (u) (req as unknown as { userId?: string }).userId = u;
    next();
  });
  app.use('/api/bands/:bandId/setlists/:setlistId/session', bandSetlistSessionRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api/bands/b1/setlists`;
});

afterAll(() => {
  server?.close();
});

const url = (setlistId: string, path: string) => `${baseUrl}/${setlistId}/session${path}`;

/** Opens an SSE stream and yields successive parsed `data:` JSON payloads. */
function openStream(setlistId: string, userId: string, path = '/stream') {
  const ctrl = new AbortController();
  const queue: unknown[] = [];
  let waiter: ((v: unknown) => void) | null = null;
  const push = (v: unknown) => {
    if (waiter) { waiter(v); waiter = null; }
    else queue.push(v);
  };

  const started = fetch(url(setlistId, path), { headers: { 'x-user-id': userId }, signal: ctrl.signal })
    .then(async (res) => {
      if (!res.ok || !res.body) return res;
      (async () => {
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let idx;
            while ((idx = buf.indexOf('\n\n')) !== -1) {
              const frame = buf.slice(0, idx);
              buf = buf.slice(idx + 2);
              const line = frame.split('\n').find((l) => l.startsWith('data: '));
              if (line) push(JSON.parse(line.slice(6)));
            }
          }
        } catch { /* aborted */ }
      })();
      return res;
    });

  return {
    response: () => started,
    next: (timeoutMs = 2000): Promise<unknown> => {
      if (queue.length) return Promise.resolve(queue.shift());
      return new Promise((resolve, reject) => {
        waiter = resolve;
        setTimeout(() => reject(new Error('timed out waiting for SSE event')), timeoutMs);
      });
    },
    close: () => ctrl.abort(),
  };
}

const post = (setlistId: string, path: string, userId: string, body?: unknown) =>
  fetch(url(setlistId, path), {
    method: 'POST',
    headers: { 'x-user-id': userId, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('solo / follow lead', () => {
  it('a follower stream receives the leader claiming and every position change', async () => {
    // Both the leader and the follower have the live stream open, as the real UI does.
    const leader = openStream('s1', 'leader');
    const follower = openStream('s1', 'follower');
    await Promise.all([leader.response(), follower.response()]);
    await leader.next();
    expect(await follower.next()).toMatchObject({ songIndex: 0, pageIndex: 0, lineId: null, transpose: 0, hostUserId: null });

    const claim = await post('s1', '/claim', 'leader');
    expect(claim.status).toBe(200);
    expect(await claim.json()).toMatchObject({ hostUserId: 'leader' });
    expect(await follower.next()).toMatchObject({ hostUserId: 'leader' });

    const move = await post('s1', '/', 'leader', { songIndex: 3, pageIndex: 2, lineId: 41, lastLineId: 63, transpose: 5 });
    expect(move.status).toBe(200);
    expect(await follower.next()).toMatchObject({ songIndex: 3, pageIndex: 2, lineId: 41, lastLineId: 63, transpose: 5, hostUserId: 'leader' });

    // Scrolling (no page): the line is cleared, not kept from the last page.
    await post('s1', '/', 'leader', { lineId: null, lastLineId: null });
    expect(await follower.next()).toMatchObject({ songIndex: 3, lineId: null, lastLineId: null });

    leader.close();
    follower.close();
  });

  it('non-leaders cannot drive the position', async () => {
    const leader = openStream('s2', 'leader');
    await leader.response();
    await post('s2', '/claim', 'leader');

    const res = await post('s2', '/', 'follower', { songIndex: 9 });
    expect(res.status).toBe(403);
    leader.close();
  });

  it('a second person cannot claim the lead while it is held', async () => {
    const leader = openStream('s3', 'leader');
    await leader.response();
    expect((await post('s3', '/claim', 'leader')).status).toBe(200);

    const res = await post('s3', '/claim', 'follower');
    expect(res.status).toBe(409);
    leader.close();
  });

  it('transpose is clamped to the +/-11 semitone range', async () => {
    const leader = openStream('s4', 'leader');
    const listener = openStream('s4', 'follower');
    await Promise.all([leader.response(), listener.response()]);
    await leader.next();
    await listener.next();
    await post('s4', '/claim', 'leader');
    await listener.next(); // claim broadcast

    await post('s4', '/', 'leader', { transpose: 999 });
    expect((await listener.next()) as { transpose: number }).toMatchObject({ transpose: 11 });
    leader.close();
    listener.close();
  });

  it('releasing the lead broadcasts hostUserId=null and frees the claim', async () => {
    const leader = openStream('s5', 'leader');
    const watcher = openStream('s5', 'follower');
    await Promise.all([leader.response(), watcher.response()]);
    await leader.next();
    await watcher.next();
    await post('s5', '/claim', 'leader');
    await watcher.next();

    expect((await post('s5', '/release', 'leader')).status).toBe(200);
    expect(await watcher.next()).toMatchObject({ hostUserId: null });

    const reclaim = await post('s5', '/claim', 'follower');
    expect(reclaim.status).toBe(200);
    expect(await reclaim.json()).toMatchObject({ hostUserId: 'follower' });
    leader.close();
    watcher.close();
  });

  it('followers get the leader\'s count-in and scroll, until the next song', async () => {
    const leader = openStream('s2', 'leader');
    const follower = openStream('s2', 'follower');
    await Promise.all([leader.response(), follower.response()]);
    await follower.next();
    await post('s2', '/claim', 'leader');
    await follower.next();
    await post('s2', '/', 'leader', { songIndex: 1 });
    await follower.next();

    const playback = {
      songIndex: 1, seconds: 0, at: Date.now() + 2700, running: true, duration: 180,
      downbeatAt: Date.now() + 2700, countInBeats: 4, bpm: 120, beatsPerBar: 4,
    };
    await post('s2', '/', 'leader', { playback });
    expect(await follower.next()).toMatchObject({ songIndex: 1, playback });

    // Someone joining halfway through gets it too.
    const late = openStream('s2', 'follower');
    await late.response();
    expect(await late.next()).toMatchObject({ playback });

    // Turning a page keeps it running; another song ends it.
    await post('s2', '/', 'leader', { pageIndex: 1 });
    expect(await follower.next()).toMatchObject({ pageIndex: 1, playback });
    await post('s2', '/', 'leader', { songIndex: 2 });
    expect(await follower.next()).toMatchObject({ songIndex: 2, playback: null });

    // Nonsense is dropped, and followers can't start one.
    await post('s2', '/', 'leader', { playback: { songIndex: 2, seconds: 'x', at: 5 } });
    expect(await follower.next()).toMatchObject({ playback: null });
    expect((await post('s2', '/', 'follower', { playback })).status).toBe(403);

    [leader, follower, late].forEach((s) => s.close());
  });

  it('outsiders (non band members) are refused', async () => {
    expect((await fetch(url('s6', '/'), { headers: { 'x-user-id': 'outsider' } })).status).toBe(403);
    expect((await post('s6', '/claim', 'outsider')).status).toBe(403);
  });

  it('caps concurrent streams per user per setlist at 5 (DoS hardening)', async () => {
    const streams = Array.from({ length: 5 }, () => openStream('s6', 'leader'));
    const responses = await Promise.all(streams.map((s) => s.response()));
    expect(responses.every((r) => r.ok)).toBe(true);

    const sixth = openStream('s6', 'leader');
    expect((await sixth.response()).status).toBe(429);

    streams.forEach((s) => s.close());
    sixth.close();
  });

  it('tells followers when the leader drops out, and lets someone else take over', async () => {
    const leader = openStream('s7', 'leader');
    const follower = openStream('s7', 'follower');
    await Promise.all([leader.response(), follower.response()]);
    await follower.next();
    await post('s7', '/claim', 'leader');
    await follower.next();
    const playback = {
      songIndex: 0, seconds: 0, at: Date.now(), running: true, duration: 180,
      downbeatAt: null, countInBeats: 0, bpm: null, beatsPerBar: 4,
    };
    await post('s7', '/', 'leader', { playback });
    await follower.next();

    leader.close();
    // A blip on the leader's connection doesn't stop the band's scrolling.
    expect(await follower.next()).toMatchObject({ hostUserId: null, host: null, playback });

    // A new leader starts afresh, in the place where the band was.
    expect((await post('s7', '/claim', 'follower')).status).toBe(200);
    expect(await follower.next()).toMatchObject({ hostUserId: 'follower', playback: null });
    follower.close();
  });

  it('keeps the lead while the leader still has another window open', async () => {
    const first = openStream('s8', 'leader');
    const second = openStream('s8', 'leader');
    const follower = openStream('s8', 'follower');
    await Promise.all([first.response(), second.response(), follower.response()]);
    await follower.next();
    await post('s8', '/claim', 'leader');
    await follower.next();

    first.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await post('s8', '/', 'leader', { songIndex: 1 });
    expect(await follower.next()).toMatchObject({ hostUserId: 'leader', songIndex: 1 });
    second.close();
    follower.close();
  });

  it('forgets a connection that closed before its first message was ready', async () => {
    // A phone on a poor connection gives up and retries; it must not use up its streams that way.
    let release = () => {};
    const busy = h.client.runExclusive(() => new Promise<void>((resolve) => { release = resolve; }));
    const givenUp = Array.from({ length: 5 }, () => openStream('s9', 'follower'));
    givenUp.forEach((stream) => { stream.response().catch(() => {}); });
    await new Promise((resolve) => setTimeout(resolve, 100)); // the server has them, waiting for the database
    givenUp.forEach((stream) => stream.close());
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    await busy;
    await new Promise((resolve) => setTimeout(resolve, 100));

    const stream = openStream('s9', 'follower');
    expect((await stream.response()).status).toBe(200);
    stream.close();
  });

  it('keeps playback within sensible limits', async () => {
    const leader = openStream('s10', 'leader');
    await leader.response();
    await post('s10', '/claim', 'leader');
    const now = Date.now();
    const sent = async (patch: object) => {
      const playback = {
        songIndex: 0, seconds: 0, at: now, running: true, duration: 180,
        downbeatAt: now, countInBeats: 4, bpm: 120, beatsPerBar: 4, ...patch,
      };
      return ((await (await post('s10', '/', 'leader', { playback })).json()) as { playback: unknown }).playback;
    };
    expect(await sent({ extra: 'dropped' })).not.toHaveProperty('extra');
    // Off the scale: the place can't be trusted, so there's no playback.
    expect(await sent({ at: now - 3 * 86_400_000 })).toBeNull();
    expect(await sent({ seconds: -1 })).toBeNull();
    // Details that make no sense fall back on their own.
    expect(await sent({ duration: 0, bpm: 5000, beatsPerBar: 99, countInBeats: 1000, running: 'yes' }))
      .toMatchObject({ duration: null, bpm: null, beatsPerBar: 4, countInBeats: 0, running: false });
    leader.close();
  });

  it("refuses a setlist that isn't this band's", async () => {
    expect((await fetch(url('nope', '/'), { headers: { 'x-user-id': 'leader' } })).status).toBe(404);
    expect((await post('nope', '/claim', 'leader')).status).toBe(404);
  });
});

describe('robustness', () => {
  it('answers 500 when the database refuses a request, instead of leaving it to crash the server', async () => {
    // Postgres can't hold a NUL character, so looking this setlist up throws. Unhandled, that ends the process.
    const signal = AbortSignal.timeout(2000);
    for (const path of ['/', '/stream']) {
      expect((await fetch(url('%00', path), { headers: { 'x-user-id': 'leader' }, signal })).status).toBe(500);
    }
    for (const path of ['/claim', '/release', '/']) {
      expect((await fetch(url('%00', path), { method: 'POST', headers: { 'x-user-id': 'leader' }, signal })).status).toBe(500);
    }
  });

  it('forgets a stream that is closed while it is still opening', async () => {
    // Slow down the last lookup before a stream is up: the saved position, the only one without a column list.
    const real = h.db.select.bind(h.db) as (...args: unknown[]) => unknown;
    const slowRows = async () => { await new Promise((resolve) => setTimeout(resolve, 60)); return []; };
    const select = vi.spyOn(h.db, 'select').mockImplementation(((...args: unknown[]) => (
      args.length ? real(...args) : { from: () => ({ where: () => ({ limit: slowRows }) }) }
    )) as never);
    try {
      // One more than a member may have open at a time.
      for (let i = 0; i < 6; i++) {
        const stream = openStream('s1', 'follower');
        expect((await stream.response()).status).toBe(200);
        stream.close();
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    } finally {
      select.mockRestore();
    }
  });

  it('lets someone else lead when the leader has no screen open', async () => {
    expect((await post('s4', '/claim', 'leader')).status).toBe(200);
    expect((await post('s4', '/claim', 'follower')).status).toBe(200);
  });

  it('ends the stream of someone who is no longer in the band, and frees their lead', async () => {
    const interval = vi.spyOn(globalThis, 'setInterval');
    const leader = openStream('s3', 'leader');
    const follower = openStream('s3', 'follower');
    try {
      await Promise.all([leader.response(), follower.response()]);
      await Promise.all([leader.next(), follower.next()]);
      const ticks = interval.mock.calls.filter(([, ms]) => ms === 25_000).map(([tick]) => tick as () => void);
      expect(ticks).toHaveLength(2);
      await post('s3', '/claim', 'leader');
      await follower.next();

      // Still a member: the periodic check changes nothing.
      ticks.forEach((tick) => tick());
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect((await post('s3', '/claim', 'follower')).status).toBe(409);

      await h.db.execute("DELETE FROM band_members WHERE user_id = 'leader'");
      ticks.forEach((tick) => tick());
      expect(await follower.next()).toMatchObject({ hostUserId: null, host: null });
      expect((await post('s3', '/claim', 'follower')).status).toBe(200);
    } finally {
      interval.mockRestore();
      await h.db.execute("INSERT INTO band_members (band_id, user_id) VALUES ('b1', 'leader') ON CONFLICT DO NOTHING");
      leader.close();
      follower.close();
    }
  });
});
