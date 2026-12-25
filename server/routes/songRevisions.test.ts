// @vitest-environment node
/** A song's history: what gets kept, and going back to an earlier version. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

const h = vi.hoisted(() => {
  process.env.ATTACHMENTS_DIR ??= '/tmp/gigboy-test-attachments';
  return { client: null as unknown as PGlite };
});
vi.mock('../db/client.js', async () => {
  const { client, db } = await (await import('../test/testDb.js')).createTestDb();
  h.client = client;
  return { db };
});

const { serve } = await import('../test/testDb.js');
const { bandSongsRouter } = await import('./bandSongs.js');
const { bandSongRevisionsRouter } = await import('./songRevisions.js');

let app: Awaited<ReturnType<typeof serve>>;
const SONG = '/api/bands/b1/songs/song';

beforeAll(async () => {
  app = await serve({
    '/api/bands/:bandId/songs/:songId/revisions': bandSongRevisionsRouter,
    '/api/bands/:bandId/songs': bandSongsRouter,
  });
});
afterAll(() => app.close());
beforeEach(async () => {
  await h.client.exec('DELETE FROM songs');
  await save('editor', { title: 'Song', chordpro: 'first' }, 'POST');
});

async function save(user: string, song: object, method = 'PUT') {
  const path = method === 'POST' ? '/api/bands/b1/songs' : SONG;
  expect((await app.call(user, method, path, { id: 'song', language: 'en', ...song })).status).toBe(200);
  // The history is written just after the answer.
  await new Promise((resolve) => setTimeout(resolve, 30));
}
interface Revision { id: string; editorDisplayName: string; changed: string[]; snapshot: { chordpro: string } }
const history = async (): Promise<Revision[]> => (await app.call('viewer', 'GET', `${SONG}/revisions`)).json.revisions;
const texts = async () => (await history()).map((revision) => revision.snapshot.chordpro);
/** Makes everything so far look older. */
const later = (minutes: number) => h.client.exec(`UPDATE song_revisions SET created_at = created_at - interval '${minutes} minutes'`);

describe('song history', () => {
  it('says who changed what, newest first', async () => {
    await save('owner', { title: 'Song', chordpro: 'second', tempo: 120 });
    expect(await history()).toMatchObject([
      { editorDisplayName: 'owner', changed: ['Lyrics & chords', 'Tempo'], snapshot: { chordpro: 'second' } },
      { editorDisplayName: 'editor', changed: ['Created'], snapshot: { chordpro: 'first' } },
    ]);
  });

  it('keeps one version for a run of saves by the same person, and none for a save without changes', async () => {
    await later(11);
    await save('editor', { title: 'Song', chordpro: 'a' });
    await save('editor', { title: 'Song', chordpro: 'ab' });
    await save('editor', { title: 'Song', chordpro: 'ab' });
    expect(await texts()).toEqual(['ab', 'first']);
    await later(11);
    await save('editor', { title: 'Song', chordpro: 'abc' });
    expect(await texts()).toEqual(['abc', 'ab', 'first']);
  });

  it('goes back to an earlier version', async () => {
    await save('owner', { title: 'Song', chordpro: 'second' });
    const [, first] = await history();
    const { status, json } = await app.call('editor', 'POST', `${SONG}/revisions/${first.id}/restore`);
    expect(status).toBe(200);
    expect(json.song.chordpro).toBe('first');
    expect((await app.call('viewer', 'GET', '/api/bands/b1/songs')).json.songs[0].chordpro).toBe('first');
    expect(await texts()).toEqual(['first', 'second', 'first']);
  });

  it('keeps the version you go back from, also right after writing it', async () => {
    await later(11);
    await save('editor', { title: 'Song', chordpro: 'an evening of work' });
    const [, first] = await history();
    await app.call('editor', 'POST', `${SONG}/revisions/${first.id}/restore`);
    expect(await texts()).toEqual(['first', 'an evening of work', 'first']);
  });

  it('is for members to see, and for editors to go back in', async () => {
    const [first] = await history();
    expect((await app.call('stranger', 'GET', `${SONG}/revisions`)).status).toBe(403);
    expect((await app.call('viewer', 'GET', `${SONG}/revisions/${first.id}`)).json.revision.snapshot.chordpro).toBe('first');
    expect((await app.call('viewer', 'POST', `${SONG}/revisions/${first.id}/restore`)).status).toBe(403);
    expect((await app.call('editor', 'POST', `${SONG}/revisions/nope/restore`)).status).toBe(404);
    // Not through another band's song either.
    await app.call('stranger', 'POST', '/api/bands/b2/songs', { id: 'theirs', title: 'Theirs', language: 'en' });
    expect((await app.call('stranger', 'GET', `/api/bands/b2/songs/theirs/revisions/${first.id}`)).status).toBe(404);
  });
});
