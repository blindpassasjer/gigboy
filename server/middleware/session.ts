import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, lt, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { loginCodes, sessions } from '../db/schema.js';

const SESSION_COOKIE = 'session';
// Sessions slide: each use pushes expiry back to a full SESSION_TTL_MS, so an account stays
// signed in as long as it's used at least once per TTL. To spare a database write per request,
// the expiry is only pushed back once it's more than SESSION_REFRESH_INTERVAL_MS old.
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000; // 1 day

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- standard Express request-augmentation pattern
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function generateSessionToken(): string {
  return crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
}

/**
 * What the `sessions` table stores for a token: its SHA-256 (hex). The cookie carries the token
 * itself, so a leaked copy of the database holds nothing a browser could sign in with.
 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Opens a session for `userId`: stores its hash and sets the cookie with the token. */
export async function startSession(res: Response, userId: string): Promise<void> {
  const token = generateSessionToken();
  const expiresAt = sessionExpiry();
  await db.insert(sessions).values({ token: hashSessionToken(token), userId, expiresAt });
  setSessionCookie(res, token, expiresAt);
}

export function sessionExpiry(): Date {
  return new Date(Date.now() + SESSION_TTL_MS);
}

export function setSessionCookie(res: Response, token: string, expires: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    // Self-hosted deployments are commonly served over plain HTTP (no reverse-proxy TLS in front
    // of the container) — a `secure` cookie would be silently dropped by the browser in that case.
    // Defaults to non-secure; set COOKIE_SECURE=true once a reverse proxy terminates HTTPS.
    secure: process.env.COOKIE_SECURE === 'true',
    signed: true,
    path: '/',
    expires,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function getSessionToken(req: Request): string | null {
  const token = req.signedCookies?.[SESSION_COOKIE];
  return typeof token === 'string' && token.length > 0 ? token : null;
}

/**
 * Resolves the session cookie to a userId and attaches it to the request, if valid, sliding the
 * session's expiry forward (see SESSION_TTL_MS). Never rejects.
 */
export async function attachSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = getSessionToken(req);
    if (!token) return next();

    const rows = await db.select().from(sessions).where(eq(sessions.token, hashSessionToken(token))).limit(1);
    const session = rows[0];
    if (!session || session.expiresAt.getTime() < Date.now()) return next();

    req.userId = session.userId;

    if (session.expiresAt.getTime() < Date.now() + SESSION_TTL_MS - SESSION_REFRESH_INTERVAL_MS) {
      const expiresAt = sessionExpiry();
      await db.update(sessions).set({ expiresAt }).where(eq(sessions.token, hashSessionToken(token)));
      // The cookie carries its own expiry, so it has to be reissued too.
      setSessionCookie(res, token, expiresAt);
    }
    next();
  } catch (err) {
    console.error('Session lookup failed:', err);
    next();
  }
}

/**
 * Deletes every session for `userId` except `keepToken`. Called after a password change (and
 * other credential changes) so a stolen/leaked session can't outlive the user's remediation.
 * Pass `keepToken = null` to revoke all of them.
 */
export async function revokeOtherSessions(userId: string, keepToken: string | null): Promise<void> {
  const condition = keepToken
    ? and(eq(sessions.userId, userId), ne(sessions.token, hashSessionToken(keepToken)))
    : eq(sessions.userId, userId);
  await db.delete(sessions).where(condition);
}

/** Periodically purges expired session and emailed-sign-in rows so the tables don't grow unbounded. */
export function startSessionCleanup(): void {
  const runOnce = () => {
    db.delete(sessions)
      .where(lt(sessions.expiresAt, new Date()))
      .catch((err) => console.error('Session cleanup failed:', err));
    db.delete(loginCodes)
      .where(lt(loginCodes.expiresAt, new Date()))
      .catch((err) => console.error('Login code cleanup failed:', err));
  };
  runOnce();
  setInterval(runOnce, 6 * 60 * 60 * 1000).unref();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}
