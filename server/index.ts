import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { attachSession, startSessionCleanup } from './middleware/session.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { requireSameOriginWrites } from './middleware/sameOrigin.js';
import { resolveOrigin } from './lib/http.js';
import { serveBuiltApp } from './lib/staticFiles.js';
import { getPublicPressKitData } from './routes/publicPressKits.js';
import { renderPressKitOgHtml } from './lib/pressKitOg.js';
import { authPasswordRateLimit, authRateLimit } from './middleware/rateLimit.js';
import { authRouter } from './routes/auth.js';
import { magicLinkRouter } from './routes/magicLinks.js';
import { passkeysRouter } from './routes/passkeys.js';
import { getAuthConfig } from './lib/authConfig.js';
import { checkMailerAtStartup } from './lib/mailer.js';
import { adminInvitesRouter, publicInvitesRouter } from './routes/invites.js';
import { publicBandInvitesRouter } from './routes/bandInvites.js';
import { adminUsersRouter } from './routes/adminUsers.js';
import { adminBandsRouter } from './routes/adminBands.js';
import { bandsRouter } from './routes/bands.js';
import { bandSongsRouter } from './routes/bandSongs.js';
import { bandSongListsRouter } from './routes/bandSongLists.js';
import { bandSetlistsRouter } from './routes/bandSetlists.js';
import { bandRidersRouter } from './routes/bandRiders.js';
import { publicRidersRouter } from './routes/publicRiders.js';
import { bandAttachmentsRouter } from './routes/bandAttachments.js';
import { bandTrashRouter } from './routes/bandTrash.js';
import { bandPressKitsRouter } from './routes/bandPressKits.js';
import { bandPressKitImagesRouter } from './routes/bandPressKitImages.js';
import { bandPressKitSharesRouter } from './routes/bandPressKitShares.js';
import { publicPressKitsRouter } from './routes/publicPressKits.js';
import { bandGigsRouter } from './routes/bandGigs.js';
import { bandGigAvailabilityRouter } from './routes/bandGigAvailability.js';
import { bandToursRouter } from './routes/bandTours.js';
import { bandCalendarFeedRouter } from './routes/bandCalendarFeed.js';
import { publicCalendarRouter } from './routes/publicCalendar.js';
import { publicAssetsRouter } from './routes/publicAssets.js';
import { bandSongHandNotesRouter } from './routes/songHandNotes.js';
import { bandSongRecordingsRouter } from './routes/songRecordings.js';
import { bandLogosRouter } from './routes/bandLogos.js';
import { storageUsageRouter } from './routes/storageUsage.js';
import { songBadgesRouter } from './routes/songBadges.js';
import { bandSongTransposeRouter, bandSongPrefsRouter } from './routes/songMemberPrefs.js';
import { bandSongScrollRouter } from './routes/songScroll.js';
import { bandChordVoicingsRouter } from './routes/bandChordVoicings.js';
import { bandSongRevisionsRouter } from './routes/songRevisions.js';
import { recordingCommentsRouter } from './routes/recordingComments.js';
import { bandSetlistSessionRouter } from './routes/setlistSessions.js';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required.');
}
if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET environment variable is required.');
}
if (!process.env.ATTACHMENTS_DIR) {
  throw new Error('ATTACHMENTS_DIR environment variable is required.');
}
// Validates the sign-in methods (AUTH_PASSWORDS / AUTH_MAGIC_LINKS / AUTH_PASSKEYS) and what
// each one needs; an invalid combination stops the server here.
const authConfig = getAuthConfig();
console.log(
  `Sign-in methods: ${[authConfig.passwords && 'password', authConfig.magicLinks && 'email link/code', authConfig.passkeys && 'passkey'].filter(Boolean).join(', ')}`,
);
if (authConfig.magicLinks) checkMailerAtStartup();

// Served over HTTPS (PUBLIC_ORIGIN says so) but the session cookie isn't marked Secure: it would
// still be sent over plain HTTP if anyone reaches the server that way. Easy to miss, so say it.
if (process.env.PUBLIC_ORIGIN?.trim().startsWith('https://') && process.env.COOKIE_SECURE !== 'true') {
  console.warn('PUBLIC_ORIGIN is https:// but COOKIE_SECURE is not "true". Set COOKIE_SECURE=true so the session cookie is only sent over HTTPS.');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 6168;
const DIST_DIR = path.resolve(__dirname, '../dist');

// Cached once at startup (not re-read per request) — index.html doesn't change while the server runs.
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');
let cachedIndexHtml: string | null = null;
try {
  cachedIndexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');
} catch (err) {
  console.warn('Could not read dist/index.html at startup; press kit OG-tag SSR is disabled.', err);
}

const app = express();
app.disable('x-powered-by');

// Behind a reverse proxy (the documented Docker deployment), the client IP the rate limiter keys
// on lives in X-Forwarded-For, not the socket. TRUST_PROXY controls how many proxy hops to trust:
// a number, 'true'/'false', or a subnet list (see Express "trust proxy" docs). Defaults to
// 'false' (container exposed directly) — set TRUST_PROXY=1 when a reverse proxy sits in front,
// otherwise X-Forwarded-For would be attacker-spoofable and the rate limiter bypassable.
const trustProxyRaw = process.env.TRUST_PROXY ?? 'false';
const trustProxy =
  trustProxyRaw === 'true' ? true
  : trustProxyRaw === 'false' ? false
  : /^\d+$/.test(trustProxyRaw) ? Number(trustProxyRaw)
  : trustProxyRaw;
app.set('trust proxy', trustProxy);

// The CSP allows index.html's own inline scripts by hash, so it's built from the file served.
app.use(securityHeaders(cachedIndexHtml));
app.use(express.json({ limit: '5mb' }));
// The server's clock, for devices in a setlist session to share a metronome beat. Ahead of the
// session lookup so it answers at once: the round trip is what the client measures by.
app.get('/api/time', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ now: Date.now() });
});

