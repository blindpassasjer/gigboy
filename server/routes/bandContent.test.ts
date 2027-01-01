// @vitest-environment node
/** The band's smaller things: chord shapes, recording comments, card badges, riders, press kit links, pictures and logos. */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR = `/tmp/gigboy-content-${process.pid}`;
  return { client: null as unknown as PGlite };
});
vi.mock('../db/client.js', async () => {
  const { client, db } = await (await import('../test/testDb.js')).createTestDb();
  h.client = client;
  return { db };
});

const { serve } = await import('../test/testDb.js');
const { bandChordVoicingsRouter } = await import('./bandChordVoicings.js');
const { recordingCommentsRouter } = await import('./recordingComments.js');
const { songBadgesRouter } = await import('./songBadges.js');
const { bandRidersRouter } = await import('./bandRiders.js');
const { publicRidersRouter } = await import('./publicRiders.js');
const { bandPressKitsRouter } = await import('./bandPressKits.js');
const { bandPressKitSharesRouter } = await import('./bandPressKitShares.js');
const { publicPressKitsRouter } = await import('./publicPressKits.js');
const { bandPressKitImagesRouter } = await import('./bandPressKitImages.js');
const { bandLogosRouter } = await import('./bandLogos.js');

let app: Awaited<ReturnType<typeof serve>>;
const B = '/api/bands/b1';
const filesDir = process.env.ATTACHMENTS_DIR!;

beforeAll(async () => {
  app = await serve({
    '/api/song-badges': songBadgesRouter,
    '/api/bands/:bandId/songs/:songId/recordings/:recordingId/comments': recordingCommentsRouter,
    '/api/bands/:bandId/chord-voicings': bandChordVoicingsRouter,
    '/api/bands/:bandId/riders': bandRidersRouter,
    '/api/bands/:bandId/press-kits': [bandPressKitSharesRouter, bandPressKitsRouter] as never,
    '/api/bands/:bandId/press-kit-images': bandPressKitImagesRouter,
    '/api/bands/:bandId/logos': bandLogosRouter,
    '/api/public': [publicRidersRouter, publicPressKitsRouter] as never,
  });
  await h.client.exec(`
    INSERT INTO songs (id, band_id, title, language, chordpro) VALUES
      ('ours', 'b1', 'Ours', 'en', ''), ('plain', 'b1', 'Plain', 'en', ''), ('theirs', 'b2', 'Theirs', 'en', '');
    INSERT INTO song_recordings (id, song_id, band_id, name, storage_key, size_bytes, mime_type, duration_ms, recorder_user_id) VALUES
      ('take', 'ours', 'b1', 'Take', 'ours/take.wav', 1, 'audio/wav', 1000, 'owner'),
      ('their-take', 'theirs', 'b2', 'Take', 'theirs/take.wav', 1, 'audio/wav', 1000, 'stranger');
    INSERT INTO hand_notes (id, song_id, band_id, author_user_id, strokes, text_notes) VALUES
      ('n1', 'ours', 'b1', 'owner', '[]', '[{"id":"t","text":"Hush"}]'), ('n2', 'ours', 'b1', 'editor', '[{}]', '[]');
  `);
});
afterAll(async () => {
  await app.close();
  rmSync(filesDir, { recursive: true, force: true });
});

const status = async (...args: Parameters<typeof app.call>) => (await app.call(...args)).status;
const picture = (edge = 8) => sharp({ create: { width: edge, height: edge / 2, channels: 3, background: '#c00' } }).png().toBuffer();
function form(files: Record<string, [Buffer, string]>) {
  const data = new FormData();
  for (const [field, [bytes, type]] of Object.entries(files)) data.append(field, new Blob([new Uint8Array(bytes)], { type }), 'pic.png');
  return data;
}

describe("the band's own chord shapes", () => {
  const V = `${B}/chord-voicings`;

  it('keeps one per chord and instrument, also for chords with odd names', async () => {
    const chord = encodeURIComponent('F#m7/C#');
    await app.call('editor', 'PUT', `${V}/guitar/${chord}`, { frets: [2, 4, 2, 2, 2, 2] });
    await app.call('owner', 'PUT', `${V}/guitar/${chord}`, { frets: [-1, 4, 4, 2, 5, 2] });
    await app.call('owner', 'PUT', `${V}/ukulele/${chord}`, { frets: [1, 1, 2, 0] });
    const { voicings } = (await app.call('viewer', 'GET', V)).json;
    expect(voicings).toHaveLength(2);
    expect(voicings).toContainEqual({ instrument: 'guitar', chordName: 'F#m7/C#', frets: [-1, 4, 4, 2, 5, 2] });
    expect(await status('editor', 'DELETE', `${V}/guitar/${chord}`)).toBe(200);
    expect((await app.call('viewer', 'GET', V)).json.voicings).toMatchObject([{ instrument: 'ukulele' }]);
  });

  it('refuses shapes that no instrument has, and changes by viewers', async () => {
    expect(await status('editor', 'PUT', `${V}/banjo/C`, { frets: [0, 0, 0, 0, 0] })).toBe(400);
    expect(await status('editor', 'PUT', `${V}/guitar/C`, { frets: [0, 0, 0, 0] })).toBe(400);
    expect(await status('editor', 'PUT', `${V}/guitar/C`, { frets: [0, 0, 0, 0, 0, 25] })).toBe(400);
    expect(await status('editor', 'PUT', `${V}/guitar/C`)).toBe(400);
    expect(await status('viewer', 'PUT', `${V}/guitar/C`, { frets: [0, 3, 2, 0, 1, 0] })).toBe(403);
  });
});

