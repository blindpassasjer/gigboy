import i18n from '../i18n';
export type ImportedSetlistDraft = {
  name: string;
  icon?: string;
  songs: { title: string; artist?: string | null; note?: string }[];
  /** Breaks between sets; `afterSongs` counts the songs that come before each one. */
  breaks?: { afterSongs: number; label?: string; minutes?: number }[];
};

function fileNameToName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.[^/.]+$/, '');
  const normalized = nameWithoutExtension.replace(/[\s_-]+/g, ' ').trim();
  return normalized || 'Imported setlist';
}

function supportsJsonImport(file: File): boolean {
  if (file.type === 'application/json') return true;
  return file.name.toLowerCase().endsWith('.json');
}

export const SETLIST_JSON_IMPORT_ACCEPT = ['application/json', '.json'].join(',');

export async function parseImportedSetlistFile(file: File): Promise<ImportedSetlistDraft> {
  if (!supportsJsonImport(file)) {
    throw new Error(i18n.t('importErrors.onlyJsonSetlistExportsAreSupported'));
  }

  return parseImportedSetlistJson(await file.text(), file.name);
}

/** Same as `parseImportedSetlistFile`, for JSON text that's already been read (e.g. from a zip entry). */
export function parseImportedSetlistJson(raw: string, fileName: string): ImportedSetlistDraft {
  if (!raw.trim()) {
    throw new Error(i18n.t('importErrors.emptyFile'));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(i18n.t('importErrors.invalidJson'));
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(i18n.t('importErrors.notSetlistExport'));
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== 'gigboy.setlist') {
    throw new Error(i18n.t('importErrors.notSetlistExport'));
  }

  const fallbackName = fileNameToName(fileName);
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : fallbackName;
  const icon = typeof record.icon === 'string' ? record.icon : undefined;

  const rawSongs = Array.isArray(record.songs) ? record.songs : [];
  const songs = rawSongs
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .map((entry) => ({
      title: typeof entry.title === 'string' ? entry.title : '',
      artist: typeof entry.artist === 'string' ? entry.artist : null,
      note: typeof entry.note === 'string' ? entry.note : undefined,
    }))
    .filter((song) => song.title.trim().length > 0);

  if (songs.length === 0) {
    throw new Error(i18n.t('importErrors.thisSetlistExportHasNoSongs'));
  }

  const breaks = (Array.isArray(record.breaks) ? record.breaks : [])
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .filter((entry) => typeof entry.afterSongs === 'number' && Number.isFinite(entry.afterSongs))
    .map((entry) => ({
      afterSongs: Math.max(0, Math.floor(entry.afterSongs as number)),
      ...(typeof entry.label === 'string' && entry.label.trim() ? { label: entry.label } : {}),
      ...(typeof entry.minutes === 'number' && Number.isFinite(entry.minutes) ? { minutes: entry.minutes } : {}),
    }));

  return { name, icon, songs, ...(breaks.length > 0 ? { breaks } : {}) };
}
