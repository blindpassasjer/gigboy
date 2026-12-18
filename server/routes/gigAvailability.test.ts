// @vitest-environment node
/**
 * Gig availability over HTTP, on an in-memory Postgres (PGlite) built from the real migrations.
 * Auth is shimmed to an `x-user-id` header, as in gigs.calendar.test.ts.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR ??= '/tmp/gigboy-test-attachments';
  return { ready: null as unknown as Promise<void>, exec: null as unknown as (sql: string) => Promise<unknown> };
});

vi.mock('../db/client.js', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const schema = await import('../db/schema.js');
  const client = new PGlite();
  const db = drizzle(client, { schema: schema as unknown as Record<string, unknown> });
  h.exec = (sql) => client.exec(sql);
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
      INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'One', 'editor'), ('b2', 'Two', 'other');
      INSERT INTO band_members (band_id, user_id, role) VALUES
        ('b1', 'editor', 'editor'), ('b1', 'viewer', 'viewer'), ('b2', 'other', 'editor');
      INSERT INTO gigs (id, band_id, kind, title, starts_at) VALUES
        ('g1', 'b1', 'gig', 'Pub', '2026-11-01T19:00:00Z'),
        ('r1', 'b1', 'rehearsal', 'Rehearsal', '2026-10-28T18:00:00Z'),
        ('x1', 'b2', 'gig', 'Elsewhere', '2026-11-02T19:00:00Z');
    `);
  })();
  return { db };
});

const { bandGigAvailabilityRouter } = await import('./bandGigAvailability.js');
const { bandGigsRouter } = await import('./bandGigs.js');

let base: string;
let server: ReturnType<express.Express['listen']>;

async function call(method: string, path: string, user?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-user-id': user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const list = async (user: string) =>
  ((await call('GET', '/api/bands/b1/gig-availability', user)).json.availability as { gigId: string; userId: string; status: string }[])
    .map(({ gigId, userId, status }) => `${gigId}:${userId}:${status}`)
    .sort();

beforeAll(async () => {
  await h.ready;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const u = req.header('x-user-id');
    if (u) (req as unknown as { userId?: string }).userId = u;
    next();
  });
  app.use('/api/bands/:bandId/gigs', bandGigsRouter);
  app.use('/api/bands/:bandId/gig-availability', bandGigAvailabilityRouter);
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => { server.close(); });

describe('gig availability', () => {
  it('lets every member, viewers too, answer for gigs and rehearsals and see each other', async () => {
    expect((await call('PUT', '/api/bands/b1/gig-availability/g1', 'editor', { status: 'yes' })).status).toBe(200);
    const viewer = await call('PUT', '/api/bands/b1/gig-availability/r1', 'viewer', { status: 'maybe' });
    expect(viewer.status).toBe(200);
    expect(viewer.json.availability).toMatchObject({ gigId: 'r1', userId: 'viewer', status: 'maybe' });
    expect(await list('viewer')).toEqual(['g1:editor:yes', 'r1:viewer:maybe']);
  });

  it('changes and clears only the caller’s own answer', async () => {
    await call('PUT', '/api/bands/b1/gig-availability/g1', 'editor', { status: 'no' });
    await call('DELETE', '/api/bands/b1/gig-availability/r1', 'editor');
    expect(await list('editor')).toEqual(['g1:editor:no', 'r1:viewer:maybe']);
    await call('DELETE', '/api/bands/b1/gig-availability/r1', 'viewer');
    expect(await list('editor')).toEqual(['g1:editor:no']);
  });

  it('rejects bad answers, other bands’ gigs and non-members', async () => {
    expect((await call('PUT', '/api/bands/b1/gig-availability/g1', 'editor', { status: 'sure' })).status).toBe(400);
    expect((await call('PUT', '/api/bands/b1/gig-availability/x1', 'editor', { status: 'yes' })).status).toBe(404);
    expect((await call('PUT', '/api/bands/b1/gig-availability/g1', 'other', { status: 'yes' })).status).toBe(403);
    expect((await call('GET', '/api/bands/b1/gig-availability', 'other')).status).toBe(403);
  });

  it('hides answers of members who left, and drops answers with a deleted gig', async () => {
    await call('PUT', '/api/bands/b1/gig-availability/g1', 'viewer', { status: 'yes' });
    await h.exec(`DELETE FROM band_members WHERE band_id = 'b1' AND user_id = 'viewer'`);
    expect(await list('editor')).toEqual(['g1:editor:no']);
    await h.exec(`INSERT INTO band_members (band_id, user_id, role) VALUES ('b1', 'viewer', 'viewer')`);
    expect(await list('editor')).toEqual(['g1:editor:no', 'g1:viewer:yes']);
    expect((await call('DELETE', '/api/bands/b1/gigs/g1', 'editor')).status).toBe(200);
    expect(await list('editor')).toEqual([]);
  });
});
