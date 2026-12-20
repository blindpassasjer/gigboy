// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveBuiltApp, staticCacheControl } from './staticFiles.js';

describe('staticCacheControl', () => {
  it('caches hashed assets and fonts for a year, revalidates the rest', () => {
    expect(staticCacheControl('assets/index-abc123.js')).toBe('public, max-age=31536000, immutable');
    expect(staticCacheControl(path.join('fonts', 'x.woff2'))).toBe('public, max-age=31536000, immutable');
    expect(staticCacheControl('index.html')).toBe('no-cache');
    expect(staticCacheControl('sw.js')).toBe('no-cache');
    expect(staticCacheControl('assets')).toBe('no-cache');
    expect(staticCacheControl('assets-extra.js')).toBe('no-cache');
  });
});

describe('serveBuiltApp', () => {
  let server: Server;
  let base: string;
  const script = `console.log(${JSON.stringify('x'.repeat(4000))});`;

  beforeAll(async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'gigboy-dist-'));
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Gigboy</title>');
    fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), script);
    const app = express();
    app.get('/api/ping', (_req, res) => { res.json({ ok: 'x'.repeat(4000) }); });
    serveBuiltApp(app, dist);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('gzips assets and marks them immutable', async () => {
    const res = await fetch(`${base}/assets/index-abc123.js`, { headers: { 'accept-encoding': 'gzip' } });
    expect(res.headers.get('content-encoding')).toBe('gzip');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await res.text()).toBe(script);
  });

  it('serves index.html for client routes, always revalidated', async () => {
    const res = await fetch(`${base}/bands/1/songs`);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toContain('<title>Gigboy</title>');
  });

  it('leaves API routes mounted before it uncompressed', async () => {
    const res = await fetch(`${base}/api/ping`, { headers: { 'accept-encoding': 'gzip' } });
    expect(res.headers.get('content-encoding')).toBeNull();
  });
});
