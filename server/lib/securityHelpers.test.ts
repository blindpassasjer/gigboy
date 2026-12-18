// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { httpUrlList, httpUrlOrNull } from './safeUrl.js';
import { renderPressKitOgHtml } from './pressKitOg.js';
import { inlineScriptHashes } from '../middleware/securityHeaders.js';
import type { PublicPressKitData } from '../routes/publicPressKits.js';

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
});

describe('CSP inline script hashes', () => {
  it('hashes inline scripts and skips external scripts and JSON data blocks', () => {
    const inline = '\n  (function () { console.log(1); })();\n';
    const html = `<script type="application/ld+json">{"a":1}</script><script type="module" crossorigin src="/assets/x.js"></script><script>${inline}</script>`;
    const expected = `'sha256-${createHash('sha256').update(inline).digest('base64')}'`;
    expect(inlineScriptHashes(html)).toEqual([expected]);
  });
});
