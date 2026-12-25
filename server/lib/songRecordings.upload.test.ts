// @vitest-environment node
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extensionForAudioMimeType, recordingUpload } from './songRecordings.js';

let base: string;
let server: ReturnType<express.Express['listen']>;

beforeAll(async () => {
  const app = express();
  app.post('/', (req, res) => {
    recordingUpload.single('file')(req, res, (err: unknown) => {
      if (err) res.status(400).json({ error: (err as Error).message });
      else res.json({ type: req.file!.mimetype, ext: extensionForAudioMimeType(req.file!.mimetype) });
    });
  });
  await new Promise<void>((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(() => { server.close(); });

async function upload(type: string) {
  const body = new FormData();
  body.append('file', new Blob(['sound'], { type }), 'take');
  return (await fetch(base, { method: 'POST', body })).json();
}

describe('uploading a recording', () => {
  // Safari, iPhone voice memos and macOS each have their own name for the same files.
  it.each([
    ['audio/mp4', 'audio/mp4', 'm4a'],
    ['audio/x-m4a', 'audio/mp4', 'm4a'],
    ['audio/m4a', 'audio/mp4', 'm4a'],
    ['audio/mp3', 'audio/mpeg', 'mp3'],
    ['audio/wave', 'audio/wav', 'wav'],
    ['audio/vnd.wave', 'audio/wav', 'wav'],
    ['audio/x-wav', 'audio/wav', 'wav'],
    ['audio/aac', 'audio/aac', 'aac'],
  ])('takes %s', async (sent, type, ext) => {
    expect(await upload(sent)).toEqual({ type, ext });
  });

  it('refuses anything else', async () => {
    expect(await upload('text/html')).toEqual({ error: 'INVALID_FILE_TYPE' });
    expect(await upload('audio/midi')).toEqual({ error: 'INVALID_FILE_TYPE' });
  });
});
