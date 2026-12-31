// @vitest-environment node
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compressJson } from './compressJson.js';

describe('compressJson', () => {
  let server: Server;
  let base: string;
  const songs = { songs: Array.from({ length: 50 }, (_, id) => ({ id, chordpro: '[G]Hello [C]world' })) };

  beforeAll(async () => {
    const app = express();
    app.use('/api', compressJson);
    app.get('/api/songs', (_req, res) => { res.json(songs); });
    app.get('/api/recording', (_req, res) => {
      res.status(206).set({ 'Content-Type': 'audio/wav', 'Content-Length': '4000' }).end(Buffer.alloc(4000));
    });
    app.get('/api/stream', (_req, res) => {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' });
      res.flushHeaders();
      res.write('data: first\n\n'); // and stays open
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  afterAll(() => new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  }));

  const get = (path: string, signal?: AbortSignal) => fetch(`${base}${path}`, { headers: { 'accept-encoding': 'gzip' }, signal });

  it('compresses JSON', async () => {
    const res = await get('/songs');
    expect(res.headers.get('content-encoding')).toBe('gzip');
    expect(await res.json()).toEqual(songs);
  });

  it('answers 304 when nothing changed', async () => {
    const etag = (await get('/songs')).headers.get('etag')!;
    const res = await fetch(`${base}/songs`, { headers: { 'accept-encoding': 'gzip', 'if-none-match': etag, 'cache-control': 'max-age=0' } });
    expect(res.status).toBe(304);
  });

  it('leaves files alone, length included', async () => {
    const res = await get('/recording');
    expect(res.headers.get('content-encoding')).toBeNull();
    expect(res.headers.get('content-length')).toBe('4000');
  });

  it('sends events as they are written', async () => {
    const stop = new AbortController();
    const res = await get('/stream', stop.signal);
    expect(res.headers.get('content-encoding')).toBeNull();
    const { value } = await res.body!.getReader().read();
    expect(new TextDecoder().decode(value)).toBe('data: first\n\n');
    stop.abort();
  });
});
