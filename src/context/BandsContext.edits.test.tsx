import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BandsProvider, useBands } from './BandsContext';

type Row = { id: string } & Record<string, unknown>;

/** The "server": rows per collection, plus a log of every write sent to it. */
const server = vi.hoisted(() => ({
  rows: {} as Record<string, Row[]>,
  writes: [] as unknown[][],
  lists: [] as string[],
  failPatch: null as string | null,
}));

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', username: 'owner', email: 'o@example.com' } }),
}));

vi.mock('../lib/dataClient', () => {
  const crud = (key: string) => ({
    list: async () => {
      server.lists.push(key);
      return server.rows[key].map((row) => ({ ...row }));
    },
    create: async (_bandId: string, item: Row) => {
      server.writes.push(['create', key, item]);
      server.rows[key].push({ ...item });
      return { ...item };
    },
    update: async (_bandId: string, item: Row) => {
      server.writes.push(['update', key, item.id]);
      server.rows[key] = server.rows[key].map((row) => (row.id === item.id ? { ...item } : row));
      return { ...item };
    },
    patch: async (_bandId: string, id: string, changes: Record<string, unknown>) => {
      if (server.failPatch) throw new Error(server.failPatch);
      server.writes.push(['patch', key, id, changes]);
      server.rows[key] = server.rows[key].map((row) => (row.id === id ? { ...row, ...changes } : row));
      return { ...server.rows[key].find((row) => row.id === id)! };
    },
    remove: async (_bandId: string, id: string) => {
      server.writes.push(['remove', key, id]);
      server.rows[key] = server.rows[key].filter((row) => row.id !== id);
    },
  });
  return {
    dataClient: {
      bands: {
        list: async () => [{
          id: 'band-1', name: 'Band', ownerId: 'user-1', memberIds: ['user-1'], memberRoles: { 'user-1': 'editor' },
          memberEmails: {}, memberUsernames: {}, memberFullNames: {}, memberAvatars: {}, createdAt: '2026-01-01T00:00:00.000Z',
        }],
        removeMember: async () => {},
      },
      bandSongs: crud('songs'),
      bandSongLists: crud('songLists'),
      bandSetlists: crud('setlists'),
      bandRiders: crud('riders'),
      bandTours: crud('tours'),
      bandGigs: crud('gigs'),
      bandPressKits: crud('pressKits'),
      bandTrash: {
        list: async () => [],
        restore: async () => { server.rows.pressKits.push({ id: 'k1', name: 'Back again' }); return null; },
      },
    },
  };
});

let api: ReturnType<typeof useBands>;
function Probe() {
  api = useBands();
  return null;
}

async function ready() {
  render(<BandsProvider><Probe /></BandsProvider>);
  await waitFor(() => expect(api.bands).toHaveLength(1));
  await act(async () => {
    await Promise.all([
      api.refreshBandSongs('band-1'), api.refreshBandSongLists('band-1'), api.refreshBandSetlists('band-1'),
      api.refreshBandInputLists('band-1'), api.refreshBandPressKits('band-1'), api.refreshBandTours('band-1'),
    ]);
  });
  server.writes = [];
}

/** Runs a context call and returns its error (null when it worked). */
async function run(action: () => Promise<string | null>) {
  let error: string | null = null;
  await act(async () => { error = await action(); });
  return error;
}

beforeEach(() => {
  server.rows = { songs: [], songLists: [], setlists: [], riders: [], tours: [], gigs: [], pressKits: [] };
  server.writes = [];
  server.failPatch = null;
});

