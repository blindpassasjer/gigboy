import i18n from '../i18n';
export type ImportedSongListDraft = {
  name: string;
  icon?: string;
  songs: { title: string; artist?: string | null }[];
};

function fileNameToName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.[^/.]+$/, '');
  const normalized = nameWithoutExtension.replace(/[\s_-]+/g, ' ').trim();
  return normalized || 'Imported songlist';
}

function supportsJsonImport(file: File): boolean {
  if (file.type === 'application/json') return true;
  return file.name.toLowerCase().endsWith('.json');
}

export const SONGLIST_JSON_IMPORT_ACCEPT = ['application/json', '.json'].join(',');

export async function parseImportedSongListFile(file: File): Promise<ImportedSongListDraft> {
  if (!supportsJsonImport(file)) {
    throw new Error(i18n.t('importErrors.onlyJsonSonglistExportsAreSupported'));
  }

  return parseImportedSongListJson(await file.text(), file.name);
}

/** Same as `parseImportedSongListFile`, for JSON text that's already been read (e.g. from a zip entry). */
export function parseImportedSongListJson(raw: string, fileName: string): ImportedSongListDraft {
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
    throw new Error(i18n.t('importErrors.notSonglistExport'));
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== 'gigboy.songlist') {
    throw new Error(i18n.t('importErrors.notSonglistExport'));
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
    }))
    .filter((song) => song.title.trim().length > 0);

  if (songs.length === 0) {
    throw new Error(i18n.t('importErrors.thisSonglistExportHasNoSongs'));
  }

  return { name, icon, songs };
}
