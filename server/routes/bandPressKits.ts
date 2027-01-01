import { Router } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { gigs, pressKitShares, pressKits } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandEditor, requireBandMember } from '../middleware/bandAccess.js';
import { removeNullish } from '../lib/serialize.js';
import { gigsWith, insertTrashItem } from '../lib/trash.js';
import { httpUrlList } from '../lib/safeUrl.js';
import { mergeRichText } from '../lib/mergeRichText.js';

type PressKitRow = typeof pressKits.$inferSelect;

export function pressKitToApi(row: PressKitRow) {
  return removeNullish({
    id: row.id,
    name: row.name,
    icon: row.icon,
    richText: row.richText,
    imageIds: row.imageIds,
    videoUrls: row.videoUrls,
    selectedVideoUrls: row.selectedVideoUrls,
    presaveReleaseName: row.presaveReleaseName,
    presaveReleaseDate: row.presaveReleaseDate,
    presaveUrls: row.presaveUrls,
    selectedPresaveUrls: row.selectedPresaveUrls,
    gigIds: row.gigIds,
    tagline: row.tagline,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    links: row.links,
    createdAt: row.createdAt?.toISOString(),
  });
}

/** Loads a press kit scoped to :bandId, 404ing if missing. Shared with bandPressKitShares.ts. */
export async function loadBandPressKit(bandId: string, id: string): Promise<PressKitRow | null> {
  const rows = await db
    .select()
    .from(pressKits)
    .where(and(eq(pressKits.id, id), eq(pressKits.bandId, bandId)))
    .limit(1);
  return rows[0] ?? null;
}

/** Far more than any bio. The text is worked through on every save and every visit to the shared page. */
export const MAX_RICH_TEXT_LENGTH = 200_000;

const textTooLong = (body: Record<string, unknown>) =>
  [body.richText, body.richTextBase].some((text) => typeof text === 'string' && text.length > MAX_RICH_TEXT_LENGTH);

/** The parts of a press kit that a request sends; the ones it leaves out stay as they are. */
async function pressKitContent(body: Record<string, unknown>, bandId: string): Promise<Partial<typeof pressKits.$inferInsert>> {
  const updates: Partial<typeof pressKits.$inferInsert> = {};
  if (typeof body.name === 'string') updates.name = body.name;
  if ('icon' in body) updates.icon = (body.icon as string | null) ?? null;
  if (typeof body.richText === 'string') updates.richText = body.richText;
  if (Array.isArray(body.imageIds)) updates.imageIds = body.imageIds as string[];
  if (Array.isArray(body.videoUrls)) updates.videoUrls = httpUrlList(body.videoUrls);
  if (Array.isArray(body.selectedVideoUrls)) updates.selectedVideoUrls = httpUrlList(body.selectedVideoUrls);
  if ('presaveReleaseName' in body) updates.presaveReleaseName = (body.presaveReleaseName as string | null) ?? null;
  if ('presaveReleaseDate' in body) updates.presaveReleaseDate = (body.presaveReleaseDate as string | null) ?? null;
  if (Array.isArray(body.presaveUrls)) updates.presaveUrls = httpUrlList(body.presaveUrls);
  if (Array.isArray(body.selectedPresaveUrls)) updates.selectedPresaveUrls = httpUrlList(body.selectedPresaveUrls);

  for (const field of ['tagline', 'contactName', 'contactPhone', 'contactEmail'] as const) {
    if (field in body) updates[field] = typeof body[field] === 'string' ? body[field] : null;
  }
  if (Array.isArray(body.links)) updates.links = httpUrlList(body.links);

  if (Array.isArray(body.gigIds)) {
    // Only this band's gigs may be listed on this band's kit (the ids are stored loosely, not as FKs).
    const requested = body.gigIds.filter((g): g is string => typeof g === 'string');
    const owned = requested.length
      ? await db
          .select({ id: gigs.id })
          .from(gigs)
          // Shows only: a rehearsal is never a public date.
          .where(and(eq(gigs.bandId, bandId), eq(gigs.kind, 'gig'), inArray(gigs.id, requested)))
      : [];
    const ownedIds = new Set(owned.map((g) => g.id));
    updates.gigIds = requested.filter((g) => ownedIds.has(g));
  }
  return updates;
}

export const bandPressKitsRouter = Router({ mergeParams: true });
bandPressKitsRouter.use(requireAuth);

bandPressKitsRouter.get('/', requireBandMember, async (req, res) => {
  try {
    const rows = await db.select().from(pressKits).where(eq(pressKits.bandId, req.params.bandId));
    res.json({ pressKits: rows.map(pressKitToApi) });
  } catch (err) {
    console.error('Failed to list band press kits:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandPressKitsRouter.post('/', requireBandEditor, async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const bandId = req.params.bandId;
    if (textTooLong(body)) {
      res.status(413).json({ error: 'This text is too long.' });
      return;
    }

    const [row] = await db
      .insert(pressKits)
      // A new kit is only a name; an imported one comes with everything.
      .values({ name: '', ...(await pressKitContent(body, bandId)), id: crypto.randomUUID(), bandId, createdBy: req.userId! })
      .returning();

    res.json({ pressKit: pressKitToApi(row) });
  } catch (err) {
    console.error('Failed to create band press kit:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandPressKitsRouter.put('/:id', requireBandEditor, async (req, res) => {
  try {
    const existing = await loadBandPressKit(req.params.bandId, req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Press kit not found.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (textTooLong(body)) {
      res.status(413).json({ error: 'This text is too long.' });
      return;
    }
    const updates = await pressKitContent(body, req.params.bandId);

    // The editor says which version its text was written on, so a bandmate's newer text isn't lost.
    const textBase = typeof body.richTextBase === 'string' ? body.richTextBase : null;
    const row = await db.transaction(async (tx) => {
      if (updates.richText != null && textBase !== null) {
        const [current] = await tx
          .select({ richText: pressKits.richText })
          .from(pressKits)
          .where(eq(pressKits.id, req.params.id))
          .for('update');
        if (current) updates.richText = mergeRichText(textBase, updates.richText, current.richText ?? '');
      }
      const [updated] = await tx.update(pressKits).set(updates).where(eq(pressKits.id, req.params.id)).returning();
      return updated;
    });

    res.json({ pressKit: pressKitToApi(row) });
  } catch (err) {
    console.error('Failed to update band press kit:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandPressKitsRouter.delete('/:id', requireBandEditor, async (req, res) => {
  try {
    const bandId = req.params.bandId;
    const existing = await loadBandPressKit(bandId, req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Press kit not found.' });
      return;
    }
    // Deleting the kit deletes its links too; keep them, so a restored kit answers at the link already sent out.
    const shares = await db
      .select({ token: pressKitShares.token, createdBy: pressKitShares.createdBy })
      .from(pressKitShares)
      .where(and(eq(pressKitShares.kitId, existing.id), eq(pressKitShares.status, 'active')));
    await insertTrashItem({ bandId }, 'pressKit', { ...pressKitToApi(existing), shares, ...(await gigsWith('pressKitId', existing.id)) });
    await db.delete(pressKits).where(eq(pressKits.id, req.params.id));
    res.json({});
  } catch (err) {
    console.error('Failed to delete band press kit:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
