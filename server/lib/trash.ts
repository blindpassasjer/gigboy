import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, lt, max } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  attachments,
  bandRiders,
  gigs,
  pressKitImages,
  pressKitShares,
  pressKits,
  setlists,
  songLists,
  songs,
  tours,
  trashItems,
  users,
} from '../db/schema.js';
import { localStorageAdapter } from '../storage/localStorageAdapter.js';
import { sanitizeSetlistBreaks } from './setlistBreaks.js';
import { isUniqueViolation } from './pgErrors.js';
import { httpUrlOrNull } from './safeUrl.js';
import { upgradeLegacySongFields } from './legacySongFields.js';
import { belongingsStorageKeys, restoreSongBelongings, type SongBelongings } from './songBelongings.js';

/** Matches TrashListItem['itemType'] in src/components/TrashView.tsx, minus the not-built-in-self-host variants. */
export type TrashItemType =
  | 'song'
  | 'songlist'
  | 'setlist'
  | 'gig'
  | 'tour'
  | 'technicalRider'
  | 'attachment'
  | 'pressKit'
  | 'pressKitImage';

export const TRASH_RETENTION_DAYS = 30;

export interface TrashScope {
  bandId: string;
}

type TrashRow = typeof trashItems.$inferSelect;

/** Snapshots a just-deleted resource into `trash_items`. Call before deleting the live row. */
export async function insertTrashItem(scope: TrashScope, itemType: TrashItemType, payload: unknown): Promise<void> {
  const deletedAt = new Date();
  const purgeAt = new Date(deletedAt.getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(trashItems).values({
    id: randomUUID(),
    bandId: scope.bandId,
    itemType,
    payload,
    deletedAt,
    purgeAt,
  });
}

/** Derives the display name TrashListItem expects from a trash row's stored payload. */
export function nameForTrashPayload(itemType: string, payload: unknown): string {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (itemType === 'song') return typeof p.title === 'string' ? p.title : 'Untitled song';
  if (itemType === 'attachment') {
    const attachment = (p.attachment ?? {}) as Record<string, unknown>;
    return typeof attachment.name === 'string' ? attachment.name : 'Attachment';
  }
  if (itemType === 'gig') return typeof p.title === 'string' ? p.title : 'Untitled gig';
  if (itemType === 'tour') return typeof p.name === 'string' ? p.name : 'Untitled tour';
  if (itemType === 'pressKit') return typeof p.name === 'string' ? p.name : 'Untitled press kit';
  if (itemType === 'pressKitImage') return typeof p.title === 'string' ? p.title : 'Untitled image';
  return typeof p.name === 'string' ? p.name : 'Untitled';
}

/** Maps a `trash_items` row to the wire shape TrashListItem (src/components/TrashView.tsx) expects. */
export function trashRowToListItem(row: TrashRow) {
  return {
    trashId: row.id,
    itemType: row.itemType as TrashItemType,
    name: nameForTrashPayload(row.itemType, row.payload),
    deletedAt: row.deletedAt.toISOString(),
    purgeAt: row.purgeAt.toISOString(),
  };
}

/** The stored files that only a trashed item still refers to. */
export function trashStorageKeys(row: Pick<TrashRow, 'itemType' | 'payload'>): string[] {
  const payload = (row.payload ?? {}) as { storageKey?: string; thumbStorageKey?: string; belongings?: SongBelongings };
  if (row.itemType === 'song') return belongingsStorageKeys(payload.belongings);
  if (row.itemType !== 'attachment' && row.itemType !== 'pressKitImage') return [];
  return [payload.storageKey, payload.thumbStorageKey].filter((key): key is string => Boolean(key));
}

/** Permanently deletes one trash row, along with the files it kept. */
export async function permanentlyDeleteTrashRow(row: TrashRow): Promise<void> {
  await Promise.all(trashStorageKeys(row).map((key) => localStorageAdapter.delete(key)));
  await db.delete(trashItems).where(eq(trashItems.id, row.id));
}

/** Sweeps (permanently deletes) every expired trash row scoped to `bandId`. Call at the top of the band `GET /trash`. */
export async function sweepExpiredBandTrash(bandId: string): Promise<void> {
  const now = new Date();
  const expired = await db
    .select()
    .from(trashItems)
    .where(and(eq(trashItems.bandId, bandId), lt(trashItems.purgeAt, now)));
  for (const row of expired) {
    await permanentlyDeleteTrashRow(row);
  }
}

async function nextSortOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  whereCond: any,
): Promise<number> {
  const [row] = await db.select({ value: max(table.sortOrder) }).from(table).where(whereCond);
  return typeof row?.value === 'number' ? row.value + 1 : 0;
}

