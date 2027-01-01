import { Router } from 'express';
import { and, eq, max, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bandRiders } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandEditor, requireBandMember } from '../middleware/bandAccess.js';
import { removeNullish } from '../lib/serialize.js';
import { gigsWith, insertTrashItem } from '../lib/trash.js';

type RiderRow = typeof bandRiders.$inferSelect;

export function toApi(row: RiderRow) {
  return removeNullish({
    id: row.id,
    name: row.name,
    icon: row.icon,
    hospitalityNotes: row.hospitalityNotes,
    logisticsNotes: row.logisticsNotes,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    items: row.items,
    drawingLayers: row.drawingLayers,
    publicShareEnabled: row.publicShareEnabled,
    publicShareId: row.publicShareId,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt?.toISOString(),
    updatedAt: row.updatedAt?.toISOString(),
  });
}

const TEXT_FIELDS = ['icon', 'hospitalityNotes', 'logisticsNotes', 'contactName', 'contactPhone', 'contactEmail'] as const;

/** The parts of a rider that a request sends; the ones it leaves out stay as they are. */
function riderContent(body: Record<string, unknown>): Partial<typeof bandRiders.$inferInsert> {
  const content: Partial<typeof bandRiders.$inferInsert> = {};
  for (const field of TEXT_FIELDS) {
    if (field in body) content[field] = typeof body[field] === 'string' ? body[field] : null;
  }
  if (Array.isArray(body.items)) content.items = body.items as unknown[];
  if (Array.isArray(body.drawingLayers)) content.drawingLayers = body.drawingLayers as unknown[];
  return content;
}

export const bandRidersRouter = Router({ mergeParams: true });
bandRidersRouter.use(requireAuth);

bandRidersRouter.get('/', requireBandMember, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(bandRiders)
      .where(eq(bandRiders.bandId, req.params.bandId))
      .orderBy(bandRiders.sortOrder);
    res.json({ riders: rows.map(toApi) });
  } catch (err) {
    console.error('Failed to list band riders:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandRidersRouter.post('/', requireBandEditor, async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : '';
    const bandId = req.params.bandId;

    const [{ value: lastSortOrder }] = await db
      .select({ value: max(bandRiders.sortOrder) })
      .from(bandRiders)
      .where(eq(bandRiders.bandId, bandId));

    const id = crypto.randomUUID();
    const [row] = await db
      .insert(bandRiders)
      .values({
        id,
        bandId,
        // A rider from a file (Import data) arrives with its content.
        ...riderContent(body),
        name,
        publicShareEnabled: false,
        sortOrder: (lastSortOrder ?? -1) + 1,
      })
      .returning();

    res.json({ rider: toApi(row) });
  } catch (err) {
    console.error('Failed to create band rider:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandRidersRouter.put('/:id', requireBandEditor, async (req, res) => {
  try {
    const bandId = req.params.bandId;
    const id = req.params.id;
    const existing = await db
      .select()
      .from(bandRiders)
      .where(and(eq(bandRiders.id, id), eq(bandRiders.bandId, bandId)))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Rider not found.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates = riderContent(body);
    if (typeof body.name === 'string') updates.name = body.name;
    if (typeof body.sortOrder === 'number') updates.sortOrder = body.sortOrder;
    updates.updatedAt = new Date();

    const [row] = await db
      .update(bandRiders)
      .set({
        ...updates,
        ...(typeof body.publicShareEnabled === 'boolean' && {
          publicShareEnabled: body.publicShareEnabled,
          // Already shared: the link that was sent out stays.
          publicShareId: body.publicShareEnabled ? sql`coalesce(${bandRiders.publicShareId}, ${crypto.randomUUID()})` : null,
        }),
      })
      .where(eq(bandRiders.id, id))
      .returning();

    res.json({ rider: toApi(row) });
  } catch (err) {
    console.error('Failed to update band rider:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandRidersRouter.delete('/:id', requireBandEditor, async (req, res) => {
  try {
    const bandId = req.params.bandId;
    const id = req.params.id;
    const existing = await db
      .select()
      .from(bandRiders)
      .where(and(eq(bandRiders.id, id), eq(bandRiders.bandId, bandId)))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Rider not found.' });
      return;
    }
    await insertTrashItem({ bandId }, 'technicalRider', { ...toApi(existing[0]), ...(await gigsWith('riderId', id)) });
    await db.delete(bandRiders).where(eq(bandRiders.id, id));
    res.json({});
  } catch (err) {
    console.error('Failed to delete band rider:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
