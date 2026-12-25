import type { Response } from 'express';
import multer from 'multer';
import { attachments } from '../db/schema.js';
import type { localStorageAdapter } from '../storage/localStorageAdapter.js';
import { sendStream } from './sendFile.js';
import { UPLOAD_FORM_LIMITS } from './uploadLimits.js';

/** Mirrors src/lib/songAttachments.ts's ATTACHMENT_MAX_SIZE_BYTES / ATTACHMENT_ACCEPTED_MIME_TYPE. */
export const ATTACHMENT_MAX_SIZE_BYTES = 20 * 1024 * 1024;
export const ATTACHMENT_ACCEPTED_MIME_TYPE = 'application/pdf';

type AttachmentRow = typeof attachments.$inferSelect;

/** multer config enforcing the PDF-only + 20MB limit before the handler even runs. */
export const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { ...UPLOAD_FORM_LIMITS, fileSize: ATTACHMENT_MAX_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== ATTACHMENT_ACCEPTED_MIME_TYPE) {
      cb(new Error('INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

/** Maps a DB row to the exact wire shape src/lib/songAttachments.ts's SongAttachment expects. */
export function attachmentToApi(row: AttachmentRow, downloadUrlBase: string) {
  const api: Record<string, unknown> = {
    id: row.id,
    name: row.name,
    downloadUrl: `${downloadUrlBase}/${row.id}/download`,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    createdAt: row.createdAt.toISOString(),
  };
  if (row.uploaderUserId) {
    api.uploader = {
      userId: row.uploaderUserId,
      displayName: row.uploaderDisplayName ?? '',
      avatar: row.uploaderAvatar ?? null,
    };
  }
  return api;
}

/**
 * The uploaded file's name as the browser meant it. Browsers send it as UTF-8, but multer reads it
 * as latin1, which turned "Sång" into "SÃ¥ng". Names that aren't valid UTF-8 are kept as they came.
 */
export function uploadedFileName(originalname: string): string {
  const bytes = Buffer.from(originalname, 'latin1');
  const utf8 = bytes.toString('utf8');
  return Buffer.from(utf8, 'utf8').equals(bytes) ? utf8 : originalname;
}

/** Sanitizes a filename for use inside a Content-Disposition header (no quotes/newlines/control chars). */
export function sanitizeFilenameForHeader(name: string): string {
  return name.replace(/[\r\n"]/g, '').trim() || 'attachment.pdf';
}

/**
 * A Content-Disposition value for downloading `name`. Header values can't hold characters outside
 * Latin-1 (Node throws on them), so the plain `filename` gets an ASCII stand-in and the real name
 * goes in `filename*` (RFC 6266), which browsers prefer.
 */
export function attachmentContentDisposition(name: string): string {
  const clean = Array.from(sanitizeFilenameForHeader(name)).filter((c) => c >= ' ' && c !== '\x7f').join('');
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_').replace(/[\\]/g, '_') || 'attachment.pdf';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/** Streams a resolved storage read result to the response with the right headers, or 404s. */
export async function streamAttachment(
  res: Response,
  storageAdapter: typeof localStorageAdapter,
  row: AttachmentRow,
): Promise<void> {
  const file = await storageAdapter.read(row.storageKey);
  if (!file) {
    res.status(404).json({ error: 'Attachment file not found.' });
    return;
  }
  res.setHeader('Content-Type', row.mimeType);
  res.setHeader('Content-Disposition', attachmentContentDisposition(row.name));
  res.setHeader('Content-Length', String(file.sizeBytes));
  sendStream(file.stream, res);
}