/** `id` if the band still has that row, else null, so a restored link to it can't break the foreign key. */
async function stillInBand(
  table: typeof tours | typeof setlists | typeof pressKits | typeof bandRiders,
  id: unknown,
  bandId: string,
): Promise<string | null> {
  if (typeof id !== 'string') return null;
  const [found] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, id), eq(table.bandId, bandId)))
    .limit(1);
  return found?.id ?? null;
}

type GigLink = 'tourId' | 'setlistId' | 'pressKitId' | 'riderId';

/** The gigs something is attached to. Deleting it takes it off them, so its trash row remembers them. */
export async function gigsWith(link: GigLink, id: string): Promise<{ linkedGigIds: string[] }> {
  const rows = await db.select({ id: gigs.id }).from(gigs).where(eq(gigs[link], id));
  return { linkedGigIds: rows.map((row) => row.id) };
}

/** Attaches a restored item to its gigs again, except those that have been given another one since. */
async function attachToGigsAgain(link: GigLink, payload: Record<string, unknown>, bandId: string): Promise<void> {
  const ids = Array.isArray(payload.linkedGigIds) ? payload.linkedGigIds.filter((id): id is string => typeof id === 'string') : [];
  if (ids.length === 0 || typeof payload.id !== 'string') return;
  await db
    .update(gigs)
    .set({ [link]: payload.id })
    .where(and(eq(gigs.bandId, bandId), inArray(gigs.id, ids), isNull(gigs[link])));
}

/** `userId` if that account still exists, else null (the person may have left the server since). */
async function stillAUser(userId: unknown): Promise<string | null> {
  if (typeof userId !== 'string') return null;
  const [found] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  return found?.id ?? null;
}

export type RestoreResult = { ok: true } | { ok: false; status: number; error: string };


/**
 * Re-inserts a trashed row into its live table from `row.payload`, appending to the end of its
 * scope's sort order (after the highest one; deleting leaves gaps). Does NOT delete the trash row itself;
 * callers do that once this returns ok so a failed restore leaves the trash row intact.
 */
export async function restoreTrashRow(row: TrashRow): Promise<RestoreResult> {
  const payload = row.payload as Record<string, unknown>;

  try {
    return await restoreTrashRowUnchecked(row, payload);
  } catch (err) {
    // The item's original id may already be back in use (a double-restore, or an id that was
    // reissued elsewhere) — surface that as a normal restore failure instead of a 500.
    if (isUniqueViolation(err)) {
      return { ok: false, status: 409, error: 'This item already exists — it may already have been restored.' };
    }
    throw err;
  }
}

