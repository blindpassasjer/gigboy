import i18n from '../i18n';
export type ImportedPressKitImageRef = { title: string; filename: string };

export type ImportedPressKitDraft = {
  name: string;
  icon?: string;
  richText: string;
  images: ImportedPressKitImageRef[];
  videoUrls: string[];
  selectedVideoUrls: string[];
  presaveReleaseName?: string;
  presaveReleaseDate?: string;
  presaveUrls: string[];
  selectedPresaveUrls: string[];
  tagline?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  links: string[];
  /** Gigs the kit lists as dates, by title and start (gig ids don't carry across installs). */
  listedGigs: { title: string; startsAt: string }[];
};

function fileNameToName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.[^/.]+$/, '');
  const normalized = nameWithoutExtension.replace(/[\s_-]+/g, ' ').trim();
  return normalized || 'Imported press kit';
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/** Finds the kit.json among a multi-file selection (the rest are candidate image attachments). */
export function findPressKitJsonFile(files: File[]): File | null {
  return files.find((file) => file.name.toLowerCase().endsWith('.json')) ?? null;
}

export async function parseImportedPressKitFile(file: File): Promise<ImportedPressKitDraft> {
  return parseImportedPressKitJson(await file.text(), file.name);
}

/** Same as `parseImportedPressKitFile`, for JSON text that's already been read (e.g. from a zip entry). */
export function parseImportedPressKitJson(raw: string, fileName: string): ImportedPressKitDraft {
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
    throw new Error(i18n.t('importErrors.notPressKitExport'));
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== 'gigboy.pressKit') {
    throw new Error(i18n.t('importErrors.notPressKitExport'));
  }

  const fallbackName = fileNameToName(fileName);
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : fallbackName;

  const rawImages = Array.isArray(record.images) ? record.images : [];
  const images = rawImages
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .map((entry) => ({
      title: typeof entry.title === 'string' ? entry.title : '',
      filename: typeof entry.filename === 'string' ? entry.filename : '',
    }))
    .filter((image) => image.title.trim().length > 0 && image.filename.trim().length > 0);

  return {
    name,
    icon: typeof record.icon === 'string' ? record.icon : undefined,
    richText: typeof record.richText === 'string' ? record.richText : '',
    images,
    videoUrls: stringArray(record.videoUrls),
    selectedVideoUrls: stringArray(record.selectedVideoUrls),
    presaveReleaseName: typeof record.presaveReleaseName === 'string' ? record.presaveReleaseName : undefined,
    presaveReleaseDate: typeof record.presaveReleaseDate === 'string' ? record.presaveReleaseDate : undefined,
    presaveUrls: stringArray(record.presaveUrls),
    selectedPresaveUrls: stringArray(record.selectedPresaveUrls),
    tagline: text(record.tagline),
    contactName: text(record.contactName),
    contactPhone: text(record.contactPhone),
    contactEmail: text(record.contactEmail),
    links: stringArray(record.links),
    listedGigs: (Array.isArray(record.listedGigs) ? record.listedGigs : [])
      .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
      .filter((entry) => typeof entry.title === 'string' && typeof entry.startsAt === 'string')
      .map((entry) => ({ title: entry.title as string, startsAt: entry.startsAt as string })),
  };
}
