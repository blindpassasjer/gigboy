import { Router } from 'express';
import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { setlistSessions, setlists, users } from '../db/schema.js';
import { requireAuth } from '../middleware/session.js';
import { lookupRole, requireBandMember } from '../middleware/bandAccess.js';

interface Subscriber {
  res: Response;
  userId: string;
}

interface Room {
  subs: Set<Subscriber>;
  hostUserId: string | null;
  host: SessionHost | null;
  /** The leader's autoscroll or count-in. Only means something while it runs, so not stored. */
  playback: SessionPlayback | null;
}

/** In-process per-setlist rooms. Fine for a single self-host container; not shared across replicas. */
const rooms = new Map<string, Room>();

function getRoom(setlistId: string): Room {
  let room = rooms.get(setlistId);
  if (!room) {
    room = { subs: new Set(), hostUserId: null, host: null, playback: null };
    rooms.set(setlistId, room);
  }
  return room;
}

interface SessionState {
  songIndex: number;
  pageIndex: number;
  lineId: number | null;
  lastLineId: number | null;
  transpose: number;
  playback: SessionPlayback | null;
  hostUserId: string | null;
  host: SessionHost | null;
}

/** Where the band is in the song; the client's src/utils/bandPlayback.ts explains the fields. */
interface SessionPlayback {
  songIndex: number;
  seconds: number;
  at: number;
  running: boolean;
  duration: number | null;
  downbeatAt: number | null;
  countInBeats: number;
  bpm: number | null;
  beatsPerBar: number;
}

/** The playback in a request body, or null when there's none or it makes no sense. */
function parsePlayback(value: unknown): SessionPlayback | null {
  if (typeof value !== 'object' || value === null) return null;
  const body = value as Record<string, unknown>;
  const within = (key: string, min: number, max: number): number | null => {
    const n = body[key];
    return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  // A time on this server's clock, give or take a day.
  const DAY_MS = 86_400_000;
  const time = (key: string) => within(key, Date.now() - DAY_MS, Date.now() + DAY_MS);
  const songIndex = within('songIndex', 0, 9999);
  const seconds = within('seconds', 0, 86_400);
  const at = time('at');
  if (songIndex === null || seconds === null || at === null) return null;
  return {
    songIndex,
    seconds,
    at,
    running: body.running === true,
    duration: within('duration', 1, 86_400),
    downbeatAt: time('downbeatAt'),
    countInBeats: within('countInBeats', 0, 64) ?? 0,
    bpm: within('bpm', 1, 1000),
    beatsPerBar: within('beatsPerBar', 1, 12) ?? 4,
  };
}

interface SessionHost {
  id: string;
  name: string;
  avatar: string | null;
}

async function loadHost(userId: string | null): Promise<SessionHost | null> {
  if (!userId) return null;
  const [row] = await db
    .select({ username: users.username, fullName: users.fullName, avatar: users.avatar })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) return null;
  return { id: userId, name: row.fullName?.trim() || row.username, avatar: row.avatar ?? null };
}

function routeParams(req: Request): { bandId: string; setlistId: string } {
  return req.params as unknown as { bandId: string; setlistId: string };
}

async function loadState(setlistId: string, hostUserId: string | null): Promise<SessionState> {
  const [row] = await db.select().from(setlistSessions).where(eq(setlistSessions.setlistId, setlistId)).limit(1);
  return {
    songIndex: row?.songIndex ?? 0,
    pageIndex: row?.pageIndex ?? 0,
    lineId: row?.lineId ?? null,
    lastLineId: row?.lastLineId ?? null,
    transpose: row?.transpose ?? 0,
    hostUserId,
    host: await loadHost(hostUserId),
    // Read last, after the waiting above, so it's the latest.
    playback: rooms.get(setlistId)?.playback ?? null,
  };
}

function send(sub: Subscriber, state: SessionState): void {
  // Writing to a stream that has been ended is an error nobody catches, which ends the process.
  if (!sub.res.writableEnded) sub.res.write(`data: ${JSON.stringify(state)}\n\n`);
}

function broadcast(setlistId: string, state: SessionState): void {
  const room = rooms.get(setlistId);
  if (!room) return;
  for (const sub of room.subs) send(sub, state);
}

async function verifySetlist(req: Request, res: Response): Promise<boolean> {
  const { bandId, setlistId } = routeParams(req);
  const [scoped] = await db
    .select({ bandId: setlists.bandId })
    .from(setlists)
    .where(eq(setlists.id, setlistId))
    .limit(1);
  if (!scoped || scoped.bandId !== bandId) {
    res.status(404).json({ error: 'Setlist not found.' });
    return false;
  }
  return true;
}

/** Answers 500 when a handler fails. Express 4 leaves a rejected promise alone, and that ends the process. */
function handle(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response): void => {
    handler(req, res).catch((err) => {
      console.error('Setlist session request failed:', err);
      if (res.headersSent) res.end();
      else res.status(500).json({ error: 'Something went wrong. Please try again.' });
    });
  };
}

function hasStream(room: Room, userId: string): boolean {
  return [...room.subs].some((sub) => sub.userId === userId);
}

export const bandSetlistSessionRouter = Router({ mergeParams: true });
bandSetlistSessionRouter.use(requireAuth, requireBandMember);

