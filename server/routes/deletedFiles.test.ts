// @vitest-environment node
/** What hangs on a song, a band or an account when it is deleted: kept while it can come back, and gone after that. */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR = `/tmp/gigboy-deleted-${process.pid}`;
  return { client: null as unknown as PGlite };
});
vi.mock('../db/client.js', async () => {
  const { client, db } = await (await import('../test/testDb.js')).createTestDb();
  h.client = client;
  return { db };
});

const { serve } = await import('../test/testDb.js');
const { adminUsersRouter } = await import('./adminUsers.js');
const { bandsRouter } = await import('./bands.js');
const { bandTrashRouter } = await import('./bandTrash.js');
const { bandSongsRouter } = await import('./bandSongs.js');
const { bandSongRecordingsRouter } = await import('./songRecordings.js');
const { recordingCommentsRouter } = await import('./recordingComments.js');
const { bandAttachmentsRouter } = await import('./bandAttachments.js');
const { bandSongHandNotesRouter } = await import('./songHandNotes.js');
const { bandSongRevisionsRouter } = await import('./songRevisions.js');
const { bandSongCapoRouter, bandSongPrefsRouter } = await import('./songMemberPrefs.js');

let app: Awaited<ReturnType<typeof serve>>;
const filesDir = process.env.ATTACHMENTS_DIR!;
let band: string;
let member: string;

beforeAll(async () => {
  app = await serve({
    '/api/admin/users': adminUsersRouter,
    '/api/bands/:bandId/trash': bandTrashRouter,
    '/api/bands/:bandId/song-prefs': bandSongPrefsRouter,
    '/api/bands/:bandId/songs/:songId/recordings/:recordingId/comments': recordingCommentsRouter,
    '/api/bands/:bandId/songs/:songId/recordings': bandSongRecordingsRouter,
    '/api/bands/:bandId/songs/:songId/attachments': bandAttachmentsRouter,
    '/api/bands/:bandId/songs/:songId/hand-notes': bandSongHandNotesRouter,
    '/api/bands/:bandId/songs/:songId/revisions': bandSongRevisionsRouter,
    '/api/bands/:bandId/songs/:songId/capo': bandSongCapoRouter,
    '/api/bands/:bandId/songs': bandSongsRouter,
    '/api/bands': bandsRouter,
  });
  await h.client.exec("UPDATE users SET role = 'admin' WHERE id = 'stranger'");
});
afterAll(async () => {
  await app.close();
  rmSync(filesDir, { recursive: true, force: true });
});

let count = 0;
beforeEach(async () => {
  rmSync(filesDir, { recursive: true, force: true });
  count += 1;
  band = `band-${count}`;
  member = `member-${count}`;
  await h.client.exec(`
    INSERT INTO users (id, email, email_lower, username, password_hash) VALUES
      ('leader-${count}', 'l${count}@x', 'l${count}@x', 'leader${count}', 'x'), ('${member}', 'm${count}@x', 'm${count}@x', 'member${count}', 'x');
    INSERT INTO bands (id, name, owner_id) VALUES ('${band}', 'Band', 'leader-${count}');
    INSERT INTO band_members (band_id, user_id, role) VALUES ('${band}', 'leader-${count}', 'editor'), ('${band}', '${member}', 'editor');
  `);
});