describe('comments on a recording', () => {
  const C = `${B}/songs/ours/recordings/take/comments`;

  it('can be reworded by their author only, and removed by editors too', async () => {
    const { comment } = (await app.call('viewer', 'POST', C, { body: '  Rushed here ', atMs: 1500.4 })).json;
    expect(comment).toMatchObject({ body: 'Rushed here', atMs: 1500, authorDisplayName: 'viewer' });
    expect(await status('editor', 'PATCH', `${C}/${comment.id}`, { body: 'Great' })).toBe(403);
    // Rewording keeps the place in the recording.
    expect((await app.call('viewer', 'PATCH', `${C}/${comment.id}`, { body: 'Fine' })).json.comment).toMatchObject({ body: 'Fine', atMs: 1500 });

    const other = (await app.call('owner', 'POST', C, { body: 'Mine' })).json.comment;
    expect(other.atMs).toBeNull();
    expect(await status('viewer', 'DELETE', `${C}/${other.id}`)).toBe(403);
    expect(await status('editor', 'DELETE', `${C}/${comment.id}`)).toBe(200);
    expect((await app.call('viewer', 'GET', C)).json.comments.map((c: { body: string }) => c.body)).toEqual(['Mine']);
  });

  it('refuses empty and endless ones, and recordings of other songs', async () => {
    expect(await status('editor', 'POST', C, { body: '   ' })).toBe(400);
    expect(await status('editor', 'POST', C, { body: 'x'.repeat(2001) })).toBe(400);
    expect(await status('stranger', 'GET', C)).toBe(403);
    expect(await status('editor', 'GET', `${B}/songs/ours/recordings/their-take/comments`)).toBe(404);
  });
});

describe('badges on song cards', () => {
  it("count typed notes and recordings, and never mention another band's songs", async () => {
    const { badges } = (await app.call('viewer', 'GET', '/api/song-badges?songIds=ours,plain,theirs,ours')).json;
    expect(badges).toEqual({
      ours: { notes: 1, attachments: 0, recordings: 1 },
      plain: { notes: 0, attachments: 0, recordings: 0 },
    });
    expect((await app.call('viewer', 'GET', '/api/song-badges')).json).toEqual({ badges: {} });
    expect(await status(null, 'GET', '/api/song-badges?songIds=ours')).toBe(401);
  });
});

describe('technical riders', () => {
  it('are public only while shared, and change only what is sent', async () => {
    const { rider } = (await app.call('editor', 'POST', `${B}/riders`, { name: 'Club' })).json;
    const save = async (body: object) => (await app.call('editor', 'PUT', `${B}/riders/${rider.id}`, body)).json.rider;
    const open = (link: string) => status(null, 'GET', `/api/public/bands/b1/riders/${link}`);
    expect(await open(rider.id)).toBe(404);
    const first = (await save({ items: [{ id: 'i' }], publicShareEnabled: true })).publicShareId;
    expect(first).not.toBe(rider.id);
    expect(await open(first)).toBe(200);
    expect(await open(rider.id)).toBe(404);
    expect(await save({ name: 'Festival' })).toMatchObject({ name: 'Festival', items: [{ id: 'i' }], publicShareEnabled: true });
    expect((await save({ publicShareEnabled: true })).publicShareId).toBe(first);

    expect(await save({ publicShareEnabled: false })).not.toHaveProperty('publicShareId');
    expect(await open(first)).toBe(404);
    const second = (await save({ publicShareEnabled: true })).publicShareId;
    expect([await open(first), await open(second)]).toEqual([404, 200]);
    expect(await status('viewer', 'PUT', `${B}/riders/${rider.id}`, { name: 'x' })).toBe(403);
    expect(await status('stranger', 'PUT', `/api/bands/b2/riders/${rider.id}`, { name: 'x' })).toBe(404);
  });

  it('arrive whole when they are imported, and show their contact on the shared page', async () => {
    const content = {
      items: [{ id: 'i', player: 'Kari', mic: 'SM58', phantom: true, broughtBy: 'venue' }], drawingLayers: [{ id: 'd' }],
      hospitalityNotes: 'Water', logisticsNotes: 'Van', contactName: 'Kari', contactPhone: '555 01', contactEmail: 'kari@example.com',
    };
    const { rider } = (await app.call('editor', 'POST', `${B}/riders`, { name: 'Imported', ...content })).json;
    expect(rider).toMatchObject({ name: 'Imported', ...content, publicShareEnabled: false });
    const { publicShareId } = (await app.call('editor', 'PUT', `${B}/riders/${rider.id}`, { contactPhone: '555 02', publicShareEnabled: true })).json.rider;
    expect((await app.call(null, 'GET', `/api/public/bands/b1/riders/${publicShareId}`)).json.rider).toMatchObject({ ...content, contactPhone: '555 02' });
  });
});

