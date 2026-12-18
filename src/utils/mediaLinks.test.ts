import { describe, expect, it } from 'vitest';
import { parseSongMedia } from './songMedia';
import { normalizePresaveUrl, parsePressKitMedia } from './pressKitMedia';

const disguised = [
  'javascript://www.youtube.com/watch?v=dQw4w9WgXcQ%0aalert(document.domain)//',
  'javascript://open.spotify.com/track/abc%0aalert(1)',
  'javascript://vimeo.com/123%0aalert(1)',
];

describe('media links', () => {
  it('still reads ordinary links', () => {
    expect(parseSongMedia('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.originalUrl).toMatch(/^https:/);
    expect(parseSongMedia('youtu.be/dQw4w9WgXcQ')).not.toBeNull();
    expect(parsePressKitMedia('https://open.spotify.com/track/abc')).not.toBeNull();
  });

  it('never turns a javascript: URL dressed up with a media host into a link', () => {
    for (const url of disguised) {
      expect(parseSongMedia(url), url).toBeNull();
      expect(parsePressKitMedia(url), url).toBeNull();
      expect(normalizePresaveUrl(url), url).toBeNull();
    }
  });
});
