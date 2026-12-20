/**
 * Songs used to have a single `author` field, since split into `composer` and `lyricist`
 * (migration 0027 copied it into both). Old revision snapshots and trashed songs still carry
 * `author`; this maps it the same way so restoring them keeps the songwriter.
 */
export function upgradeLegacySongFields<T extends Record<string, unknown>>(data: T): T {
  if (!('author' in data)) return data;
  const { author, ...rest } = data;
  return {
    composer: author ?? null,
    lyricist: author ?? null,
    ...rest,
  } as unknown as T;
}
