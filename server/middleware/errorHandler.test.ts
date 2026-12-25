// @vitest-environment node
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { errorHandler } from './errorHandler.js';

let server: ReturnType<express.Express['listen']>;
let base: string;
const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.post('/echo/:id', (_req, res) => { res.json({}); });
  app.get('/broken', () => { throw new Error('broken'); });
  app.use(errorHandler);
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => logged.mockClear());
afterAll(() => { logged.mockRestore(); server.close(); });

const post = (path: string, body: string) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

describe('errorHandler', () => {
  it('answers a malformed request as the sender\'s mistake and keeps its content out of the log', async () => {
    expect((await post('/echo/1', '{"password":"hunter2",')).status).toBe(400);
    expect((await post('/echo/1', JSON.stringify('x'.repeat(2000)))).status).toBe(413);
    expect((await post('/echo/%ff', '{}')).status).toBe(400);
    expect(logged).not.toHaveBeenCalled();
  });

  it('logs our own errors and answers 500', async () => {
    const res = await fetch(`${base}/broken`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong. Please try again.' });
    expect(logged).toHaveBeenCalledOnce();
  });
});
