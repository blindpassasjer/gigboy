import { pipeline } from 'node:stream';
import type { Response } from 'express';

/**
 * Sends a stored file. Unlike a plain `pipe`, a file that can't be read to the end only breaks off this
 * answer (an unhandled stream error would stop the server), and one nobody listens to any more is closed.
 */
export function sendStream(stream: NodeJS.ReadableStream, res: Response): void {
  pipeline(stream, res, (err) => {
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('Failed to send a stored file:', err);
  });
}
