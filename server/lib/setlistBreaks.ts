/** Mirrors src/lib/setlistBreaks.ts: breaks sit in song_ids as `break:<id>` entries. */
const BREAK_ID_PREFIX = 'break:';
const MAX_MINUTES = 600;
const MAX_LABEL_LENGTH = 60;

export type SetlistBreaks = Record<string, { label?: string; minutes?: number }>;

/** Keeps only well-formed break entries; null when there are none. */
export function sanitizeSetlistBreaks(value: unknown): SetlistBreaks | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result: SetlistBreaks = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!id.startsWith(BREAK_ID_PREFIX) || id.length > 100 || !raw || typeof raw !== 'object') continue;
    const { label, minutes } = raw as { label?: unknown; minutes?: unknown };
    const entry: { label?: string; minutes?: number } = {};
    if (typeof label === 'string' && label.trim()) entry.label = label.trim().slice(0, MAX_LABEL_LENGTH);
    if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) {
      entry.minutes = Math.min(Math.round(minutes), MAX_MINUTES);
    }
    result[id] = entry;
  }
  return Object.keys(result).length > 0 ? result : null;
}
