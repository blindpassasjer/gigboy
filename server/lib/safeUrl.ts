/**
 * Links that members type in (a song's playback link, a press kit's video and pre-save links) end
 * up as `href`s, some of them on public pages. Only plain web links are kept: a `javascript:` or
 * `data:` URL would run script on the app's own origin when someone clicks it.
 */
export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** The value if it's an http(s) link, else null. Values without a scheme get https:// first, as the editor does. */
export function httpUrlOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (isHttpUrl(trimmed)) return trimmed;
  // "youtube.com/watch?v=…" is accepted by the editor and read as https. Anything else with a
  // scheme of its own ("javascript:…", "data:…") parses here as a URL and is rejected.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && isHttpUrl(`https://${trimmed}`)) return trimmed;
  return null;
}

/** Keeps only the http(s) links of a list (deduplicated, in order). */
export function httpUrlList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const kept: string[] = [];
  for (const entry of value) {
    const url = httpUrlOrNull(entry);
    if (url && !kept.includes(url)) kept.push(url);
  }
  return kept;
}