app.use('/api', requireSameOriginWrites);
app.use(cookieParser(process.env.SESSION_SECRET));
app.use(attachSession);

app.use('/api/auth/magic-link', authPasswordRateLimit, magicLinkRouter);
app.use('/api/auth/passkeys', authPasswordRateLimit, passkeysRouter);
app.use('/api/auth', authPasswordRateLimit, authRouter);
app.use('/api/admin/invites', adminInvitesRouter);
app.use('/api/admin/users', adminUsersRouter);
app.use('/api/admin/bands', adminBandsRouter);
app.use('/api/invites', authRateLimit, publicInvitesRouter);
// Band invite lookup and sign-up from a band invite link (accepting as a signed-in user is under /api/bands).
app.use('/api/band-invites', authRateLimit, publicBandInvitesRouter);
app.use('/api/storage-usage', storageUsageRouter);
app.use('/api/song-badges', songBadgesRouter);
app.use('/api/bands/:bandId/songs/:songId/attachments', bandAttachmentsRouter);
app.use('/api/bands/:bandId/songs/:songId/hand-notes', bandSongHandNotesRouter);
app.use('/api/bands/:bandId/songs/:songId/recordings/:recordingId/comments', recordingCommentsRouter);
app.use('/api/bands/:bandId/songs/:songId/recordings', bandSongRecordingsRouter);
app.use('/api/bands/:bandId/songs/:songId/transpose', bandSongTransposeRouter);
app.use('/api/bands/:bandId/songs/:songId/scroll', bandSongScrollRouter);
app.use('/api/bands/:bandId/songs/:songId/revisions', bandSongRevisionsRouter);
app.use('/api/bands/:bandId/song-prefs', bandSongPrefsRouter);
app.use('/api/bands/:bandId/songs', bandSongsRouter);
app.use('/api/bands/:bandId/chord-voicings', bandChordVoicingsRouter);
app.use('/api/bands/:bandId/song-lists', bandSongListsRouter);
app.use('/api/bands/:bandId/setlists/:setlistId/session', bandSetlistSessionRouter);
app.use('/api/bands/:bandId/setlists', bandSetlistsRouter);
app.use('/api/bands/:bandId/riders', bandRidersRouter);
app.use('/api/bands/:bandId/gigs', bandGigsRouter);
app.use('/api/bands/:bandId/gig-availability', bandGigAvailabilityRouter);
app.use('/api/bands/:bandId/tours', bandToursRouter);
app.use('/api/bands/:bandId/calendar-feed', bandCalendarFeedRouter);
app.use('/api/bands/:bandId/press-kit-images', bandPressKitImagesRouter);
app.use('/api/bands/:bandId/logos', bandLogosRouter);
// Mounted before bandPressKitsRouter so its more specific /:id/share(/disable) routes are tried first.
app.use('/api/bands/:bandId/press-kits', bandPressKitSharesRouter);
app.use('/api/bands/:bandId/press-kits', bandPressKitsRouter);
app.use('/api/bands/:bandId/trash', bandTrashRouter);
app.use('/api/public', publicRidersRouter);
app.use('/api/public', publicPressKitsRouter);
app.use('/api/public', publicCalendarRouter);
app.use('/api/public', publicAssetsRouter);
app.use('/api/bands', bandsRouter);

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'Not found.' });
    return;
  }
  next();
});


/**
 * Ports functions/public/press-kit/[token].ts's Cloudflare HTMLRewriter-based OG-tag injection to
 * Express: intercepts `GET /public/press-kit/:token`, looks up the press kit in-process, and rewrites
 * index.html's meta tags before falling through to the normal SPA response. Must be mounted before
 * express.static/the SPA fallback below. Falls through (does not 404) if no press kit is found.
 */
app.get('/public/press-kit/:token', async (req, res, next) => {
  if (!cachedIndexHtml) {
    next();
    return;
  }
  try {
    const data = await getPublicPressKitData(req.params.token);
    if (!data) {
      next();
      return;
    }
    const origin = resolveOrigin(req);
    const html = renderPressKitOgHtml(cachedIndexHtml, data, req.originalUrl ? `${origin}${req.originalUrl}` : origin, origin);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    console.error('Failed to render press kit OG tags:', err);
    next();
  }
});

serveBuiltApp(app, DIST_DIR);

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

startSessionCleanup();

app.listen(PORT, () => {
  console.log(`Gigboy self-host server listening on port ${PORT}`);
});
