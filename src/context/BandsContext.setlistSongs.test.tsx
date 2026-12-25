import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BandsProvider, useBands } from './BandsContext';
import type { Setlist } from '../types';

const store = vi.hoisted(() => ({ setlists: [] as Setlist[] }));

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', username: 'owner', email: 'o@example.com' } }),
}));

vi.mock('../lib/dataClient', () => ({
  dataClient: {
    bands: {
      list: vi.fn(async () => [{
        id: 'band-1',
        name: 'Band',
        ownerId: 'user-1',
        memberIds: ['user-1'],
        memberRoles: { 'user-1': 'editor' },
        memberEmails: {},
        memberUsernames: {},
        memberFullNames: {},
        memberAvatars: {},
        createdAt: '2026-01-01T00:00:00.000Z',
      }]),
    },
    bandSetlists: {
      list: vi.fn(async () => store.setlists.map((s) => ({ ...s }))),
      patch: vi.fn(async (_bandId: string, id: string, changes: Partial<Setlist>) => {
        const idx = store.setlists.findIndex((s) => s.id === id);
        store.setlists[idx] = { ...store.setlists[idx], ...changes };
        return { ...store.setlists[idx] };
      }),
    },
  },
}));

let api: ReturnType<typeof useBands>;
function Probe() {
  api = useBands();
  return null;
}

describe('adding a whole songlist to a band setlist', () => {
  beforeEach(() => {
    store.setlists = [{ id: 'setlist-1', name: 'Main', songIds: ['a'] } as Setlist];
  });
  afterEach(() => vi.clearAllMocks());

  it('appends every song in one update', async () => {
    render(<BandsProvider><Probe /></BandsProvider>);
    await waitFor(() => expect(api.bands).toHaveLength(1));
    await act(async () => { await api.refreshBandSetlists('band-1'); });

    await act(async () => {
      await api.addSongsToBandSetlist('band-1', 'setlist-1', ['b', 'c', 'd']);
    });

    expect(store.setlists[0].songIds).toEqual(['a', 'b', 'c', 'd']);
    expect(api.bandSetlistsByBandId['band-1'][0].songIds).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps every song when they are added one after another from the same render', async () => {
    render(<BandsProvider><Probe /></BandsProvider>);
    await waitFor(() => expect(api.bands).toHaveLength(1));
    await act(async () => { await api.refreshBandSetlists('band-1'); });

    // Importing a setlist file does this: one captured handler, awaited in a loop.
    const staleAdd = api.addSongToBandSetlist;
    await act(async () => {
      for (const songId of ['b', 'c', 'd']) {
        await staleAdd('band-1', 'setlist-1', songId);
      }
    });

    expect(store.setlists[0].songIds).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('breaks in a band setlist', () => {
  beforeEach(() => {
    store.setlists = [{ id: 'setlist-1', name: 'Main', songIds: ['a', 'b', 'c'] } as Setlist];
  });
  afterEach(() => vi.clearAllMocks());

  async function ready() {
    render(<BandsProvider><Probe /></BandsProvider>);
    await waitFor(() => expect(api.bands).toHaveLength(1));
    await act(async () => { await api.refreshBandSetlists('band-1'); });
  }

  it('adds a break after a song, edits it, and removes it again', async () => {
    await ready();

    await act(async () => {
      await api.addBreakToBandSetlist('band-1', 'setlist-1', 'a', { minutes: 15 });
    });
    const [first, breakId, ...rest] = store.setlists[0].songIds;
    expect(first).toBe('a');
    expect(breakId).toMatch(/^break:/);
    expect(rest).toEqual(['b', 'c']);
    expect(store.setlists[0].breaks).toEqual({ [breakId]: { minutes: 15 } });

    await act(async () => {
      await api.updateBreakInBandSetlist('band-1', 'setlist-1', breakId, { label: '  Encore ', minutes: 0 });
    });
    expect(store.setlists[0].breaks).toEqual({ [breakId]: { label: 'Encore' } });

    await act(async () => {
      await api.removeSongFromBandSetlist('band-1', 'setlist-1', breakId);
    });
    expect(store.setlists[0].songIds).toEqual(['a', 'b', 'c']);
    expect(store.setlists[0].breaks).toBeUndefined();
  });

  it('adds a break at the end when no song is given', async () => {
    await ready();
    await act(async () => {
      await api.addBreakToBandSetlist('band-1', 'setlist-1', null);
    });
    expect(store.setlists[0].songIds.slice(0, 3)).toEqual(['a', 'b', 'c']);
    expect(store.setlists[0].songIds[3]).toMatch(/^break:/);
  });
});