describe('editing a list a bandmate has changed since it was loaded', () => {
  it('adds a song without dropping the ones the bandmate added', async () => {
    server.rows.setlists = [{ id: 's1', name: 'Main', songIds: ['a'] }];
    await ready();
    server.rows.setlists = [{ id: 's1', name: 'Main', songIds: ['a', 'theirs'], songNotes: { a: 'theirs' } }];

    expect(await run(() => api.addSongToBandSetlist('band-1', 's1', 'mine'))).toBeNull();

    expect(server.rows.setlists[0]).toMatchObject({ songIds: ['a', 'theirs', 'mine'], songNotes: { a: 'theirs' } });
    expect(api.bandSetlistsByBandId['band-1'][0].songIds).toEqual(['a', 'theirs', 'mine']);
  });

  it('writes a note without undoing a bandmate’s note or new order', async () => {
    server.rows.setlists = [{ id: 's1', name: 'Main', songIds: ['a', 'b'] }];
    await ready();
    server.rows.setlists = [{ id: 's1', name: 'Main', songIds: ['b', 'a'], songNotes: { b: 'theirs' } }];

    await run(() => api.updateSongNoteInBandSetlist('band-1', 's1', 'a', 'mine'));

    expect(server.rows.setlists[0]).toMatchObject({ songIds: ['b', 'a'], songNotes: { a: 'mine', b: 'theirs' } });
  });

  it('renames without touching the songs', async () => {
    server.rows.songLists = [{ id: 'l1', name: 'Main', songIds: ['a'] }];
    await ready();
    server.rows.songLists = [{ id: 'l1', name: 'Main', songIds: ['a', 'theirs'] }];

    await run(() => api.renameBandSongList('band-1', 'l1', 'Better'));

    expect(server.rows.songLists[0]).toEqual({ id: 'l1', name: 'Better', songIds: ['a', 'theirs'] });
  });

  it('keeps what a bandmate put on the stage while another thing was moved', async () => {
    const vocals = { id: 'v', kind: 'vocals', label: 'Vocals', x: 0.1, y: 0.1 };
    const bass = { id: 'b', kind: 'bass', label: 'Bass', x: 0.5, y: 0.5 };
    server.rows.riders = [{ id: 'r1', name: 'Rider', items: [vocals], sortOrder: 0 }];
    await ready();
    server.rows.riders = [{ id: 'r1', name: 'Rider', items: [{ ...vocals, player: 'Kari' }, bass], sortOrder: 0 }];

    const error = await run(() => api.updateBandInputListStageplotContent({
      bandId: 'band-1', riderId: 'r1', items: [{ ...vocals, x: 0.9 }], itemsBefore: [vocals],
    }));

    expect(error).toBeNull();
    expect(server.rows.riders[0].items).toEqual([{ ...vocals, x: 0.9, player: 'Kari' }, bass]);
  });

  it('adds a picture to a press kit without taking out the ones the bandmate added', async () => {
    server.rows.pressKits = [{ id: 'k1', name: 'Kit', imageIds: ['a'] }];
    await ready();
    const shown = api.bandPressKitsByBandId['band-1'][0];
    server.rows.pressKits = [{ id: 'k1', name: 'Kit', imageIds: ['a', 'theirs'] }];

    await run(() => api.updateBandPressKit('band-1', 'k1', { imageIds: ['a', 'mine'] }, shown));

    expect(server.rows.pressKits[0].imageIds).toEqual(['a', 'theirs', 'mine']);
  });

  it('puts the list back and reports the error when the save fails', async () => {
    server.rows.setlists = [{ id: 's1', name: 'Main', songIds: ['a'] }];
    await ready();
    server.failPatch = 'Server says no';

    expect(await run(() => api.addSongToBandSetlist('band-1', 's1', 'b'))).toBe('Server says no');
    expect(api.bandSetlistsByBandId['band-1'][0].songIds).toEqual(['a']);
  });
});

describe('loading a band again', () => {
  it('keeps what did not change, so the page showing it is left alone', async () => {
    server.rows.setlists = [{ id: 's1', name: 'One', songIds: ['a'] }, { id: 's2', name: 'Two', songIds: [] }];
    await ready();
    const [one, two] = api.bandSetlistsByBandId['band-1'];
    server.rows.setlists = [{ id: 's1', name: 'One', songIds: ['a', 'b'] }, { id: 's2', name: 'Two', songIds: [] }];
    await act(async () => { await api.refreshBandSetlists('band-1'); });
    const again = api.bandSetlistsByBandId['band-1'];
    expect(again[0]).not.toBe(one);
    expect(again[0].songIds).toEqual(['a', 'b']);
    expect(again[1]).toBe(two);

    await act(async () => { await api.refreshBandSetlists('band-1'); });
    expect(api.bandSetlistsByBandId['band-1']).toBe(again);
  });
});

describe('adding', () => {
  it('shows a new song without loading the whole library again', async () => {
    server.rows.songs = [{ id: 'old', title: 'Old', chordpro: '', sortOrder: 0 }];
    await ready();
    server.lists = [];
    expect(await run(() => api.addSongToBandLibrary('band-1', { id: 'new', title: 'New', language: 'en', chordpro: '' }))).toBeNull();
    expect(api.bandSongsByBandId['band-1'].map((song) => song.id)).toEqual(['old', 'new']);
    expect(server.lists).toEqual([]);
  });

  it('loads the library when it was not there yet', async () => {
    server.rows.songs = [{ id: 'old', title: 'Old', chordpro: '', sortOrder: 0 }];
    render(<BandsProvider><Probe /></BandsProvider>);
    await waitFor(() => expect(api.bands).toHaveLength(1));
    await run(() => api.addSongToBandLibrary('band-1', { id: 'new', title: 'New', language: 'en', chordpro: '' }));
    expect(api.bandSongsByBandId['band-1']).toHaveLength(2);
  });
});