async function ok(user: string, method: string, path: string, body?: unknown) {
  const answer = await app.call(user, method, path, body);
  expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.json)}`).toBe(200);
  return answer.json;
}
const leader = () => `leader-${count}`;
const inBand = (path: string) => `/api/bands/${band}/${path}`;
const files = () => (existsSync(filesDir)
  ? readdirSync(filesDir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  : []);
const trash = async () => (await ok(leader(), 'GET', inBand('trash'))).items;

function upload(bytes: string, type: string, name: string, fields: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  data.append('file', new Blob([bytes], { type }), name);
  return data;
}

const AUDIO = `RIFF${'x'.repeat(40)}`;
const SONG = () => inBand(`songs/song-${count}`);

/** A song the member has recorded, commented on, attached a PDF to, written notes on and set a capo for. */
async function songWithEverything() {
  await ok(leader(), 'POST', inBand('songs'), { id: `song-${count}`, title: 'Danny Boy', language: 'en', chordpro: '[G]Oh' });
  const { recording } = await ok(member, 'POST', `${SONG()}/recordings`, upload(AUDIO, 'audio/wav', 'take.wav', { name: 'Take one', durationMs: '1000' }));
  await ok(member, 'POST', `${SONG()}/recordings/${recording.id}/comments`, { body: 'Nice', atMs: 500 });
  await ok(member, 'POST', `${SONG()}/attachments`, upload('%PDF-1.4', 'application/pdf', 'chart.pdf'));
  await ok(member, 'PUT', `${SONG()}/hand-notes/me`, { strokes: [], textNotes: [{ id: 'n', text: 'slowly', lineId: 0, fx: 0, fy: 0 }] });
  await ok(member, 'PUT', `${SONG()}/capo`, { capo: 3 });
  return recording as { id: string };
}
async function everythingOnTheSong(recordingId: string) {
  return {
    recordings: await ok(member, 'GET', `${SONG()}/recordings`),
    comments: await ok(member, 'GET', `${SONG()}/recordings/${recordingId}/comments`),
    attachments: await ok(member, 'GET', `${SONG()}/attachments`),
    notes: await ok(member, 'GET', `${SONG()}/hand-notes`),
    history: await ok(member, 'GET', `${SONG()}/revisions`),
    capo: await ok(member, 'GET', inBand('song-prefs')),
  };
}

describe('a song in the trash', () => {
  it('comes back with its recordings, comments, PDFs, notes, history and capo', async () => {
    const recording = await songWithEverything();
    const before = await everythingOnTheSong(recording.id);
    expect(before.recordings.recordings).toHaveLength(1);
    expect(before.history.revisions).toHaveLength(1);

    await ok(member, 'DELETE', SONG());
    await ok(member, 'POST', inBand(`trash/${(await trash())[0].trashId}/restore`));

    expect(await everythingOnTheSong(recording.id)).toEqual(before);
    expect(files()).toHaveLength(2);
  });

  it('comes back also when the one who recorded it is no longer around', async () => {
    const recording = await songWithEverything();
    await ok(leader(), 'DELETE', SONG());
    await ok('stranger', 'DELETE', `/api/admin/users/${member}`);
    await ok(leader(), 'POST', inBand(`trash/${(await trash())[0].trashId}/restore`));

    expect((await ok(leader(), 'GET', `${SONG()}/recordings`)).recordings).toMatchObject([{ id: recording.id, name: 'Take one' }]);
    expect((await ok(leader(), 'GET', `${SONG()}/hand-notes`)).notes).toEqual([]);
  });

  it('takes its files along when it is deleted for good', async () => {
    await songWithEverything();
    await ok(member, 'DELETE', SONG());
    expect(files()).toHaveLength(2);
    await ok(leader(), 'DELETE', inBand('trash'));
    expect(files()).toEqual([]);
  });
});

describe('no files are left behind', () => {
  /** One song with files, one more in the trash, and a PDF in the trash. */
  beforeEach(async () => {
    await songWithEverything();
    await ok(member, 'DELETE', SONG());
    await ok(member, 'POST', inBand('songs'), { id: `other-${count}`, title: 'Other', language: 'en', chordpro: '' });
    const other = inBand(`songs/other-${count}/attachments`);
    await ok(member, 'POST', other, upload('%PDF-1.4', 'application/pdf', 'kept.pdf'));
    const { attachment } = await ok(member, 'POST', other, upload('%PDF-1.4', 'application/pdf', 'thrown.pdf'));
    await ok(member, 'DELETE', `${other}/${attachment.id}`);
    expect(files()).toHaveLength(4);
  });

  it('when a band is deleted', async () => {
    expect((await app.call(member, 'DELETE', `/api/bands/${band}`)).status).toBe(403);
    expect(files()).toHaveLength(4);
    await ok(leader(), 'DELETE', `/api/bands/${band}`);
    expect(files()).toEqual([]);
  });

  it("when a band goes with its owner's account", async () => {
    await ok('stranger', 'DELETE', `/api/admin/users/${leader()}`);
    expect(files()).toEqual([]);
  });
});
