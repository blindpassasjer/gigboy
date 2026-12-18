import type { Request, Response, NextFunction } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses API writes that a browser says came from another origin. The session cookie is
 * SameSite=Strict, which already stops other sites, but "site" covers sibling subdomains: a page on
 * another subdomain of the same domain could otherwise post a form (an upload, say) with the
 * user's cookie. Goes by the browser's `Sec-Fetch-Site` header, which reverse proxies don't change,
 * rather than comparing `Origin` with `Host`, which a proxy may rewrite. Requests without the
 * header (older browsers, scripts, calendar apps) pass, as before.
 */
export function requireSameOriginWrites(req: Request, res: Response, next: NextFunction): void {
  const site = req.get('sec-fetch-site');
  if (SAFE_METHODS.has(req.method) || !site || site === 'same-origin' || site === 'none') {
    next();
    return;
  }
  res.status(403).json({ error: 'Cross-site request refused.' });
}
