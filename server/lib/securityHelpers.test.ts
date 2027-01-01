// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { httpUrlList, httpUrlOrNull } from './safeUrl.js';
import { mergeRichText } from './mergeRichText.js';
import { renderPressKitOgHtml } from './pressKitOg.js';
import { inlineScriptHashes, securityHeaders } from '../middleware/securityHeaders.js';
import { rateLimitKey } from '../middleware/rateLimit.js';
import { parsePressKitMedia } from '../../src/utils/pressKitMedia.js';
import { requireSameOriginWrites } from '../middleware/sameOrigin.js';
import type { NextFunction, Request, Response } from 'express';
import type { PublicPressKitData } from '../routes/publicPressKits.js';

describe('texts made to keep the server busy', () => {
  const quick = (work: () => unknown) => {
    const start = performance.now();
    work();
    expect(performance.now() - start).toBeLessThan(1000);
  };

  it('are merged and stripped without holding up everyone else', () => {
    for (const text of ['<'.repeat(200_000), '<a'.repeat(100_000), '<a "'.repeat(50_000), '<hr>'.repeat(50_000)]) {
      quick(() => mergeRichText('<p>Was</p>', text, '<p>Is</p>'));
      quick(() => renderPressKitOgHtml('<html><head></head></html>', { bandName: 'B', bandLogo: null, images: [], tourDates: [], kit: { richText: text } } as unknown as PublicPressKitData, 'https://x', 'https://x'));
    }
  });
});

describe('search engines', () => {
  it('are told to leave shared links alone, but not the front page', () => {
    const robots = (path: string) => {
      const sent: Record<string, string> = {};
      securityHeaders(null)({ path } as Request, { setHeader: (name: string, value: string) => { sent[name] = value; } } as unknown as Response, () => undefined);
      return sent['X-Robots-Tag'];
    };
    for (const path of ['/public/press-kit/t', '/public/bands/b/riders/r', '/api/public/press-kits/t', '/band-invite/i']) {
      expect(robots(path), path).toBe('noindex');
    }
    expect(robots('/')).toBeUndefined();
  });
});

describe('safeUrl', () => {
  it('keeps http(s) links and scheme-less ones the editor reads as https', () => {
    expect(httpUrlOrNull(' https://example.com/a ')).toBe('https://example.com/a');
    expect(httpUrlOrNull('http://example.com')).toBe('http://example.com');
    expect(httpUrlOrNull('youtube.com/watch?v=x')).toBe('youtube.com/watch?v=x');
  });

  it('refuses script and other schemes', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript://www.youtube.com/%0aalert(1)', 'data:text/html,x', 'vbscript:x', '', 7, null]) {
      expect(httpUrlOrNull(bad), String(bad)).toBeNull();
    }
    expect(httpUrlList(['https://a.com', 'javascript:x', 'https://a.com', 3])).toEqual(['https://a.com']);
    expect(httpUrlList('https://a.com')).toEqual([]);
  });
});

describe('press kit link previews', () => {
  const page = '<html><head><title>GIGBOY</title><meta property="og:title" content="x" /><meta name="description" content="d" /></head><body></body></html>';
  const data = (bandName: string): PublicPressKitData => ({
    kit: { id: 'k', name: 'Kit', richText: '' } as PublicPressKitData['kit'],
    bandName,
    bandLogo: null,
    images: [],
    tourDates: [],
  });

  it('puts $ sequences in band names through literally', () => {
    const html = renderPressKitOgHtml(page, data("A$'B$`C$&D"), 'https://x/p', 'https://x');
    expect(html).toContain("<title>A$&#39;B$`C$&amp;D — Press Kit</title>");
    expect(html).toContain('<meta property="og:title" content="A$&#39;B$`C$&amp;D — Press Kit" />');
    expect(html.match(/<head>/g)).toHaveLength(1);
  });

  it('shows & in the text as &, and still escapes it once', () => {
    const shown = data('Band');
    shown.kit.richText = '<h2>Soul &amp; R&amp;B</h2><p>&lt;3 &amp;lt;</p>';
    expect(renderPressKitOgHtml(page, shown, 'https://x/p', 'https://x')).toContain('content="Soul &amp; R&amp;B &lt;3 &amp;lt;"');
  });
});

