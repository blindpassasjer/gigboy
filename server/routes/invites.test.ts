// @vitest-environment node
/**
 * Invites + admin: user-invite lifecycle (single use, revoke, expiry, pinned email), admin-only routes, band invites: real Express app over HTTP, backed by an
 * in-memory Postgres (PGlite) built from the real drizzle migrations, so the migration SQL itself
 * is exercised too. Auth is shimmed to an `x-user-id` header; the feed route is unauthenticated,
 * as in production.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  // trash.ts (pulled in by the CRUD builder) imports the storage adapter, which insists on this being set.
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
      INSERT INTO users (id, email, email_lower, username, password_hash, role) VALUES ('admin', 'a@x', 'a@x', 'admin', 'x', 'admin'), ('admin2', 'a2@x', 'a2@x', 'admin2', 'x', 'admin');
      INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'Band; One', 'editor'), ('b2', 'Other', 'other');
      INSERT INTO band_members (band_id, user_id, role) VALUES
        ('b1', 'editor', 'editor'), ('b1', 'viewer', 'viewer'), ('b2', 'other', 'editor');
      INSERT INTO setlists (id, band_id, name) VALUES ('s1', 'b1', 'Set One'), ('s2', 'b2', 'Foreign Set');
    `);
  })();
  return { db };
});

const { adminInvitesRouter, publicInvitesRouter } = await import('./invites.js');
const { adminUsersRouter } = await import('./adminUsers.js');
const { bandsRouter } = await import('./bands.js');
const { publicBandInvitesRouter } = await import('./bandInvites.js');
const { adminBandsRouter } = await import('./adminBands.js');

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
  return { status: res.status, json, headers: res.headers };
}

beforeAll(async () => {
  await h.ready;
  const app = express();
  app.use(cookieParser('test-secret'));
  app.use(express.json());
  app.use((req, _res, next) => {
    const u = req.header('x-user-id');
    if (u) (req as unknown as { userId?: string }).userId = u;
    next();
  });
  app.use('/api/admin/invites', adminInvitesRouter);
  app.use('/api/admin/users', adminUsersRouter);
  app.use('/api/invites', publicInvitesRouter);
  app.use('/api/bands', bandsRouter);
  app.use('/api/band-invites', publicBandInvitesRouter);
  app.use('/api/admin/bands', adminBandsRouter);
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => { server.close(); });

const newInvite = async (body: Record<string, unknown> = {}) =>
  (await call('POST', '/api/admin/invites', 'admin', body)).json.inviteId as string;

describe('admin-only routes', () => {
  it('rejects anonymous callers and non-admins', async () => {
    for (const [m, p] of [
      ['POST', '/api/admin/invites'], ['GET', '/api/admin/invites'], ['DELETE', '/api/admin/invites/x'],
      ['GET', '/api/admin/users'], ['PATCH', '/api/admin/users/viewer/role'], ['DELETE', '/api/admin/users/viewer'],
      ['PATCH', '/api/admin/users/viewer/quota'],
    ]) {
      expect((await call(m, p)).status, `${m} ${p} anon`).toBe(401);
      expect((await call(m, p, 'editor', m === 'GET' ? undefined : { role: 'admin' })).status, `${m} ${p} member`).toBe(403);
    }
  });

  it('protects against self-demotion, last-admin loss and self-deletion', async () => {
    expect((await call('PATCH', '/api/admin/users/admin/role', 'admin', { role: 'member' })).status).toBe(400);
    expect((await call('PATCH', '/api/admin/users/viewer/role', 'admin', { role: 'wizard' })).status).toBe(400);
    expect((await call('DELETE', '/api/admin/users/admin', 'admin')).status).toBe(400);
    expect((await call('DELETE', '/api/admin/users/ghost', 'admin')).status).toBe(404);
  });

  it('validates storage quota values', async () => {
    expect((await call('PATCH', '/api/admin/users/viewer/quota', 'admin', { storageQuotaBytes: -5 })).status).toBe(400);
    expect((await call('PATCH', '/api/admin/users/viewer/quota', 'admin', { storageQuotaBytes: 1.5 })).status).toBe(400);
    expect((await call('PATCH', '/api/admin/users/viewer/quota', 'admin', { storageQuotaBytes: 1024 })).status).toBe(200);
    expect((await call('PATCH', '/api/admin/users/viewer/quota', 'admin', { storageQuotaBytes: null })).status).toBe(200);
  });
});

describe('user invites', () => {
  it('reports unknown, revoked and valid invites', async () => {
    expect((await call('GET', '/api/invites/nope')).status).toBe(404);
    const id = await newInvite({ email: 'new@x.com' });
    const ok = await call('GET', `/api/invites/${id}`);
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ valid: true, email: 'new@x.com' });
    expect((await call('DELETE', `/api/admin/invites/${id}`, 'admin')).status).toBe(200);
    expect((await call('GET', `/api/invites/${id}`)).status).toBe(410);
    expect((await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'zed', password: 'password1' })).status).toBe(410);
  });

  it('rejects expired invites', async () => {
    const id = await newInvite();
    await h.exec(`UPDATE user_invites SET expires_at = now() - interval '1 day' WHERE id = '${id}'`);
    expect((await call('GET', `/api/invites/${id}`)).status).toBe(410);
    expect((await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'zed', password: 'password1', email: 'z@x.com' })).status).toBe(410);
  });

  it('validates the accept body without consuming the invite', async () => {
    const id = await newInvite();
    const accept = (b: Record<string, unknown>) => call('POST', `/api/invites/${id}/accept`, undefined, b);
    expect((await accept({ username: 'zed', password: 'short', email: 'z@x.com' })).json.error).toMatch(/8 characters/);
    expect((await accept({ username: 'z', password: 'password1', email: 'z@x.com' })).json.error).toMatch(/Username/);
    expect((await accept({ username: 'zed', password: 'password1', email: 'nope' })).json.error).toMatch(/email/i);
    expect((await call('GET', `/api/invites/${id}`)).status).toBe(200);
  });

  it('is single use, pins the invite email, and applies the invited role', async () => {
    const id = await newInvite({ email: 'Pinned@X.com', role: 'admin' });
    const first = await call('POST', `/api/invites/${id}/accept`, undefined, {
      username: 'pinned', password: 'password1', email: 'attacker@x.com',
    });
    expect(first.status).toBe(200);
    expect(first.json.error).toBeNull();
    expect(first.json.user).toMatchObject({ email: 'Pinned@X.com', role: 'admin' });
    expect(String(first.headers.get('set-cookie'))).toMatch(/^session=/);
    expect(JSON.stringify(first.json)).not.toMatch(/password/i);
    const second = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'again', password: 'password1' });
    expect(second.status).toBe(410);
  });

  it('releases the invite when the email or username is already taken', async () => {
    const id = await newInvite();
    const taken = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'editor', password: 'password1', email: 'fresh@x.com' });
    expect(taken.json.error).toMatch(/already exists/);
    expect((await call('GET', `/api/invites/${id}`)).status).toBe(200);
    const dupEmail = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'fresh', password: 'password1', email: 'E@X' });
    expect(dupEmail.json.error).toMatch(/already exists/);
    const ok = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'fresh', password: 'password1', email: 'fresh@x.com' });
    expect(ok.json.error).toBeNull();
    expect(ok.json.user.role).toBe('member');
  });
});

describe('band invites', () => {
  it('lets editors mint links and any signed-in user accept; viewers cannot mint', async () => {
    expect((await call('POST', '/api/bands/b1/invite-link', 'viewer')).status).toBe(403);
    const link = await call('POST', '/api/bands/b1/invite-link', 'editor');
    const id = link.json.inviteId as string;
    expect((await call('POST', `/api/bands/invites/${id}/accept`)).status).toBe(401);
    expect((await call('POST', `/api/bands/invites/${id}/accept`, 'other')).status).toBe(200);
    // idempotent
    expect((await call('POST', `/api/bands/invites/${id}/accept`, 'other')).status).toBe(200);
    expect((await call('POST', '/api/bands/invites/missing/accept', 'other')).status).toBe(404);
  });

  it('rejects expired and revoked band invites', async () => {
    const id = (await call('POST', '/api/bands/b1/invite-link', 'editor')).json.inviteId as string;
    await h.exec(`UPDATE band_invites SET expires_at = now() - interval '1 day' WHERE id = '${id}'`);
    expect((await call('POST', `/api/bands/invites/${id}/accept`, 'admin')).status).toBe(410);
    const id2 = (await call('POST', '/api/bands/b1/invite-link', 'editor')).json.inviteId as string;
    await h.exec(`UPDATE band_invites SET status = 'revoked' WHERE id = '${id2}'`);
    expect((await call('POST', `/api/bands/invites/${id2}/accept`, 'admin')).status).toBe(409);
  });

  it('takes a custom expiry in whole days and rejects out-of-range values', async () => {
    const before = Date.now();
    const link = await call('POST', '/api/bands/b1/invite-link', 'editor', { expiresInDays: 30 });
    expect(link.status).toBe(200);
    const ms = new Date(link.json.expiresAt as string).getTime() - before;
    expect(Math.round(ms / 86_400_000)).toBe(30);
    expect(link.json.allowSignup).toBe(false);
    for (const expiresInDays of [0, 366, 1.5, '7']) {
      expect((await call('POST', '/api/bands/b1/invite-link', 'editor', { expiresInDays })).status, String(expiresInDays)).toBe(400);
    }
  });

  it('records who invited an existing user to the band', async () => {
    const id = (await call('POST', '/api/bands/b2/invite-link', 'other')).json.inviteId as string;
    expect((await call('POST', `/api/bands/invites/${id}/accept`, 'viewer')).status).toBe(200);
    const band = (await call('GET', '/api/bands', 'viewer')).json.bands.find((b: { id: string }) => b.id === 'b2');
    expect(band.memberInvitedBy).toMatchObject({ viewer: 'other' });
  });

  it('lets admins set who may create sign-up links, and enforces it', async () => {
    const setPolicy = (memberSignup: unknown, user = 'admin') =>
      call('PATCH', '/api/admin/bands/b1/member-signup', user, { memberSignup });
    expect((await setPolicy('owner', 'editor')).status).toBe(403);
    expect((await setPolicy('everyone')).status).toBe(400);
    expect((await call('PATCH', '/api/admin/bands/missing/member-signup', 'admin', { memberSignup: 'owner' })).status).toBe(404);
    // Editors can't slip it in through the ordinary band update either.
    await call('PUT', '/api/bands/b1', 'editor', { memberSignup: 'editors' });

    await h.exec(`INSERT INTO band_members (band_id, user_id, role) VALUES ('b1', 'admin2', 'editor')`);
    const signupLink = (user: string) => call('POST', '/api/bands/b1/invite-link', user, { allowSignup: true });

    // Default: nobody.
    expect((await signupLink('editor')).status).toBe(403);
    expect((await call('POST', '/api/bands/b1/invite-link', 'admin2')).status).toBe(200);

    expect((await setPolicy('owner')).status).toBe(200);
    expect((await signupLink('editor')).status).toBe(200);
    expect((await signupLink('admin2')).status).toBe(403);

    expect((await setPolicy('editors')).status).toBe(200);
    expect((await signupLink('admin2')).status).toBe(200);
    expect((await signupLink('viewer')).status).toBe(403);

    const listed = (await call('GET', '/api/admin/bands', 'admin')).json.bands.find((b: { id: string }) => b.id === 'b1');
    expect(listed).toMatchObject({ name: 'Band; One', memberSignup: 'editors', ownerName: 'editor' });
    expect((await call('GET', '/api/admin/bands', 'editor')).status).toBe(403);
  });

  it('stops sign-up through links already shared when the policy is tightened', async () => {
    await call('PATCH', '/api/admin/bands/b1/member-signup', 'admin', { memberSignup: 'editors' });
    const byEditor = (await call('POST', '/api/bands/b1/invite-link', 'admin2', { allowSignup: true })).json.inviteId as string;
    const byOwner = (await call('POST', '/api/bands/b1/invite-link', 'editor', { allowSignup: true })).json.inviteId as string;
    await call('PATCH', '/api/admin/bands/b1/member-signup', 'admin', { memberSignup: 'owner' });

    expect((await call('GET', `/api/band-invites/${byEditor}`)).json.allowSignup).toBe(false);
    const body = { username: 'latecomer', password: 'password1', email: 'late@x.com' };
    expect((await call('POST', `/api/band-invites/${byEditor}/signup`, undefined, body)).status).toBe(403);
    expect((await call('GET', `/api/band-invites/${byOwner}`)).json.allowSignup).toBe(true);
    expect((await call('POST', `/api/band-invites/${byOwner}/signup`, undefined, body)).json.error).toBeNull();
  });

  it('describes an invite to signed-out visitors', async () => {
    const id = (await call('POST', '/api/bands/b1/invite-link', 'editor', { allowSignup: true })).json.inviteId as string;
    const lookup = await call('GET', `/api/band-invites/${id}`);
    expect(lookup.status).toBe(200);
    expect(lookup.json).toMatchObject({ bandName: 'Band; One', inviterName: 'editor', role: 'editor', allowSignup: true });
    expect((await call('GET', '/api/band-invites/missing')).status).toBe(404);
    await h.exec(`UPDATE band_invites SET status = 'revoked' WHERE id = '${id}'`);
    expect((await call('GET', `/api/band-invites/${id}`)).status).toBe(410);
  });

  it('lets a newcomer sign up and join from a sign-up link, crediting the inviter', async () => {
    const id = (await call('POST', '/api/bands/b1/invite-link', 'editor', { allowSignup: true })).json.inviteId as string;
    const signup = await call('POST', `/api/band-invites/${id}/signup`, undefined, {
      username: 'newbie', password: 'password1', email: 'newbie@x.com',
    });
    expect(signup.status).toBe(200);
    expect(signup.json.error).toBeNull();
    expect(signup.json.bandId).toBe('b1');
    expect(signup.json.user).toMatchObject({ username: 'newbie', role: 'member' });
    expect(String(signup.headers.get('set-cookie'))).toMatch(/^session=/);
    const userId = signup.json.user.id as string;

    const band = (await call('GET', '/api/bands', userId)).json.bands[0];
    expect(band.id).toBe('b1');
    expect(band.memberRoles[userId]).toBe('editor');
    expect(band.memberInvitedBy[userId]).toBe('editor');
    const listed = (await call('GET', '/api/admin/users', 'admin')).json.users.find((u: { id: string }) => u.id === userId);
    expect(listed.invitedById).toBe('editor');

    // The link stays reusable for the rest of the band.
    const second = await call('POST', `/api/band-invites/${id}/signup`, undefined, {
      username: 'newbie2', password: 'password1', email: 'newbie2@x.com',
    });
    expect(second.json.error).toBeNull();
  });

  it('refuses sign-up on plain links, dead links and taken accounts without side effects', async () => {
    const plain = (await call('POST', '/api/bands/b1/invite-link', 'editor')).json.inviteId as string;
    const body = { username: 'nobody', password: 'password1', email: 'nobody@x.com' };
    expect((await call('POST', `/api/band-invites/${plain}/signup`, undefined, body)).status).toBe(403);

    const open = (await call('POST', '/api/bands/b1/invite-link', 'editor', { allowSignup: true })).json.inviteId as string;
    const taken = await call('POST', `/api/band-invites/${open}/signup`, undefined, { ...body, username: 'editor' });
    expect(taken.json.error).toMatch(/already exists/);
    expect((await call('POST', `/api/band-invites/${open}/signup`, undefined, { ...body, password: 'short' })).json.error).toMatch(/8 characters/);
    expect((await call('POST', `/api/band-invites/${open}/signup`, undefined, { ...body, email: 'nope' })).json.error).toMatch(/valid email/);

    await h.exec(`UPDATE band_invites SET expires_at = now() - interval '1 day' WHERE id = '${open}'`);
    expect((await call('POST', `/api/band-invites/${open}/signup`, undefined, body)).status).toBe(410);
    const [result] = (await h.exec(`SELECT count(*)::int AS n FROM users WHERE username = 'nobody'`)) as { rows: { n: number }[] }[];
    expect(result.rows[0].n).toBe(0);
  });
});

describe('server invites', () => {
  it('record the inviting admin on the new account', async () => {
    const id = await newInvite();
    const ok = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'credited', password: 'password1', email: 'credited@x.com' });
    const listed = (await call('GET', '/api/admin/users', 'admin')).json.users.find((u: { id: string }) => u.id === ok.json.user.id);
    expect(listed.invitedById).toBe('admin');
  });

  it('stop working once the admin who made them is no longer an admin', async () => {
    const id = await newInvite({ role: 'admin' });
    try {
      await h.exec("UPDATE users SET role = 'member' WHERE id = 'admin'");
      expect((await call('GET', `/api/invites/${id}`)).status).toBe(410);
      const refused = await call('POST', `/api/invites/${id}/accept`, undefined, { username: 'backdoor', password: 'password1', email: 'backdoor@x.com' });
      expect(refused.status).toBe(410);
    } finally {
      await h.exec("UPDATE users SET role = 'admin' WHERE id = 'admin'");
    }
    expect((await call('GET', `/api/invites/${id}`)).status).toBe(200);
  });
});

describe('band invite links after someone leaves', () => {
  it('closes the band\'s open links when the owner removes a member, so they can\'t rejoin', async () => {
    await h.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
        ('kicked', 'k@x', 'k@x', 'kicked', 'x'), ('joiner', 'j@x', 'j@x', 'joiner', 'x');
      INSERT INTO band_members (band_id, user_id, role) VALUES ('b2', 'kicked', 'editor');
    `);
    const byOwner = (await call('POST', '/api/bands/b2/invite-link', 'other', { expiresInDays: 365 })).json.inviteId as string;
    const byKicked = (await call('POST', '/api/bands/b2/invite-link', 'kicked', { expiresInDays: 365 })).json.inviteId as string;

    expect((await call('DELETE', '/api/bands/b2/members/kicked', 'other')).status).toBe(200);

    for (const link of [byOwner, byKicked]) {
      expect((await call('POST', `/api/bands/invites/${link}/accept`, 'kicked')).status, link).toBe(409);
      expect((await call('GET', `/api/band-invites/${link}`)).status, link).toBe(410);
    }
    expect((await call('GET', '/api/bands', 'kicked')).json.bands).toEqual([]);

    // A fresh link from the owner works as before.
    const fresh = (await call('POST', '/api/bands/b2/invite-link', 'other')).json.inviteId as string;
    expect((await call('POST', `/api/bands/invites/${fresh}/accept`, 'joiner')).status).toBe(200);
  });

  it('closes only the leaver\'s own links when a member leaves', async () => {
    await h.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES ('leaver', 'l@x', 'l@x', 'leaver', 'x');
      INSERT INTO band_members (band_id, user_id, role) VALUES ('b2', 'leaver', 'editor');
    `);
    const byOwner = (await call('POST', '/api/bands/b2/invite-link', 'other')).json.inviteId as string;
    const byLeaver = (await call('POST', '/api/bands/b2/invite-link', 'leaver')).json.inviteId as string;

    expect((await call('DELETE', '/api/bands/b2/members/leaver', 'leaver')).status).toBe(200);

    expect((await call('GET', `/api/band-invites/${byLeaver}`)).status).toBe(410);
    expect((await call('GET', `/api/band-invites/${byOwner}`)).status).toBe(200);
  });

  it('stops working once the person who made the link is no longer in the band', async () => {
    await h.exec(`
      INSERT INTO users (id, email, email_lower, username, password_hash) VALUES ('gone', 'g@x', 'g@x', 'gone', 'x'), ('late', 'late@x', 'late@x', 'late', 'x');
      INSERT INTO band_members (band_id, user_id, role) VALUES ('b2', 'gone', 'editor');
    `);
    const link = (await call('POST', '/api/bands/b2/invite-link', 'gone')).json.inviteId as string;
    // Removed some other way than the members route (so the link itself was never revoked).
    await h.exec(`DELETE FROM band_members WHERE band_id = 'b2' AND user_id = 'gone'`);
    expect((await call('POST', `/api/bands/invites/${link}/accept`, 'late')).status).toBe(409);
  });
});
