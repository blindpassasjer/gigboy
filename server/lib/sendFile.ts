import { pipeline } from 'node:stream';
import type { Response } from 'express';

/**
 * Sends a stored file as the response body. Unlike `file.pipe(res)`, this closes the file when the
 * browser breaks the download off (seeking in a recording does that all the time), so the server
 * doesn't run out of file handles, and a file that can't be read ends the response, not the server.
 */
export function sendStream(file: NodeJS.ReadableStream, res: Response): void {
  pipeline(file, res, (err) => {
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('Failed to send a stored file:', err);
  });
}
