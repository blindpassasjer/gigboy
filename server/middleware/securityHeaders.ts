import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

/**
 * CSP hash sources (`'sha256-…'`) for the inline scripts the page ships, so they can run without
 * allowing every inline script. Data blocks such as `application/ld+json` aren't run, so they need
 * none. Exported for tests.
 */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  const scriptTag = /<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi;
  for (const [, attrs, body] of html.matchAll(scriptTag)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    if (type && type !== 'module' && type !== 'text/javascript' && type !== 'application/javascript') continue;
    hashes.push(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return hashes;
}

/** Pages reached by a link someone was sent, and the API behind them. */
const UNLISTED_PATHS = /^\/(api|public|invite|band-invite)\//i;

/**
 * Baseline security response headers, applied to every response. Kept deliberately small (no
 * `helmet` dependency): the SPA is served from the same origin as the API, loads no third-party
 * scripts, and talks only to its own `/api`. `frame-ancestors 'none'` (plus the legacy
 * `X-Frame-Options`) blocks clickjacking; `nosniff` stops a stored upload with a spoofed
 * `Content-Type` from being reinterpreted as HTML/JS.
 *
 * HSTS is intentionally omitted here — self-host instances are commonly served over plain HTTP
 * on a LAN (see SELFHOSTING.md). Set it at the reverse proxy that terminates TLS instead.
 *
 * `indexHtml` is the built index.html the server hands out: its inline scripts are allowed by
 * hash. There's no `'unsafe-inline'` for scripts, so injected markup can't run script, and neither
 * can a `javascript:` link.
 */
export function securityHeaders(indexHtml: string | null) {
  const policy = [
    "default-src 'self'",
    ['script-src', "'self'", ...(indexHtml ? inlineScriptHashes(indexHtml) : [])].join(' '),
    // Tone.js schedules audio via a Worker constructed from a blob: URL; without this,
    // worker-src falls back to script-src (no blob:) and the browser blocks it outright,
    // silently killing tab/tuner/metronome playback.
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    // 'self' plus https: so an optionally-configured Sentry DSN (VITE_SENTRY_DSN) can report.
    "connect-src 'self' https:",
    // The players for song and press kit links (src/utils/songMedia.ts, src/utils/pressKitMedia.ts).
    'frame-src https://www.youtube.com https://player.vimeo.com https://open.spotify.com https://w.soundcloud.com',
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');

  return function applySecurityHeaders(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', policy);
    // Riders and press kits are for whoever gets the link, and have phone numbers on them: a link
    // posted somewhere mustn't put them in a search engine. Previews in chats still work.
    if (UNLISTED_PATHS.test(req.path)) res.setHeader('X-Robots-Tag', 'noindex');
    next();
  };
}
