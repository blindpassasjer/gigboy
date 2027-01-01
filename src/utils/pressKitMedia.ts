export type PressKitMediaProvider = 'youtube' | 'vimeo' | 'spotify' | 'vevo' | 'soundcloud';

export interface PressKitMedia {
  provider: PressKitMediaProvider;
  originalUrl: string;
  embedUrl: string;
  embedHeight?: number;
}

function normalizeUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    try {
      url = new URL(`https://${trimmed}`);
    } catch {
      return null;
    }
  }
  // Only web links: the original URL becomes a link's href, and a javascript: URL with a
  // matching "host" (javascript://www.youtube.com/…%0aalert(1)) would otherwise get through.
  return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
}

/** True when `host` is `domain` itself or one of its subdomains (not merely ending in the same letters). */
function isHostOrSubdomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** YouTube video ids are 11 characters of [A-Za-z0-9_-]; allow a little slack, nothing else. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,32}$/;

function parseYoutube(url: URL): PressKitMedia | null {
  const host = url.hostname?.toLowerCase();
  if (!host) return null;
  let videoId = '';

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    videoId = url.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (isHostOrSubdomain(host, 'youtube.com') || isHostOrSubdomain(host, 'youtube-nocookie.com')) {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v') ?? '';
    } else {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') {
        videoId = parts[1] ?? '';
      }
    }
  } else if (isHostOrSubdomain(host, 'vevo.com')) {
    const path = url.pathname.split('/').filter(Boolean);
    const maybeId = url.searchParams.get('video') ?? path[path.length - 1] ?? '';
    if (YOUTUBE_ID.test(maybeId)) {
      return {
        provider: 'vevo',
        originalUrl: url.toString(),
        embedUrl: `https://www.youtube.com/embed/${maybeId}?rel=0&playsinline=1`,
      };
    }
  }

  const cleanVideoId = videoId.trim();
  if (!YOUTUBE_ID.test(cleanVideoId)) return null;

  return {
    provider: 'youtube',
    originalUrl: url.toString(),
    embedUrl: `https://www.youtube.com/embed/${cleanVideoId}?rel=0&playsinline=1`,
  };
}

function parseVimeo(url: URL): PressKitMedia | null {
  const host = url.hostname?.toLowerCase();
  if (!host || (host !== 'vimeo.com' && host !== 'www.vimeo.com' && host !== 'player.vimeo.com')) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  let videoId: string;

  if (host === 'player.vimeo.com' && parts[0] === 'video') {
    videoId = parts[1] ?? '';
  } else {
    videoId = parts[0] ?? '';
  }

  const cleanVideoId = videoId.trim();
  if (!cleanVideoId || !/^\d+$/.test(cleanVideoId)) return null;

  return {
    provider: 'vimeo',
    originalUrl: url.toString(),
    embedUrl: `https://player.vimeo.com/video/${cleanVideoId}`,
  };
}

function parseSpotify(url: URL): PressKitMedia | null {
  const host = url.hostname?.toLowerCase();
  if (!host || (host !== 'open.spotify.com' && host !== 'spotify.com' && host !== 'www.spotify.com')) {
    return null;
  }

  let parts = url.pathname.split('/').filter(Boolean);

  // Spotify share links sometimes include a locale segment, e.g. /intl-en/playlist/<id>.
  if (/^intl-[a-z]{2}$/i.test(parts[0] ?? '')) {
    parts = parts.slice(1);
  }

  const [first, second, third] = parts;

  let type = first;
  let id = second;

  if (first === 'embed') {
    type = second;
    id = third;
  }

  if (!type || !id) return null;

  const supported = new Set(['track', 'episode', 'album', 'playlist']);
  if (!supported.has(type)) return null;

  const cleanId = id.split('?')[0].trim();
  if (!/^[A-Za-z0-9]+$/.test(cleanId)) return null;

  return {
    provider: 'spotify',
    originalUrl: url.toString(),
    embedUrl: `https://open.spotify.com/embed/${type}/${cleanId}?utm_source=generator`,
    embedHeight: type === 'track' || type === 'episode' ? 152 : 352,
  };
}

