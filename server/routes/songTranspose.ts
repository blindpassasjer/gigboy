import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { songs } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandEditor } from '../middleware/bandAccess.js';
import { loadBandSongScope } from '../lib/songScope.js';

const MAX_TRANSPOSE = 11;

function parseTranspose(value: unknown): number | null {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(-MAX_TRANSPOSE, Math.min(MAX_TRANSPOSE, Math.round(n)));
}

/**
 * The band's key for one song, as semitones from the chart, set from the song page. Mounted at
 * `/api/bands/:bandId/songs/:songId/band-transpose`. Updates only that column, so stepping the
 * key can't overwrite lyrics a bandmate is editing, and adds no revision.
 */
export const bandSongTransposeRouter = Router({ mergeParams: true });
bandSongTransposeRouter.use(requireAuth, requireBandEditor);

bandSongTransposeRouter.put('/', async (req, res) => {
  try {
    const scope = await loadBandSongScope(req, res);
    if (!scope) return;
    const transpose = parseTranspose((req.body ?? {}).transpose);
    if (transpose === null) {
      res.status(400).json({ error: 'transpose must be a number.' });
      return;
    }
    await db
      .update(songs)
      .set({ preferredTranspose: transpose || null })
      .where(and(eq(songs.id, scope.song.id), eq(songs.bandId, scope.bandId)));
    res.json({ transpose });
  } catch (err) {
    console.error('Failed to save song transpose:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
