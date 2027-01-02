import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { songMemberPrefs, songs } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { requireBandMember } from '../middleware/bandAccess.js';
import { loadBandSongScope } from '../lib/songScope.js';

const MAX_CAPO = 12;

function parseCapo(value: unknown): number | null {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(MAX_CAPO, Math.round(n)));
}

/** The current user's own capo for one song, mounted at
 * `/api/bands/:bandId/songs/:songId/capo`. Any member can set theirs, viewers included. */
export const bandSongCapoRouter = Router({ mergeParams: true });
bandSongCapoRouter.use(requireAuth, requireBandMember);

bandSongCapoRouter.get('/', async (req, res) => {
  try {
    const scope = await loadBandSongScope(req, res);
    if (!scope) return;
    const rows = await db
      .select({
        capo: songMemberPrefs.capo,
        movesSong: songMemberPrefs.capoMovesSong,
        movedFrom: songMemberPrefs.capoMovedFrom,
      })
      .from(songMemberPrefs)
      .where(and(eq(songMemberPrefs.songId, scope.song.id), eq(songMemberPrefs.userId, req.userId!)))
      .limit(1);
    res.json(rows[0] ?? { capo: 0, movesSong: false, movedFrom: 0 });
  } catch (err) {
    console.error('Failed to load song capo:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

bandSongCapoRouter.put('/', async (req, res) => {
  try {
    const scope = await loadBandSongScope(req, res);
    if (!scope) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const capo = parseCapo(body.capo);
    if (capo === null) {
      res.status(400).json({ error: 'capo must be a number.' });
      return;
    }
    // Left out by an app from before the capo could move the song: keep what's saved.
    const saved = {
      capo,
      ...(typeof body.movesSong === 'boolean' ? { capoMovesSong: body.movesSong } : {}),
      ...(Number.isInteger(body.movedFrom) ? { capoMovedFrom: Math.max(-24, Math.min(24, body.movedFrom as number)) } : {}),
    };
    const [row] = await db
      .insert(songMemberPrefs)
      .values({ songId: scope.song.id, userId: req.userId!, bandId: scope.bandId, ...saved })
      .onConflictDoUpdate({
        target: [songMemberPrefs.songId, songMemberPrefs.userId],
        set: { ...saved, updatedAt: new Date() },
      })
      .returning();
    res.json({ capo: row.capo, movesSong: row.capoMovesSong, movedFrom: row.capoMovedFrom });
  } catch (err) {
    console.error('Failed to save song capo:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

/**
 * Batch read of the current user's capos across a whole band, so Concert Mode can load them
 * in one call. Mounted at `/api/bands/:bandId/song-prefs`.
 */
export const bandSongPrefsRouter = Router({ mergeParams: true });
bandSongPrefsRouter.use(requireAuth, requireBandMember);
bandSongPrefsRouter.get('/', async (req, res) => {
  try {
    const rows = await db
      .select({ songId: songMemberPrefs.songId, capo: songMemberPrefs.capo, movesSong: songMemberPrefs.capoMovesSong })
      .from(songMemberPrefs)
      .innerJoin(songs, eq(songs.id, songMemberPrefs.songId))
      .where(and(
        eq(songMemberPrefs.userId, req.userId!),
        eq(songs.bandId, (req.params as { bandId: string }).bandId),
      ));

    // Not named `prefs`: that key held personal transposes, which an older open tab would
    // still read as such.
    const capos: Record<string, number> = {};
    /** The songs moved by that capo, where the chords are shown below the band's key. */
    const moving: string[] = [];
    for (const row of rows) {
      if (row.capo <= 0) continue;
      capos[row.songId] = row.capo;
      if (row.movesSong) moving.push(row.songId);
    }
    res.json({ capos, moving });
  } catch (err) {
    console.error('Failed to load band capos:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