describe('press kit links', () => {
  it('stay the same until switched off, and are new after that', async () => {
    const { pressKit } = (await app.call('editor', 'POST', `${B}/press-kits`, { name: 'Kit' })).json;
    const S = `${B}/press-kits/${pressKit.id}/share`;
    expect((await app.call('viewer', 'GET', S)).json).toEqual({ share: null });
    expect(await status('viewer', 'POST', S)).toBe(403);
    const { share } = (await app.call('editor', 'POST', S)).json;
    expect((await app.call('owner', 'POST', S)).json.share).toEqual(share);
    const open = (token: string) => status(null, 'GET', `/api/public/press-kits/${token}`);
    expect(await open(share.token)).toBe(200);

    expect(await status('editor', 'POST', `${S}/disable`)).toBe(200);
    expect(await open(share.token)).toBe(404);
    const again = (await app.call('editor', 'POST', S)).json.share;
    expect(again.token).not.toBe(share.token);
    expect(await open(share.token)).toBe(404);
    expect(await status('stranger', 'POST', `/api/bands/b2/press-kits/${pressKit.id}/share`)).toBe(404);
  });
});

describe('press kit pictures', () => {
  const P = `${B}/press-kit-images`;

  it('are stored with their thumbnail, for members only', async () => {
    const [file, thumb] = [await picture(16), await picture(4)];
    const { image } = (await app.call('editor', 'POST', P, form({ file: [file, 'image/png'], thumb: [thumb, 'image/png'] }))).json;
    expect(image).toMatchObject({ title: 'pic.png', sizeBytes: file.length, thumbSizeBytes: thumb.length });
    expect((await app.call('viewer', 'GET', image.thumbUrl)).body.equals(thumb)).toBe(true);
    const full = await app.call('viewer', 'GET', image.url);
    expect(full.body.equals(file)).toBe(true);
    expect(full.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await status('stranger', 'GET', image.url)).toBe(403);
    expect(await status('stranger', 'GET', image.url.replace('/b1/', '/b2/'))).toBe(404);
  });

  it('have to be pictures, whatever they say they are', async () => {
    const real: [Buffer, string] = [await picture(), 'image/png'];
    const page: [Buffer, string] = [Buffer.from('<script>alert(1)</script>'), 'image/png'];
    expect(await status('editor', 'POST', P, form({ file: page, thumb: real }))).toBe(400);
    expect(await status('editor', 'POST', P, form({ file: real, thumb: page }))).toBe(400);
    expect(await status('editor', 'POST', P, form({ file: [real[0], 'image/jpeg'], thumb: real }))).toBe(400);
    expect(await status('editor', 'POST', P, form({ file: [real[0], 'image/svg+xml'], thumb: real }))).toBe(400);
    expect(await status('editor', 'POST', P, form({ file: real }))).toBe(400);
    expect(await status('viewer', 'POST', P, form({ file: real, thumb: real }))).toBe(403);
  });
});

describe('band logos', () => {
  const L = `${B}/logos`;

  it('get a small copy, can be chosen, and leave nothing behind when deleted', async () => {
    const { logo } = (await app.call('editor', 'POST', L, form({ file: [await picture(1000), 'image/png'] }))).json;
    const thumb = await sharp((await app.call('viewer', 'GET', logo.thumbUrl)).body).metadata();
    expect(thumb).toMatchObject({ format: 'webp', width: 320, height: 160 });

    expect((await app.call('editor', 'PUT', `${L}/selected`, { logoId: logo.id })).json.band.logo).toBe(logo.url);
    expect(await status('editor', 'PUT', `${L}/selected`, { logoId: 'nope' })).toBe(404);
    expect(await status('viewer', 'PUT', `${L}/selected`, { logoId: null })).toBe(403);

    expect(await status('editor', 'DELETE', `${L}/${logo.id}`)).toBe(200);
    const { rows } = await h.client.query<{ logo: string | null }>("SELECT logo FROM bands WHERE id = 'b1'");
    expect(rows[0].logo).toBeNull();
    const dir = join(filesDir, 'b1/logos');
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
  });

  it('says a damaged picture is not a picture', async () => {
    const damaged = Buffer.concat([(await picture()).subarray(0, 12), Buffer.alloc(40)]);
    expect(await status('editor', 'POST', L, form({ file: [damaged, 'image/png'] }))).toBe(400);
  });
});
