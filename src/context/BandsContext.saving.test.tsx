import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BandsProvider, useBands } from './BandsContext';
import type { Setlist, Song, SongList } from '../types';

const { server, noContent } = vi.hoisted(() => ({
  server: { songs: vi.fn(), songLists: vi.fn(), setlists: vi.fn(), bands: vi.fn(), removeSong: vi.fn() },
  noContent: async () => undefined,
}));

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
      update: server.bands,
    },
    bandSongs: { list: async () => ['a', 'b', 'c'].map(song), update: server.songs, remove: server.removeSong },
    bandSongLists: {
      list: async () => [
        { id: 'list-1', name: 'Covers', songIds: ['a', 'b'] }, { id: 'list-2', name: 'Originals', songIds: ['c'] },
      ] as SongList[],
      update: server.songLists,
    },
    bandSetlists: {
      list: async () => [
        { id: 'set-1', name: 'Friday', songIds: ['a', 'b'] }, { id: 'set-2', name: 'Saturday', songIds: ['c'] },
      ] as Setlist[],
      update: server.setlists,
    },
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

/** A save that is still on its way, until it is told how it went. */
function pending(mock: typeof server.songs) {
  let fail!: () => void;
  mock.mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error('No connection')); }));
  return { fail: () => fail() };
}

beforeEach(async () => {
  Object.values(server).forEach((mock) => mock.mockReset().mockImplementation(noContent));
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
    server.songs.mockRejectedValue(new Error('No connection'));
    server.bands.mockRejectedValue(new Error('No connection'));
    await act(async () => {
      expect(await api.updateBandSong('band-1', { ...song('a'), title: 'New' })).toBe('No connection');
      expect(await api.renameBand('band-1', 'New')).toBe('No connection');
    });
    expect(songs().map((s) => s.title)).toEqual(['a', 'b', 'c']);
    expect(api.bands[0].name).toBe('Band');
  });

  it('puts a song that could not be deleted back in its place, and not in the trash', async () => {
    const saving = pending(server.removeSong);
    let result!: Promise<string | null>;
    act(() => { result = api.removeSongFromBandLibrary('band-1', 'b'); });
    expect(songs().map((s) => s.id)).toEqual(['a', 'c']);
    expect(api.bandTrashByBandId['band-1']).toHaveLength(1);
    await act(async () => { saving.fail(); await result; });
    expect(songs().map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(api.bandTrashByBandId['band-1']).toEqual([]);
  });

  it('does not take another song back with it', async () => {
    const saving = pending(server.songs);
    let result!: Promise<string | null>;
    act(() => { result = api.updateBandSong('band-1', { ...song('a'), title: 'Lost' }); });
    await act(async () => { await api.updateBandSong('band-1', { ...song('b'), title: 'Kept' }); });
    await act(async () => { saving.fail(); await result; });
    expect(songs().map((s) => s.title)).toEqual(['a', 'Kept', 'c']);
  });

  it('does not take back a newer save of the same song', async () => {
    const saving = pending(server.songs);
    let result!: Promise<string | null>;
    act(() => { result = api.updateBandSong('band-1', { ...song('a'), title: 'First try' }); });
    await act(async () => { await api.updateBandSong('band-1', { ...song('a'), title: 'Second try' }); });
    await act(async () => { saving.fail(); await result; });
    expect(songs()[0].title).toBe('Second try');
  });

  it('does not take another songlist or setlist back with it', async () => {
    const saving = [pending(server.songLists), pending(server.setlists)];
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
