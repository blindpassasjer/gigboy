import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import express, { type Router } from 'express';
import * as schema from '../db/schema.js';

/**
 * An in-memory Postgres with the real migrations applied, holding two bands: `b1`, with members
 * `owner`, `editor` and `viewer`, and `b2`, which is `stranger`'s. For `vi.mock('../db/client.js', ...)`.
 */
export async function createTestDb() {
  const client = new PGlite();
  const dir = join(process.cwd(), 'server/db/migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement);
    }
  }
  await client.exec(`
    INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
      ('owner', 'o@x', 'o@x', 'owner', 'x'), ('editor', 'e@x', 'e@x', 'editor', 'x'),
      ('viewer', 'v@x', 'v@x', 'viewer', 'x'), ('stranger', 's@x', 's@x', 'stranger', 'x');
    INSERT INTO bands (id, name, owner_id) VALUES ('b1', 'Band One', 'owner'), ('b2', 'Band Two', 'stranger');
    INSERT INTO band_members (band_id, user_id, role) VALUES
      ('b1', 'owner', 'editor'), ('b1', 'editor', 'editor'), ('b1', 'viewer', 'viewer'), ('b2', 'stranger', 'editor');
  `);
  return { client, db: drizzle(client, { schema }) };
}

export interface Answer {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
  body: Buffer;
  headers: Headers;
}

/** Serves routers over real HTTP. Who is asking goes by name instead of a session. */
export async function serve(routes: Record<string, Router>) {
  const app = express();
  app.use(express.json({ limit: '5mb' })); // as in index.ts
  app.use((req, _res, next) => {
    req.userId = req.header('x-user-id') ?? undefined;
    next();
  });
  for (const [path, router] of Object.entries(routes)) app.use(path, router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    close: () => new Promise((resolve) => { server.close(resolve); }),
    async call(user: string | null, method: string, path: string, body?: unknown): Promise<Answer> {
      const isForm = body instanceof FormData;
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          ...(user ? { 'x-user-id': user } : {}),
          ...(isForm || body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      const isJson = response.headers.get('content-type')?.includes('json');
      return { status: response.status, json: isJson ? JSON.parse(bytes.toString()) : null, body: bytes, headers: response.headers };
    },
  };
}