async function restoreTrashRowUnchecked(row: TrashRow, payload: Record<string, unknown>): Promise<RestoreResult> {
  switch (row.itemType) {
    case 'song': {
      const song = upgradeLegacySongFields(payload);
      const whereCond = eq(songs.bandId, row.bandId!);
      const sortOrder = await nextSortOrder(songs, whereCond);
      await db.transaction(async (tx) => {
        await tx.insert(songs).values({
          id: (payload.id as string) ?? randomUUID(),
          bandId: row.bandId!,
          title: (payload.title as string) ?? '',
          artist: (payload.artist as string | undefined) ?? null,
          composer: (song.composer as string | undefined) ?? null,
          lyricist: (song.lyricist as string | undefined) ?? null,
          playbackUrl: httpUrlOrNull(payload.playbackUrl),
          language: (payload.language as string) ?? 'en',
          secondaryLanguages: (payload.secondaryLanguages as string[] | undefined) ?? null,
          tags: (payload.tags as string[] | undefined) ?? null,
          chordpro: (payload.chordpro as string) ?? '',
          capo: (payload.capo as number | undefined) ?? null,
          key: (payload.key as string | undefined) ?? null,
          preferredTranspose: (payload.preferredTranspose as number | undefined) ?? null,
          tempo: (payload.tempo as number | undefined) ?? null,
          timeSignature: (payload.timeSignature as string | undefined) ?? null,
          feel: (payload.feel as string | undefined) ?? null,
          date: (payload.date as string | undefined) ?? null,
          durationSeconds: (payload.durationSeconds as number | undefined) ?? null,
          scrollSeconds: (payload.scrollSeconds as number | undefined) ?? null,
          sortOrder,
          createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
          updatedAt: new Date(),
        });
        await restoreSongBelongings(tx, (payload.belongings as SongBelongings | undefined) ?? {});
      });
      return { ok: true };
    }
    case 'songlist': {
      const whereCond = eq(songLists.bandId, row.bandId!);
      const sortOrder = await nextSortOrder(songLists, whereCond);
      await db.insert(songLists).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId!,
        name: (payload.name as string) ?? '',
        songIds: Array.isArray(payload.songIds) ? (payload.songIds as string[]) : [],
        folderId: (payload.folderId as string | undefined) ?? null,
        icon: (payload.icon as string | undefined) ?? null,
        sortOrder,
      });
      return { ok: true };
    }
    case 'setlist': {
      const whereCond = eq(setlists.bandId, row.bandId!);
      const sortOrder = await nextSortOrder(setlists, whereCond);
      await db.insert(setlists).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId!,
        name: (payload.name as string) ?? '',
        icon: (payload.icon as string | undefined) ?? null,
        songIds: Array.isArray(payload.songIds) ? (payload.songIds as string[]) : [],
        songNotes: (payload.songNotes as Record<string, string> | undefined) ?? null,
        breaks: sanitizeSetlistBreaks(payload.breaks),
        sortOrder,
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        updatedAt: new Date(),
      });
      await attachToGigsAgain('setlistId', payload, row.bandId!);
      return { ok: true };
    }
    case 'tour': {
      const whereCond = eq(tours.bandId, row.bandId!);
      const sortOrder = await nextSortOrder(tours, whereCond);
      await db.insert(tours).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId!,
        name: (payload.name as string) ?? '',
        icon: (payload.icon as string | undefined) ?? null,
        sortOrder,
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        updatedAt: new Date(),
      });
      await attachToGigsAgain('tourId', payload, row.bandId!);
      return { ok: true };
    }
    case 'gig': {
      await db.insert(gigs).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId!,
        // Any of these may have been deleted since; the gig then comes back without it.
        tourId: await stillInBand(tours, payload.tourId, row.bandId!),
        kind: payload.kind === 'rehearsal' ? 'rehearsal' : 'gig',
        // Loose ids; a song or list deleted since is simply skipped when shown.
        songIds: Array.isArray(payload.songIds) ? (payload.songIds as string[]) : null,
        songListIds: Array.isArray(payload.songListIds) ? (payload.songListIds as string[]) : null,
        title: (payload.title as string) ?? '',
        startsAt: new Date(payload.startsAt as string),
        endsAt: payload.endsAt ? new Date(payload.endsAt as string) : null,
        getInAt: payload.getInAt ? new Date(payload.getInAt as string) : null,
        soundCheckAt: payload.soundCheckAt ? new Date(payload.soundCheckAt as string) : null,
        timezone: (payload.timezone as string | undefined) ?? null,
        venue: (payload.venue as string | undefined) ?? null,
        address: (payload.address as string | undefined) ?? null,
        contactName: (payload.contactName as string | undefined) ?? null,
        contactPhone: (payload.contactPhone as string | undefined) ?? null,
        contactEmail: (payload.contactEmail as string | undefined) ?? null,
        notes: (payload.notes as string | undefined) ?? null,
        setlistId: await stillInBand(setlists, payload.setlistId, row.bandId!),
        pressKitId: await stillInBand(pressKits, payload.pressKitId, row.bandId!),
        riderId: await stillInBand(bandRiders, payload.riderId, row.bandId!),
        status: (payload.status as string) ?? 'confirmed',
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        updatedAt: new Date(),
      });
      return { ok: true };
    }
    case 'technicalRider': {
      if (!row.bandId) {
        return { ok: false, status: 500, error: 'Riders can only be restored within a band.' };
      }
      const sortOrder = await nextSortOrder(bandRiders, eq(bandRiders.bandId, row.bandId));
      await db.insert(bandRiders).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId,
        name: (payload.name as string) ?? '',
        icon: (payload.icon as string | undefined) ?? null,
        hospitalityNotes: (payload.hospitalityNotes as string | undefined) ?? null,
        logisticsNotes: (payload.logisticsNotes as string | undefined) ?? null,
        contactName: (payload.contactName as string | undefined) ?? null,
        contactPhone: (payload.contactPhone as string | undefined) ?? null,
        contactEmail: (payload.contactEmail as string | undefined) ?? null,
        items: Array.isArray(payload.items) ? (payload.items as unknown[]) : [],
        drawingLayers: Array.isArray(payload.drawingLayers) ? (payload.drawingLayers as unknown[]) : [],
        publicShareEnabled: Boolean(payload.publicShareEnabled),
        // Deleted before links had an id of their own: the link was the rider's id.
        publicShareId: payload.publicShareEnabled ? ((payload.publicShareId ?? payload.id) as string) : null,
        sortOrder,
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        updatedAt: new Date(),
      });
      await attachToGigsAgain('riderId', payload, row.bandId!);
      return { ok: true };
    }
    case 'attachment': {
      const attachmentPayload = payload as {
        attachment?: {
          id?: string;
          name?: string;
          sizeBytes?: number;
          mimeType?: string;
          createdAt?: string;
          uploader?: { userId?: string; displayName?: string; avatar?: string | null };
        };
        songId?: string;
        storageKey?: string;
      };
      const songId = attachmentPayload.songId;
      if (!songId) {
        return { ok: false, status: 500, error: 'Trashed attachment is missing its parent song reference.' };
      }
      const parentSong = await db
        .select({ id: songs.id })
        .from(songs)
        .where(and(eq(songs.id, songId), eq(songs.bandId, row.bandId!)))
        .limit(1);
      if (!parentSong[0]) {
        return {
          ok: false,
          status: 409,
          error: 'The song this attachment belonged to no longer exists, so it cannot be restored.',
        };
      }
      const a = attachmentPayload.attachment ?? {};
      await db.insert(attachments).values({
        id: a.id ?? randomUUID(),
        songId,
        name: a.name ?? 'attachment.pdf',
        storageKey: attachmentPayload.storageKey ?? '',
        sizeBytes: a.sizeBytes ?? 0,
        mimeType: a.mimeType ?? 'application/pdf',
        createdAt: a.createdAt ? new Date(a.createdAt) : new Date(),
        uploaderUserId: await stillAUser(a.uploader?.userId),
        uploaderDisplayName: a.uploader?.displayName ?? null,
        uploaderAvatar: a.uploader?.avatar ?? null,
      });
      return { ok: true };
    }
    case 'pressKit': {
      if (!row.bandId) {
        return { ok: false, status: 500, error: 'Press kits can only be restored within a band.' };
      }
      await db.insert(pressKits).values({
        id: (payload.id as string) ?? randomUUID(),
        bandId: row.bandId,
        name: (payload.name as string) ?? '',
        icon: (payload.icon as string | undefined) ?? null,
        richText: (payload.richText as string | undefined) ?? '',
        imageIds: Array.isArray(payload.imageIds) ? (payload.imageIds as string[]) : [],
        videoUrls: Array.isArray(payload.videoUrls) ? (payload.videoUrls as string[]) : [],
        selectedVideoUrls: Array.isArray(payload.selectedVideoUrls) ? (payload.selectedVideoUrls as string[]) : [],
        presaveReleaseName: (payload.presaveReleaseName as string | undefined) ?? null,
        presaveReleaseDate: (payload.presaveReleaseDate as string | undefined) ?? null,
        presaveUrls: Array.isArray(payload.presaveUrls) ? (payload.presaveUrls as string[]) : [],
        selectedPresaveUrls: Array.isArray(payload.selectedPresaveUrls)
          ? (payload.selectedPresaveUrls as string[])
          : [],
        // Gigs may have been deleted since; the ids are just a filter, not an FK.
        gigIds: Array.isArray(payload.gigIds) ? (payload.gigIds as string[]) : [],
        tagline: (payload.tagline as string | undefined) ?? null,
        contactName: (payload.contactName as string | undefined) ?? null,
        contactPhone: (payload.contactPhone as string | undefined) ?? null,
        contactEmail: (payload.contactEmail as string | undefined) ?? null,
        links: Array.isArray(payload.links) ? (payload.links as string[]) : [],
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        createdBy: await stillAUser(payload.createdBy),
      });
      for (const share of Array.isArray(payload.shares) ? (payload.shares as { token?: unknown; createdBy?: unknown }[]) : []) {
        if (typeof share?.token !== 'string') continue;
        await db.insert(pressKitShares).values({
          token: share.token,
          bandId: row.bandId,
          kitId: payload.id as string,
          createdBy: await stillAUser(share.createdBy),
        });
      }
      await attachToGigsAgain('pressKitId', payload, row.bandId!);
      return { ok: true };
    }
    case 'pressKitImage': {
      if (!row.bandId) {
        return { ok: false, status: 500, error: 'Press kit images can only be restored within a band.' };
      }
      const imageId = (payload.id as string) ?? randomUUID();
      await db.insert(pressKitImages).values({
        id: imageId,
        bandId: row.bandId,
        title: (payload.title as string) ?? 'Untitled image',
        storageKey: (payload.storageKey as string) ?? '',
        thumbStorageKey: (payload.thumbStorageKey as string) ?? '',
        mimeType: (payload.mimeType as string) ?? 'application/octet-stream',
        sizeBytes: (payload.sizeBytes as number) ?? 0,
        thumbSizeBytes: (payload.thumbSizeBytes as number) ?? 0,
        createdAt: payload.createdAt ? new Date(payload.createdAt as string) : new Date(),
        createdBy: await stillAUser(payload.createdBy),
      });

      const linkedPressKitIds = Array.isArray(payload.linkedPressKitIds)
        ? (payload.linkedPressKitIds as string[])
        : [];
      for (const kitId of linkedPressKitIds) {
        const kitRows = await db.select().from(pressKits).where(eq(pressKits.id, kitId)).limit(1);
        const kit = kitRows[0];
        if (!kit) continue; // linked kit was itself deleted in the meantime; skip silently
        const currentImageIds = Array.isArray(kit.imageIds) ? kit.imageIds : [];
        if (!currentImageIds.includes(imageId)) {
          await db
            .update(pressKits)
            .set({ imageIds: [...currentImageIds, imageId] })
            .where(eq(pressKits.id, kitId));
        }
      }
      return { ok: true };
    }
    default:
      return { ok: false, status: 500, error: `Unsupported trash item type: ${row.itemType}` };
  }
}
