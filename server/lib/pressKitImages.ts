import type { Response } from 'express';
import multer from 'multer';
import type { pressKitImages } from '../db/schema.js';
import type { localStorageAdapter } from '../storage/localStorageAdapter.js';
import { withoutLocation } from './photoLocation.js';
import { sendStream } from './sendFile.js';
import { UPLOAD_FORM_LIMITS } from './uploadLimits.js';
import { removeNullish } from './serialize.js';

/** Client generates the thumbnail (see src/utils/imageThumbnail.ts's createWebpThumbnail) — no server-side resizing. */
export const PRESS_KIT_IMAGE_MAX_SIZE_BYTES = 10 * 1024 * 1024;
export const PRESS_KIT_IMAGE_ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const PRESS_KIT_IMAGE_THUMB_MIME_TYPE = 'image/webp';
/** Safari can't encode WebP from a canvas and falls back to PNG, so thumbnails may also be PNG or JPEG. */
export const PRESS_KIT_IMAGE_THUMB_ACCEPTED_MIME_TYPES = ['image/webp', 'image/png', 'image/jpeg'];

/** Mime type of a stored thumbnail, derived from its storage key's extension (legacy keys are .webp). */
export function thumbMimeTypeForStorageKey(storageKey: string): string {
  if (storageKey.endsWith('.png')) return 'image/png';
  if (storageKey.endsWith('.jpg')) return 'image/jpeg';
  return PRESS_KIT_IMAGE_THUMB_MIME_TYPE;
}

type PressKitImageRow = typeof pressKitImages.$inferSelect;

/** multer config: two fields (`file` + `thumb`), memory storage, mime-type validated per field below. */
export const pressKitImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { ...UPLOAD_FORM_LIMITS, fileSize: PRESS_KIT_IMAGE_MAX_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'file') {
      if (!PRESS_KIT_IMAGE_ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
        cb(new Error('INVALID_FILE_TYPE'));
        return;
      }
    } else if (file.fieldname === 'thumb') {
      if (!PRESS_KIT_IMAGE_THUMB_ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
        cb(new Error('INVALID_THUMB_TYPE'));
        return;
      }
    }
    cb(null, true);
  },
}).fields([
  { name: 'file', maxCount: 1 },
  { name: 'thumb', maxCount: 1 },
]);

/** Extension to use for a full-image storage key, derived from its (already-validated) mime type. */
export function extensionForImageMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'bin';
  }
}

/** Maps a DB row to the exact wire shape `PressKitImage` (src/lib/dataClient/types.ts) expects. */
export function pressKitImageToApi(row: PressKitImageRow, urlBase: string) {
  return removeNullish({
    id: row.id,
    title: row.title,
    url: `${urlBase}/${row.id}/download`,
    thumbUrl: `${urlBase}/${row.id}/thumb`,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    thumbSizeBytes: row.thumbSizeBytes,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy ?? undefined,
  });
}

/**
 * Sends a stored image to someone outside the band, without the place it was taken. New uploads are
 * stored without it (see routes/bandPressKitImages.ts), but older ones still have it.
 */
export async function sendPublicImage(
  res: Response,
  storageAdapter: typeof localStorageAdapter,
  storageKey: string,
  mimeType: string,
): Promise<void> {
  const file = await storageAdapter.read(storageKey);
  if (!file) {
    res.status(404).json({ error: 'Image file not found.' });
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of file.stream) chunks.push(chunk as Buffer);
  res.set({ 'Content-Type': mimeType, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' });
  res.send(withoutLocation(Buffer.concat(chunks)));
}

/** Streams a stored press-kit image (full or thumb) to the response, or 404s. */
export async function streamPressKitImageFile(
  res: Response,
  storageAdapter: typeof localStorageAdapter,
  storageKey: string,
  mimeType: string,
): Promise<void> {
  const file = await storageAdapter.read(storageKey);
  if (!file) {
    res.status(404).json({ error: 'Image file not found.' });
    return;
  }
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', String(file.sizeBytes));
  sendStream(file.stream, res);
}