describe('deleting', () => {
  it.each([
    ['setlists', () => api.deleteBandSetlist('band-1', 'x1')],
    ['songLists', () => api.deleteBandSongList('band-1', 'x1')],
    ['riders', () => api.deleteBandInputList('band-1', 'x1')],
  ])('one of the %s leaves the others alone', async (key, remove) => {
    server.rows[key] = ['x1', 'x2', 'x3'].map((id, sortOrder) => ({ id, name: id, songIds: [], sortOrder }));
    await ready();

    expect(await run(remove)).toBeNull();
    expect(server.writes).toEqual([['remove', key, 'x1']]);
  });

  it('still gives the next new setlist a place after the last one', async () => {
    server.rows.setlists = [{ id: 'x3', name: 'x3', songIds: [], sortOrder: 7 }];
    await ready();
    await act(async () => { await api.addBandSetlist('band-1', 'New'); });
    expect(server.rows.setlists[1].sortOrder).toBe(8);
  });
});

describe('technical riders', () => {
  beforeEach(() => {
    server.rows.riders = [{ id: 'r1', name: 'Rider', publicShareEnabled: true, hospitalityNotes: 'beer', logisticsNotes: 'van', items: [] }];
  });

  it('really turns the public link off', async () => {
    await ready();
    expect(await run(() => api.setBandInputListPublicShare('band-1', 'r1', false))).toBeNull();
    expect(server.writes).toEqual([['patch', 'riders', 'r1', { publicShareEnabled: false }]]);
  });

  it('saves notes that were cleared, and nothing else', async () => {
    await ready();
    await run(() => api.updateBandInputListContent({ bandId: 'band-1', riderId: 'r1', hospitalityNotes: '', logisticsNotes: 'van' }));
    expect(server.writes).toEqual([['patch', 'riders', 'r1', { hospitalityNotes: '', logisticsNotes: 'van' }]]);
  });
});

describe('songs', () => {
  const song = { id: 'song-1', title: 'Song', language: 'en', chordpro: '[C]la', key: 'C' };

  it('sends only the fields that were edited', async () => {
    server.rows.songs = [{ ...song }];
    await ready();
    server.rows.songs = [{ ...song, key: 'D' }];
    // The band's list is loaded again while the form is open; the form still holds the old key.
    await act(async () => { await api.refreshBandSongs('band-1'); });

    expect(await run(() => api.updateBandSong('band-1', { ...song, chordpro: '[C]la la' }, song))).toBeNull();
    expect(server.writes).toEqual([['patch', 'songs', 'song-1', { chordpro: '[C]la la' }]]);
    expect(api.bandSongsByBandId['band-1'][0]).toMatchObject({ chordpro: '[C]la la', key: 'D' });
  });

  it('copies a song from another band under an id of its own', async () => {
    await ready();
    let copied: { songId: string | null; error: string | null } = { songId: null, error: null };
    await act(async () => { copied = await api.copySongToBandLibrary('band-1', { ...song, id: 'other-band-song' }); });
    expect(copied.error).toBeNull();
    expect(copied.songId).not.toBe('other-band-song');
    expect(server.rows.songs).toMatchObject([{ id: copied.songId, title: 'Song' }]);
  });
});

describe('press kits', () => {
  it('saves one part without putting back the rest', async () => {
    server.rows.pressKits = [{ id: 'k1', name: 'Kit', richText: 'old', imageIds: [] }];
    await ready();
    await run(() => api.updateBandPressKit('band-1', 'k1', { richText: 'new' }));
    await run(() => api.updateBandPressKit('band-1', 'k1', { videoUrls: ['https://youtu.be/x'] }));
    expect(server.rows.pressKits[0]).toMatchObject({ richText: 'new', videoUrls: ['https://youtu.be/x'] });
    expect(api.bandPressKitsByBandId['band-1'][0].richText).toBe('new');
  });

  it('shows a kit restored from the trash straight away', async () => {
    await ready();
    await run(() => api.restoreBandTrashItem('band-1', 'trash-1'));
    expect(api.bandPressKitsByBandId['band-1']).toHaveLength(1);
  });
});

it('forgets a band as soon as you leave it', async () => {
  server.rows.songs = [{ id: 'a', title: 'Song' }];
  await ready();
  expect(await run(() => api.leaveBand('band-1'))).toBeNull();
  expect(api.bands).toEqual([]);
  expect(api.bandSongsByBandId['band-1']).toBeUndefined();
});
