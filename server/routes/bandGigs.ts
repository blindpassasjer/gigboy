import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bandRiders, gigs, pressKits, setlists, songLists, songs, tours } from '../db/schema.js';
import { buildBandCrudRouter } from './bandResources.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandEditor } from '../middleware/bandAccess.js';
import { removeNullish } from '../lib/serialize.js';

type GigRow = typeof gigs.$inferSelect;

const STATUSES = ['confirmed', 'tentative', 'cancelled'] as const;
const KINDS = ['gig', 'rehearsal'] as const;

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function optionalDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toApi(row: GigRow) {
  return removeNullish({
    id: row.id,
    kind: row.kind,
    title: row.title,
    songIds: row.songIds?.length ? row.songIds : undefined,
    songListIds: row.songListIds?.length ? row.songListIds : undefined,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString(),
    getInAt: row.getInAt?.toISOString(),
    soundCheckAt: row.soundCheckAt?.toISOString(),
    timezone: row.timezone,
    venue: row.venue,
    address: row.address,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    notes: row.notes,
    tourId: row.tourId,
    setlistId: row.setlistId,
    pressKitId: row.pressKitId,
    riderId: row.riderId,
    status: row.status,
    createdAt: row.createdAt?.toISOString(),
    updatedAt: row.updatedAt?.toISOString(),
  });
}

function fromBody(body: Record<string, unknown>, id: string, bandId: string) {
  const status = STATUSES.find((s) => s === body.status) ?? 'confirmed';
  const kind = KINDS.find((k) => k === body.kind) ?? 'gig';
  const rehearsal = kind === 'rehearsal';
  return {
    id,
    bandId,
    kind,
    // Already narrowed to this band's songs and song lists by validateGigBody.
    songIds: Array.isArray(body.songIds) && body.songIds.length > 0 ? (body.songIds as string[]) : null,
    songListIds: Array.isArray(body.songListIds) && body.songListIds.length > 0 ? (body.songListIds as string[]) : null,
    title: typeof body.title === 'string' ? body.title : '',
    // Validated non-null by validateGigBody; the fallback only satisfies the type.
    startsAt: optionalDate(body.startsAt) ?? new Date(),
    endsAt: optionalDate(body.endsAt),
    // Show-only fields: a rehearsal has no get-in, sound check, venue contact, rider or press kit.
    getInAt: rehearsal ? null : optionalDate(body.getInAt),
    soundCheckAt: rehearsal ? null : optionalDate(body.soundCheckAt),
    timezone: optionalString(body.timezone),
    venue: optionalString(body.venue),
    address: optionalString(body.address),
    contactName: rehearsal ? null : optionalString(body.contactName),
    contactPhone: rehearsal ? null : optionalString(body.contactPhone),
    contactEmail: rehearsal ? null : optionalString(body.contactEmail),
    notes: optionalString(body.notes),
    tourId: optionalString(body.tourId),
    setlistId: optionalString(body.setlistId),
    pressKitId: rehearsal ? null : optionalString(body.pressKitId),
    riderId: rehearsal ? null : optionalString(body.riderId),
    status,
    updatedAt: new Date(),
  };
}

const crudRouter = buildBandCrudRouter({
  table: gigs,
  idColumn: gigs.id,
  bandIdColumn: gigs.bandId,
  resourceKey: 'gig',
  pluralKey: 'gigs',
  itemType: 'gig',
  toApi,
  fromBody,
});

/**
 * The FKs only guarantee the attached rows exist, not that they belong to this band — without this
 * check an editor could attach (and so expose via the gig) another band's tour/setlist/kit/rider by id.
 */
async function attachmentsBelongToBand(
  bandId: string,
  body: Record<string, unknown>,
): Promise<string | null> {
  const checks = [
    { key: 'tourId', table: tours, idCol: tours.id, bandCol: tours.bandId, label: 'Tour' },
    { key: 'setlistId', table: setlists, idCol: setlists.id, bandCol: setlists.bandId, label: 'Setlist' },
    { key: 'pressKitId', table: pressKits, idCol: pressKits.id, bandCol: pressKits.bandId, label: 'Press kit' },
    { key: 'riderId', table: bandRiders, idCol: bandRiders.id, bandCol: bandRiders.bandId, label: 'Technical rider' },
  ] as const;
  for (const { key, table, idCol, bandCol, label } of checks) {
    const id = optionalString(body[key]);
    if (!id) continue;
    const rows = await db.select({ id: idCol }).from(table).where(and(eq(idCol, id), eq(bandCol, bandId))).limit(1);
    if (!rows[0]) return `${label} not found in this band.`;
  }
  return null;
}

/**
 * Attached songs or song lists, deduplicated and narrowed to this band's own — the ids aren't FKs, so
 * this is what keeps another band's titles from leaking through a gig.
 */
async function ownIds(
  table: typeof songs | typeof songLists,
  bandId: string,
  value: unknown,
): Promise<string[]> {
  if (!Array.isArray(value)) return [];
  const requested = [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (requested.length === 0) return [];
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.bandId, bandId), inArray(table.id, requested)));
  const owned = new Set(rows.map((r) => r.id));
  return requested.filter((id) => owned.has(id));
}

/** Rejects bad gig bodies before the CRUD handlers run (their fromBody() would otherwise paper over them). */
async function validateGigBody(req: Request, res: Response, next: NextFunction) {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.title !== 'string' || !body.title.trim()) {
      res.status(400).json({ error: 'title is required.' });
      return;
    }
    const startsAt = optionalDate(body.startsAt);
    if (startsAt === null) {
      res.status(400).json({ error: 'startsAt must be a valid date.' });
      return;
    }
    const endsAt = optionalDate(body.endsAt);
    if (endsAt !== null && endsAt.getTime() <= startsAt.getTime()) {
      res.status(400).json({ error: 'endsAt must be after startsAt.' });
      return;
    }
    if (body.kind !== undefined && !KINDS.some((k) => k === body.kind)) {
      res.status(400).json({ error: 'kind must be gig or rehearsal.' });
      return;
    }
    const error = await attachmentsBelongToBand(req.params.bandId, body);
    if (error) {
      res.status(400).json({ error });
      return;
    }
    body.songIds = await ownIds(songs, req.params.bandId, body.songIds);
    body.songListIds = await ownIds(songLists, req.params.bandId, body.songListIds);
    next();
  } catch (err) {
    console.error('Failed to validate gig:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}

// Auth and the editor check come first, so a non-member can't use the validation errors to probe which
// setlist/tour/kit/rider ids exist in someone else's band.
export const bandGigsRouter = Router({ mergeParams: true });
bandGigsRouter.use(requireAuth);
bandGigsRouter.post('/', requireBandEditor, validateGigBody);
bandGigsRouter.put('/:id', requireBandEditor, validateGigBody);
bandGigsRouter.use(crudRouter);
