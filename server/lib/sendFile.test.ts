// @vitest-environment node
import { createReadStream, mkdtempSync, rmSync, writeFileSync, type ReadStream } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sendStream } from './sendFile.js';

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'gigboy-send-'));
  writeFileSync(join(dir, 'big'), Buffer.alloc(20 * 1024 * 1024));
  writeFileSync(join(dir, 'small'), 'hello');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function serve(handler: RequestListener) {
  const server = createServer(handler).listen(0);
  await once(server, 'listening');
  return { port: (server.address() as AddressInfo).port, close: () => server.close() };
}

describe('sendStream', () => {
  it('sends the whole file', async () => {
    const { port, close } = await serve((_req, res) => sendStream(createReadStream(join(dir, 'small')), res as Response));
    expect(await (await fetch(`http://127.0.0.1:${port}`)).text()).toBe('hello');
    close();
  });

  it('closes the file when the download is broken off', async () => {
    let file!: ReadStream;
    const { port, close } = await serve((_req, res) => {
      file = createReadStream(join(dir, 'big'));
      sendStream(file, res as Response);
    });
    const socket = connect(port, '127.0.0.1', () => socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n'));
    await once(socket, 'data');
    socket.destroy();
    await vi.waitFor(() => expect(file.closed).toBe(true));
    close();
  });

  it('breaks the response off when the file cannot be read, instead of crashing the server', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { port, close } = await serve((_req, res) => sendStream(createReadStream(join(dir, 'missing')), res as Response));
    await expect(fetch(`http://127.0.0.1:${port}`)).rejects.toThrow();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    close();
  });
});
