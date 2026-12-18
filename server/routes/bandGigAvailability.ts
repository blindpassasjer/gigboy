import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bandMembers, gigAvailability, gigs } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandMember } from '../middleware/bandAccess.js';

const STATUSES = ['yes', 'no', 'maybe'] as const;
type AvailabilityStatus = (typeof STATUSES)[number];

function parseStatus(value: unknown): AvailabilityStatus | null {
  return STATUSES.find((s) => s === value) ?? null;
}

/**
 * Members' yes / no / maybe answers for the band's gigs and rehearsals, mounted at
 * `/api/bands/:bandId/gig-availability`. Every member (viewers too) can read everyone's answers and
 * set or clear their own; nobody can answer for someone else.
 */
export const bandGigAvailabilityRouter = Router({ mergeParams: true });
bandGigAvailabilityRouter.use(requireAuth, requireBandMember);

/** All current members' answers across the band, in one call for the gigs page. */
bandGigAvailabilityRouter.get('/', async (req, res) => {
  try {
    const bandId = (req.params as { bandId: string }).bandId;
    const rows = await db
      .select({
        gigId: gigAvailability.gigId,
        userId: gigAvailability.userId,
        status: gigAvailability.status,
        updatedAt: gigAvailability.updatedAt,
      })
      .from(gigAvailability)
      // Only people still in the band: a member who left keeps their row but drops off the list.
      .innerJoin(
        bandMembers,
        and(eq(bandMembers.bandId, gigAvailability.bandId), eq(bandMembers.userId, gigAvailability.userId)),
      )
      .where(eq(gigAvailability.bandId, bandId));
    res.json({
      availability: rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
    });
  } catch (err) {
    console.error('Failed to load gig availability:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

/** Sets the caller's own answer for one gig or rehearsal. */
bandGigAvailabilityRouter.put('/:gigId', async (req, res) => {
  try {
    const { bandId, gigId } = req.params as { bandId: string; gigId: string };
    const status = parseStatus((req.body ?? {}).status);
    if (!status) {
      res.status(400).json({ error: 'status must be yes, no or maybe.' });
      return;
    }
    const gig = await db
      .select({ id: gigs.id })
      .from(gigs)
      .where(and(eq(gigs.id, gigId), eq(gigs.bandId, bandId)))
      .limit(1);
    if (!gig[0]) {
      res.status(404).json({ error: 'gig not found.' });
      return;
    }
    const updatedAt = new Date();
    await db
      .insert(gigAvailability)
      .values({ gigId, userId: req.userId!, bandId, status, updatedAt })
      .onConflictDoUpdate({
        target: [gigAvailability.gigId, gigAvailability.userId],
        set: { status, updatedAt },
      });
    res.json({ availability: { gigId, userId: req.userId!, status, updatedAt: updatedAt.toISOString() } });
  } catch (err) {
    console.error('Failed to save gig availability:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

/** Clears the caller's own answer (back to "not answered"). */
bandGigAvailabilityRouter.delete('/:gigId', async (req, res) => {
  try {
    const { bandId, gigId } = req.params as { bandId: string; gigId: string };
    await db
      .delete(gigAvailability)
      .where(and(
        eq(gigAvailability.gigId, gigId),
        eq(gigAvailability.userId, req.userId!),
        eq(gigAvailability.bandId, bandId),
      ));
    res.json({});
  } catch (err) {
    console.error('Failed to clear gig availability:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
