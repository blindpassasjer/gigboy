type Named = { title: string; artist?: string | null };

const normalize = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();

/** The same song by title and artist: how songs are recognised across bands and in imported files. */
export function isSameSong(a: Named, b: Named): boolean {
  return normalize(a.title) === normalize(b.title) && normalize(a.artist) === normalize(b.artist);
}
