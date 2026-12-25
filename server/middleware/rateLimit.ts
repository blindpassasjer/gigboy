import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;

const buckets = new Map<string, Bucket>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) buckets.delete(key);
  }
}, WINDOW_MS).unref();

/**
 * What requests are counted by: the address, or for IPv6 its /64 network. One home or server gets a
 * whole /64, so counting single addresses would hand out a fresh allowance for each of them.
 */
export function rateLimitKey(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;
  const [start, end] = ip.split('%')[0].split('::');
  const groups = start ? start.split(':') : [];
  // Only the first four groups count, and "::" stands for as many zeros as are missing.
  const missing = end === undefined ? 0 : 8 - groups.length - (end ? end.split(':').length : 0);
  for (let i = 0; i < missing; i++) groups.push('0');
  if (end) groups.push(...end.split(':'));
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

export function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = rateLimitKey(req.ip);
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (bucket.count >= MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return;
  }

  bucket.count += 1;
  next();
}

/**
 * The auth routes' limiter: applies `authRateLimit` only to requests that check a password or open a
 * session (sign-in, password change, account deletion, an email change with the current password),
 * not to the `GET /me` every page load makes or to saving preferences, so a band on one Wi-Fi
 * doesn't run into it.
 */
export function authPasswordRateLimit(req: Request, res: Response, next: NextFunction): void {
  const checksPassword =
    req.method === 'POST' ||
    req.method === 'DELETE' ||
    (req.method === 'PATCH' && typeof req.body === 'object' && req.body !== null && 'currentPassword' in req.body);
  if (checksPassword) {
    authRateLimit(req, res, next);
    return;
  }
  next();
}
