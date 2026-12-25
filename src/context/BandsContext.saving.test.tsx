import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BandsProvider, useBands } from './BandsContext';
import type { Setlist, Song, SongList } from '../types';

type Item = { id: string };

/** The band's data on the server. `broken` answers in place of the next save of that kind. */
const server = vi.hoisted(() => {
  const data = {} as Record<'songs' | 'songLists' | 'setlists', Item[]>;
  const broken = {} as Record<string, (() => Promise<never>) | undefined>;
  const answer = async <T,>(kind: string, save: () => T): Promise<T> => {
    const fail = broken[kind];
    broken[kind] = undefined;
    if (fail) await fail();
    return save();
  };
  const save = (kind: keyof typeof data) => (id: string, changes: Partial<Item>) => answer(kind, () => {
    data[kind] = data[kind].map((item) => (item.id === id ? { ...item, ...changes } : item));
    return data[kind].find((item) => item.id === id);
  });
  const client = (kind: keyof typeof data) => ({
    list: async () => structuredClone(data[kind]),
    update: (_bandId: string, item: Item) => save(kind)(item.id, item),
    patch: (_bandId: string, id: string, changes: Partial<Item>) => save(kind)(id, changes),
    remove: (_bandId: string, id: string) => answer(kind, () => { data[kind] = data[kind].filter((item) => item.id !== id); }),
  });
  return { data, broken, answer, client };
});

const song = (id: string) => ({ id, title: id, chordpro: `[G]${id}` }) as unknown as Song;

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', username: 'owner', email: 'o@example.com' } }),
}));

vi.mock('../lib/dataClient', () => ({
  dataClient: {
    bands: {
      list: async () => [{
        id: 'band-1', name: 'Band', ownerId: 'user-1', memberIds: ['user-1'], memberRoles: { 'user-1': 'editor' },
        memberEmails: {}, memberUsernames: {}, memberFullNames: {}, memberAvatars: {}, createdAt: '2026-01-01T00:00:00.000Z',
      }],
      update: () => server.answer('bands', () => undefined),
    },
    bandSongs: server.client('songs'),
    bandSongLists: server.client('songLists'),
    bandSetlists: server.client('setlists'),
  },
}));

let api: ReturnType<typeof useBands>;
function Probe() {
  api = useBands();
  return null;
}

const songs = () => api.bandSongsByBandId['band-1'];
const songLists = () => Object.fromEntries(api.bandSongListsByBandId['band-1'].map((list) => [list.id, list.songIds]));
const names = (kind: 'bandSongListsByBandId' | 'bandSetlistsByBandId') => api[kind]['band-1'].map((item) => item.name);

/** Makes the next save of this kind hang, until it is told to fail. */
function pending(kind: string) {
  let fail!: () => void;
  const failed = new Promise<never>((_, reject) => { fail = () => reject(new Error('No connection')); });
  failed.catch(() => {});
  server.broken[kind] = () => failed;
  return { fail };
}

beforeEach(async () => {
  server.data.songs = ['a', 'b', 'c'].map(song);
  server.data.songLists = [
    { id: 'list-1', name: 'Covers', songIds: ['a', 'b'] }, { id: 'list-2', name: 'Originals', songIds: ['c'] },
  ] as SongList[];
  server.data.setlists = [
    { id: 'set-1', name: 'Friday', songIds: ['a', 'b'] }, { id: 'set-2', name: 'Saturday', songIds: ['c'] },
  ] as Setlist[];
  render(<BandsProvider><Probe /></BandsProvider>);
  await waitFor(() => expect(api.bands).toHaveLength(1));
  await act(async () => {
    await Promise.all([
      api.refreshBandSongs('band-1'), api.refreshBandSongLists('band-1'), api.refreshBandSetlists('band-1'),
    ]);
  });
});

describe('a change that could not be saved', () => {
  it('is taken back, and the reason given', async () => {
    pending('songs').fail();
    pending('bands').fail();
    await act(async () => {
      expect(await api.updateBandSong('band-1', { ...song('a'), title: 'New' })).toBe('No connection');
      expect(await api.renameBand('band-1', 'New')).toBe('No connection');
    });
    expect(songs().map((s) => s.title)).toEqual(['a', 'b', 'c']);
    expect(api.bands[0].name).toBe('Band');
  });

  it('puts a song that could not be deleted back in its place, and not in the trash', async () => {
    const saving = pending('songs');
    let result!: Promise<string | null>;
    act(() => { result = api.removeSongFromBandLibrary('band-1', 'b'); });
    expect(songs().map((s) => s.id)).toEqual(['a', 'c']);
    expect(api.bandTrashByBandId['band-1']).toHaveLength(1);
    await act(async () => { saving.fail(); await result; });
    expect(songs().map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(api.bandTrashByBandId['band-1']).toEqual([]);
  });

  it('does not take another song back with it', async () => {
    const saving = pending('songs');
    let result!: Promise<string | null>;
    act(() => { result = api.updateBandSong('band-1', { ...song('a'), title: 'Lost' }); });
    await act(async () => { await api.updateBandSong('band-1', { ...song('b'), title: 'Kept' }); });
    await act(async () => { saving.fail(); await result; });
    expect(songs().map((s) => s.title)).toEqual(['a', 'Kept', 'c']);
  });

  it('does not take back a newer save of the same song', async () => {
    const saving = pending('songs');
    let results!: Promise<unknown>;
    act(() => {
      results = Promise.all(['First try', 'Second try'].map((title) => api.updateBandSong('band-1', { ...song('a'), title })));
    });
    await act(async () => { saving.fail(); await results; });
    expect(songs()[0].title).toBe('Second try');
  });

  it('does not take another songlist or setlist back with it', async () => {
    const saving = [pending('songLists'), pending('setlists')];
    let results!: Promise<unknown>;
    act(() => {
      results = Promise.all([api.renameBandSongList('band-1', 'list-1', 'Lost'), api.renameBandSetlist('band-1', 'set-1', 'Lost')]);
    });
    await act(async () => {
      await api.renameBandSongList('band-1', 'list-2', 'Kept');
      await api.renameBandSetlist('band-1', 'set-2', 'Kept');
    });
    await act(async () => { saving.forEach((s) => s.fail()); await results; });
    expect(names('bandSongListsByBandId').sort()).toEqual(['Covers', 'Kept']);
    expect(names('bandSetlistsByBandId').sort()).toEqual(['Friday', 'Kept']);
  });
});

it('moves a song from one songlist to another, as the song form does', async () => {
  const { removeSongFromBandSongList, addSongToBandSongList } = api;
  await act(async () => {
    await Promise.all([removeSongFromBandSongList('band-1', 'list-1', 'a'), addSongToBandSongList('band-1', 'list-2', 'a')]);
  });
  expect(songLists()).toEqual({ 'list-1': ['b'], 'list-2': ['c', 'a'] });
});