describe('CSP inline script hashes', () => {
  it('hashes inline scripts and skips external scripts and JSON data blocks', () => {
    const inline = '\n  (function () { console.log(1); })();\n';
    const html = `<script type="application/ld+json">{"a":1}</script><script type="module" crossorigin src="/assets/x.js"></script><script>${inline}</script>`;
    const expected = `'sha256-${createHash('sha256').update(inline).digest('base64')}'`;
    expect(inlineScriptHashes(html)).toEqual([expected]);
  });

  it('reads an end tag written with a space, as browsers do', () => {
    const inline = 'console.log(2);';
    const expected = `'sha256-${createHash('sha256').update(inline).digest('base64')}'`;
    expect(inlineScriptHashes(`<script>${inline}</script ><p>after</p>`)).toEqual([expected]);
  });
});

describe('same-origin writes', () => {
  const run = (method: string, site?: string) => {
    let status = 0;
    let passed = false;
    const req = { method, get: (name: string) => (name.toLowerCase() === 'sec-fetch-site' ? site : undefined) } as unknown as Request;
    const res = { status: (code: number) => { status = code; return { json: () => undefined }; } } as unknown as Response;
    requireSameOriginWrites(req, res, (() => { passed = true; }) as NextFunction);
    return passed ? 'pass' : status;
  };

  it('lets reads, same-origin writes and header-less clients through', () => {
    expect(run('GET', 'cross-site')).toBe('pass');
    expect(run('POST', 'same-origin')).toBe('pass');
    expect(run('POST', 'none')).toBe('pass');
    expect(run('POST')).toBe('pass');
  });

  it('refuses writes from other sites and sibling subdomains', () => {
    expect(run('POST', 'cross-site')).toBe(403);
    expect(run('DELETE', 'same-site')).toBe(403);
    expect(run('PATCH', 'same-site')).toBe(403);
  });
});

describe('CSP frames', () => {
  const policy = (() => {
    let value = '';
    const res = { setHeader: (name: string, v: string) => { if (name === 'Content-Security-Policy') value = v; } };
    securityHeaders(null)({} as Request, res as unknown as Response, (() => undefined) as NextFunction);
    return value;
  })();

  it('allows the players the app embeds and no other sites', () => {
    const allowed = policy.split('; ').find((directive) => directive.startsWith('frame-src '))?.split(' ').slice(1) ?? [];
    const players = [
      'https://www.youtube.com/watch?v=abcdefghijk',
      'https://www.vevo.com/watch/abcdefghijk',
      'https://vimeo.com/123',
      'https://open.spotify.com/track/abc123',
      'https://soundcloud.com/band/song',
    ].map((url) => new URL(parsePressKitMedia(url)!.embedUrl).origin);
    expect([...allowed].sort()).toEqual([...new Set(players)].sort());
  });
});

describe('rate limit key', () => {
  it('counts an IPv6 network as one address, and IPv4 addresses one by one', () => {
    expect(rateLimitKey('2001:db8:1:2:aaaa::1')).toBe(rateLimitKey('2001:db8:1:2:ffff:1:2:3'));
    expect(rateLimitKey('2001:db8:1:2::1')).not.toBe(rateLimitKey('2001:db8:1:3::1'));
    expect(rateLimitKey('2001:db8::1')).toBe(rateLimitKey('2001:db8:0:0:5::'));
    expect(rateLimitKey('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(rateLimitKey('10.0.0.1')).not.toBe(rateLimitKey('10.0.0.2'));
    expect(rateLimitKey('fe80::1%eth0')).toBe(rateLimitKey('fe80::2%eth0'));
    expect(rateLimitKey(undefined)).toBe('unknown');
  });
});