function parseSoundcloud(url: URL): PressKitMedia | null {
  const host = url.hostname?.toLowerCase();
  if (!host || (host !== 'soundcloud.com' && host !== 'www.soundcloud.com' && host !== 'on.soundcloud.com')) {
    return null;
  }

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  return {
    provider: 'soundcloud',
    originalUrl: url.toString(),
    embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.toString())}&color=%23ff5500&auto_play=false&show_artwork=true`,
    embedHeight: 166,
  };
}

export function parsePressKitMedia(rawUrl: string): PressKitMedia | null {
  const url = normalizeUrl(rawUrl);
  if (!url) return null;

  return parseYoutube(url) ?? parseVimeo(url) ?? parseSpotify(url) ?? parseSoundcloud(url);
}

const PRESAVE_PLATFORM_HOSTS: Array<{ match: (host: string) => boolean; label: string }> = [
  { match: (h) => isHostOrSubdomain(h, 'spotify.com'), label: 'Spotify' },
  { match: (h) => isHostOrSubdomain(h, 'music.apple.com') || isHostOrSubdomain(h, 'itunes.apple.com'), label: 'Apple Music' },
  { match: (h) => isHostOrSubdomain(h, 'music.youtube.com'), label: 'YouTube Music' },
  { match: (h) => isHostOrSubdomain(h, 'youtube.com') || h === 'youtu.be', label: 'YouTube' },
  { match: (h) => isHostOrSubdomain(h, 'soundcloud.com'), label: 'SoundCloud' },
  { match: (h) => isHostOrSubdomain(h, 'deezer.com'), label: 'Deezer' },
  { match: (h) => isHostOrSubdomain(h, 'music.amazon.com') || isHostOrSubdomain(h, 'amazon.com'), label: 'Amazon Music' },
  { match: (h) => isHostOrSubdomain(h, 'tidal.com'), label: 'Tidal' },
  { match: (h) => isHostOrSubdomain(h, 'ffm.to') || isHostOrSubdomain(h, 'feature.fm'), label: 'Feature.fm' },
  { match: (h) => isHostOrSubdomain(h, 'found.ee'), label: 'FoundEE' },
  { match: (h) => isHostOrSubdomain(h, 'toneden.io'), label: 'ToneDen' },
  { match: (h) => isHostOrSubdomain(h, 'distrokid.com'), label: 'DistroKid' },
  { match: (h) => isHostOrSubdomain(h, 'lnk.to') || isHostOrSubdomain(h, 'orcd.co') || isHostOrSubdomain(h, 'song.link'), label: 'Smart Link' },
];

const LINK_HOSTS: Array<[domain: string, label: string]> = [
  ['instagram.com', 'Instagram'], ['facebook.com', 'Facebook'], ['tiktok.com', 'TikTok'], ['bandcamp.com', 'Bandcamp'],
  ['threads.net', 'Threads'], ['bsky.app', 'Bluesky'], ['x.com', 'X'], ['twitter.com', 'X'],
  ['bandsintown.com', 'Bandsintown'], ['songkick.com', 'Songkick'], ['linktr.ee', 'Linktree'],
];

/** What to call a band's link: the service, or the address of a site of its own. */
export function linkLabel(rawUrl: string): string {
  const host = normalizeUrl(rawUrl)?.hostname.toLowerCase() ?? '';
  const known = LINK_HOSTS.find(([domain]) => isHostOrSubdomain(host, domain))?.[1];
  if (known) return known;
  const platform = detectPresavePlatformLabel(rawUrl);
  return platform === 'Link' ? host.replace(/^www\./, '') || rawUrl : platform;
}

/** Best-effort platform label for a presave/release link, for display purposes only. */
export function detectPresavePlatformLabel(rawUrl: string): string {
  const url = normalizeUrl(rawUrl);
  if (!url) return 'Link';
  const host = url.hostname?.toLowerCase() ?? '';
  const entry = PRESAVE_PLATFORM_HOSTS.find(({ match }) => match(host));
  return entry?.label ?? 'Link';
}

/**
 * Validates a presave link isn't an embeddable-media URL (those go through
 * parsePressKitMedia) and returns it as an absolute http(s) URL, or null if
 * it doesn't look like a real domain (e.g. plain text with no dot).
 */
export function normalizePresaveUrl(rawUrl: string): string | null {
  const url = normalizeUrl(rawUrl);
  if (!url) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname.includes('.')) return null;
  return url.toString();
}
