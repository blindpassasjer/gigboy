import { cleanup, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import BandSetlistPrintPage from './BandSetlistPrintPage';

const h = vi.hoisted(() => ({ setlists: vi.fn(async () => {}), songs: vi.fn(async () => {}) }));
vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bands: [{ id: 'b1', name: 'Band' }],
    bandSetlistsByBandId: { b1: [{ id: 's1', name: 'Friday', songIds: ['a'] }] },
    bandSongsByBandId: { b1: [{ id: 'a', title: 'Opener', language: 'en', chordpro: '' }] },
    refreshBandSetlists: h.setlists, refreshBandSongs: h.songs,
  }),
}));
afterEach(cleanup);

it('loads the latest setlist and songs when opened, so an old list is not printed', () => {
  render(
    <MemoryRouter initialEntries={['/bands/b1/setlists/s1/print']}>
      <Routes><Route path="/bands/:bandId/setlists/:setlistId/print" element={<BandSetlistPrintPage />} /></Routes>
    </MemoryRouter>,
  );
  expect(h.setlists).toHaveBeenCalledWith('b1');
  expect(h.songs).toHaveBeenCalledWith('b1');
});
