import { describe, expect, it } from 'vitest';
import { parseSongMedia } from './songMedia';
import { detectPresavePlatformLabel, normalizePresaveUrl, parsePressKitMedia } from './pressKitMedia';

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

  it('only trusts the real media hosts, not names that merely end the same way', () => {
    expect(parseSongMedia('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parsePressKitMedia('https://evilyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parsePressKitMedia('https://music.youtube.com/watch?v=dQw4w9WgXcQ')?.provider).toBe('youtube');
    expect(detectPresavePlatformLabel('https://fakespotify.com/album/1')).toBe('Link');
    expect(detectPresavePlatformLabel('https://open.spotify.com/album/1')).toBe('Spotify');
    expect(detectPresavePlatformLabel('https://artist.lnk.to/single')).toBe('Smart Link');
  });

  it('rejects ids that would point the player somewhere else on the provider', () => {
    expect(parseSongMedia('https://www.youtube.com/watch?v=../../redirect')).toBeNull();
    expect(parsePressKitMedia('https://www.youtube.com/watch?v=abc/../../x?y')).toBeNull();
    expect(parsePressKitMedia('https://open.spotify.com/track/..%2F..%2Fx')).toBeNull();
  });
});