bandSetlistSessionRouter.get('/', handle(async (req, res) => {
  if (!(await verifySetlist(req, res))) return;
  const { setlistId } = routeParams(req);
  const room = getRoom(setlistId);
  res.json(await loadState(setlistId, room.hostUserId));
}));

bandSetlistSessionRouter.get('/stream', handle(async (req, res) => {
  if (!(await verifySetlist(req, res))) return;
  const { bandId, setlistId } = routeParams(req);
  if (res.destroyed) return; // gave up while waiting: 'close' has been and gone, below would miss it

  const room = getRoom(setlistId);

  // Cap concurrent streams per user per room so a single account can't exhaust memory/sockets.
  const MAX_STREAMS_PER_USER = 5;
  const existingForUser = [...room.subs].filter((s) => s.userId === req.userId).length;
  if (existingForUser >= MAX_STREAMS_PER_USER) {
    res.status(429).json({ error: 'Too many open sessions for this setlist.' });
    return;
  }

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  if (res.destroyed) return; // closed during the lookups above, so 'close' won't come any more
  const sub: Subscriber = { res, userId: req.userId! };
  room.subs.add(sub);

  const keepAlive = setInterval(() => {
    if (res.writableEnded) return;
    res.write(': keepalive\n\n');
    // Membership was checked when the stream opened, which can be hours ago.
    lookupRole(bandId, sub.userId).then(
      (role) => { if (!role) res.end(); },
      (err) => console.error('Setlist session membership check failed:', err),
    );
  }, 25000);

  // Before anything else is waited for, or a connection closing meanwhile would stay in the room.
  res.on('close', () => {
    clearInterval(keepAlive);
    room.subs.delete(sub);
    if (room.hostUserId === sub.userId && !hasStream(room, sub.userId)) {
      room.hostUserId = null;
      room.host = null;
      loadState(setlistId, null).then(
        (state) => broadcast(setlistId, state),
        (err) => console.error('Failed to announce that the leader left:', err),
      );
    }
    if (room.subs.size === 0) rooms.delete(setlistId);
  });

  const state = await loadState(setlistId, room.hostUserId);
  if (room.subs.has(sub)) send(sub, state);
}));

bandSetlistSessionRouter.post('/claim', handle(async (req, res) => {
  if (!(await verifySetlist(req, res))) return;
  const { setlistId } = routeParams(req);
  const room = getRoom(setlistId);
  // Leading takes an open screen: a leader without one can't hold the lead against the band.
  if (room.hostUserId && room.hostUserId !== req.userId && hasStream(room, room.hostUserId)) {
    const host = await loadHost(room.hostUserId);
    res.status(409).json({
      error: host ? `${host.name} is already leading this setlist.` : 'Someone else is already leading this setlist.',
    });
    return;
  }
  if (room.hostUserId !== req.userId) room.playback = null; // the last leader's, if they dropped out
  room.hostUserId = req.userId!;
  room.host = await loadHost(room.hostUserId);
  const state = await loadState(setlistId, room.hostUserId);
  broadcast(setlistId, state);
  res.json(state);
}));

bandSetlistSessionRouter.post('/release', handle(async (req, res) => {
  if (!(await verifySetlist(req, res))) return;
  const { setlistId } = routeParams(req);
  const room = getRoom(setlistId);
  if (room.hostUserId === req.userId) {
    room.hostUserId = null;
    room.host = null;
    room.playback = null;
    broadcast(setlistId, await loadState(setlistId, null));
  }
  res.json({});
}));

bandSetlistSessionRouter.post('/', handle(async (req, res) => {
  if (!(await verifySetlist(req, res))) return;
  const { bandId, setlistId } = routeParams(req);
  const room = getRoom(setlistId);
  if (room.hostUserId !== req.userId) {
    res.status(403).json({ error: 'Only the setlist leader can update the position.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };

  const current = await loadState(setlistId, room.hostUserId);
  const lineField = (key: 'lineId' | 'lastLineId'): number | null => {
    if (!(key in body)) return current[key];
    return body[key] === null ? null : clampInt(body[key], 0, 1_000_000, current[key] ?? 0);
  };
  const next = {
    songIndex: 'songIndex' in body ? clampInt(body.songIndex, 0, 9999, current.songIndex) : current.songIndex,
    pageIndex: 'pageIndex' in body ? clampInt(body.pageIndex, 0, 9999, current.pageIndex) : current.pageIndex,
    lineId: lineField('lineId'),
    lastLineId: lineField('lastLineId'),
    transpose: 'transpose' in body ? clampInt(body.transpose, -11, 11, current.transpose) : current.transpose,
  };

  if ('playback' in body) room.playback = parsePlayback(body.playback);
  // It belongs to its song: moving on ends it.
  if (room.playback && room.playback.songIndex !== next.songIndex) room.playback = null;

  // Playback alone changes nothing that's stored.
  if (Object.keys(body).some((key) => key !== 'playback')) {
    await db
      .insert(setlistSessions)
      .values({ setlistId, bandId, ...next, updatedAt: new Date() })
      .onConflictDoUpdate({ target: setlistSessions.setlistId, set: { ...next, updatedAt: new Date() } });
  }

  const state: SessionState = { ...next, playback: room.playback, hostUserId: room.hostUserId, host: room.host };
  broadcast(setlistId, state);
  res.json(state);
}));
