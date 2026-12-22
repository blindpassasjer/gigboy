// @vitest-environment node
/** Admin bootstrap, run against an in-memory Postgres (PGlite) built from the real drizzle migrations. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ready: null as unknown as Promise<void> }));

vi.mock('./client.js', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const client = new PGlite();
  h.ready = (async () => {
    const dir = join(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      for (const stmt of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
        if (stmt.trim()) await client.exec(stmt);
      }
    }
  })();
  return { db: drizzle(client) };
});

const { db } = await import('./client.js');
const { users } = await import('./schema.js');
const { bootstrapAdmin } = await import('./bootstrapAdmin.js');

beforeAll(() => h.ready);

beforeEach(async () => {
  await db.delete(users);
  vi.stubEnv('ADMIN_EMAIL', 'Ann@old.example');
  vi.stubEnv('ADMIN_PASSWORD', 'correct horse');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('bootstrapAdmin', () => {
  it('creates the first admin, and only once', async () => {
    await bootstrapAdmin();
    await bootstrapAdmin();
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ emailLower: 'ann@old.example', username: 'ann', role: 'admin' });
  });

  it('still starts after the admin changes their email', async () => {
    await bootstrapAdmin();
    await db.update(users).set({ email: 'ann@new.example', emailLower: 'ann@new.example' });
    await bootstrapAdmin();
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('does not bring the old address back as a second admin when the username changed too', async () => {
    await bootstrapAdmin();
    await db.update(users).set({ email: 'ann@new.example', emailLower: 'ann@new.example', username: 'annie' });
    await bootstrapAdmin();
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('never promotes an existing member', async () => {
    await db.insert(users).values({
      id: 'm', email: 'ann@old.example', emailLower: 'ann@old.example', username: 'ann', passwordHash: 'x',
    });
    await bootstrapAdmin();
    const rows = await db.select().from(users);
    expect(rows.map((r) => r.role)).toEqual(['member']);
  });
});
