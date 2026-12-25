import type { NextFunction, Request, Response } from 'express';

/** The last stop for errors: always the same JSON answer, with nothing about the cause. */
export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  // Malformed JSON, too large a body, a bad %-escape in the address: the sender's mistake. Not
  // logged, because the error carries the request's body, which may hold a password.
  const { status } = (err ?? {}) as { status?: unknown };
  const clientError = typeof status === 'number' && status >= 400 && status < 500;
  if (!clientError) console.error('Unhandled error:', err);
  if (res.headersSent) {
    next(err); // too late for an answer; Express closes the connection
    return;
  }
  res.status(clientError ? status : 500).json({ error: 'Something went wrong. Please try again.' });
}
