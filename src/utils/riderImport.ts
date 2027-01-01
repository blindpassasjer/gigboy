import i18n from '../i18n';
import type { StageplotItem } from '../types';

export type ImportedRiderDraft = {
  name: string;
  icon?: string;
  hospitalityNotes?: string;
  logisticsNotes?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  items?: StageplotItem[];
  drawingLayers?: unknown[];
};

function fileNameToName(fileName: string): string {
  const nameWithoutExtension = fileName.replace(/\.[^/.]+$/, '');
  const normalized = nameWithoutExtension.replace(/[\s_-]+/g, ' ').trim();
  return normalized || 'Imported rider';
}

function supportsJsonImport(file: File): boolean {
  if (file.type === 'application/json') return true;
  return file.name.toLowerCase().endsWith('.json');
}

export const RIDER_JSON_IMPORT_ACCEPT = ['application/json', '.json'].join(',');

export async function parseImportedRiderFile(file: File): Promise<ImportedRiderDraft> {
  if (!supportsJsonImport(file)) {
    throw new Error(i18n.t('importErrors.onlyJsonTechnicalRiderExportsAre'));
  }

  return parseImportedRiderJson(await file.text(), file.name);
}

/** Same as `parseImportedRiderFile`, for JSON text that's already been read (e.g. from a zip entry). */
export function parseImportedRiderJson(raw: string, fileName: string): ImportedRiderDraft {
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
    throw new Error(i18n.t('importErrors.notRiderExport'));
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== 'gigboy.technicalRider') {
    throw new Error(i18n.t('importErrors.notRiderExport'));
  }

  const fallbackName = fileNameToName(fileName);
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : fallbackName;

  return {
    name,
    icon: typeof record.icon === 'string' ? record.icon : undefined,
    hospitalityNotes: typeof record.hospitalityNotes === 'string' ? record.hospitalityNotes : undefined,
    logisticsNotes: typeof record.logisticsNotes === 'string' ? record.logisticsNotes : undefined,
    contactName: typeof record.contactName === 'string' ? record.contactName : undefined,
    contactPhone: typeof record.contactPhone === 'string' ? record.contactPhone : undefined,
    contactEmail: typeof record.contactEmail === 'string' ? record.contactEmail : undefined,
    items: Array.isArray(record.items) ? (record.items as StageplotItem[]) : undefined,
    drawingLayers: Array.isArray(record.drawingLayers) ? record.drawingLayers : undefined,
  };
}
