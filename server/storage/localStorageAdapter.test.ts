// @vitest-environment node
import { existsSync, rmSync } from 'node:fs';
import { PassThrough, Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';

const dir = vi.hoisted(() => (process.env.ATTACHMENTS_DIR = `/tmp/gigboy-storage-${process.pid}`));
const { localStorageAdapter: storage } = await import('./localStorageAdapter.js');
const { sendStream } = await import('../lib/sendFile.js');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const save = (key: string) => storage.save(key, Buffer.from('0123456789'), 'audio/wav');

describe('stored files', () => {
  it('are read whole or in part', async () => {
    await save('b1/take.wav');
    const whole = await storage.read('b1/take.wav');
    expect(whole).toMatchObject({ sizeBytes: 10 });
    expect(await text(whole!.stream)).toBe('0123456789');
    expect(await text((await storage.read('b1/take.wav', { start: 2, end: 4 }))!.stream)).toBe('234');
  });

  it('can be deleted while someone is about to read them', async () => {
    await save('b1/busy.wav');
    const file = await storage.read('b1/busy.wav');
    await storage.delete('b1/busy.wav');
    expect(await text(file!.stream)).toBe('0123456789');
    expect(await storage.read('b1/busy.wav')).toBeNull();
    await expect(storage.delete('b1/busy.wav')).resolves.toBeUndefined();
  });

  it('never leave their folder', async () => {
    await expect(storage.save('../outside', Buffer.from(''), '')).rejects.toThrow('Invalid storage key');
    await expect(storage.read('b1/../../etc/passwd')).rejects.toThrow('Invalid storage key');
    expect(existsSync(`${dir}/../outside`)).toBe(false);
  });
});

describe('sending a file', () => {
  it('ends the answer when reading goes wrong halfway, instead of taking the server down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = new Readable({ read() {} });
    const res = new PassThrough();
    sendStream(file, res as unknown as Response);
    file.destroy(new Error('EIO'));
    await vi.waitFor(() => expect(res.destroyed).toBe(true));
  });

  it('closes the file when the listener hangs up', async () => {
    const file = new Readable({ read() {} });
    const res = new PassThrough();
    sendStream(file, res as unknown as Response);
    res.destroy();
    await vi.waitFor(() => expect(file.destroyed).toBe(true));
  });
});
