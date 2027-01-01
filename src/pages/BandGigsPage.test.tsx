import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BandGigsPage from './BandGigsPage';
import type { Gig } from '../types';

const day = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * day).toISOString();
const gig = (id: string, extra: Partial<Gig> = {}): Gig => ({
  id, kind: 'gig', title: `Gig ${id}`, startsAt: at(Number(id)), status: 'confirmed', ...extra,
});

const mocks = vi.hoisted(() => ({
  listGigs: vi.fn(),
  update: vi.fn(),
  confirm: vi.fn(),
  toastError: vi.fn(),
  cached: [] as unknown[],
  setlists: [] as unknown[],
}));

vi.mock('../lib/dataClient', () => {
  const none = { list: async () => [] };
  return {
    dataClient: {
      bandGigs: { list: mocks.listGigs, update: mocks.update },
      bandSetlists: { list: async () => mocks.setlists }, bandSongLists: none, bandPressKits: none, bandRiders: none,
      calendarFeed: { get: async () => null },
    },
  };
});
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'anna' } }) }));
vi.mock('../utils/toastDialogs', () => ({ showConfirmToast: mocks.confirm }));
vi.mock('../utils/anchoredToast', () => ({ default: { error: mocks.toastError, success: vi.fn() } }));
vi.mock('../components/OfflineButton', () => ({ default: () => null }));

const bands = [{
  id: 'band-1', name: 'Crew Band', ownerId: 'anna', memberIds: ['anna'], memberRoles: {}, memberEmails: {},
  memberUsernames: { anna: 'anna' }, memberFullNames: {}, memberAvatars: {}, createdAt: '2026-01-01T00:00:00.000Z',
}];
const noop = async () => {};
vi.mock('../context/BandsContext', () => ({
  useBands: () => {
    const [gigs, setGigs] = useState(mocks.cached);
    return {
      bands, loading: false,
      bandToursByBandId: { 'band-1': [] }, bandGigsByBandId: { 'band-1': gigs }, bandSongsByBandId: { 'band-1': [] },
      refreshBandSongs: noop, refreshBandTours: noop, refreshBandGigs: noop,
      updateBandGigsCache: (_: string, change: (prev: unknown[]) => unknown[]) => setGigs(change),
    };
  },
}));

async function openPage() {
  render(
    <MemoryRouter initialEntries={['/bands/band-1/gigs']}>
      <Routes><Route path="/bands/:id/gigs" element={<BandGigsPage />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Edit Gig 1' });
}
const edit = (title: string) => fireEvent.click(screen.getByRole('button', { name: `Edit ${title}` }));
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

beforeEach(() => {
  localStorage.setItem('gigboy-gigs-view', 'cards');
  mocks.cached = [gig('1', { venue: 'Old hall' }), gig('2')];
  mocks.setlists = [];
  mocks.listGigs.mockImplementation(async () => mocks.cached);
  mocks.update.mockImplementation(async (_: string, item: Gig) => item);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

describe('BandGigsPage', () => {
  it('keeps a date field filled while the year is being typed', async () => {
    await openPage();
    edit('Gig 1');
    fireEvent.change(field('Get in'), { target: { value: '0002-05-12T18:30' } });
    expect(field('Get in').value).toBe('0002-05-12T18:30');
  });

  it('keeps what a bandmate changed on the gig since it was loaded', async () => {
    await openPage();
    edit('Gig 1');
    fireEvent.change(field('Title'), { target: { value: 'New name' } });
    mocks.listGigs.mockResolvedValue([gig('1', { venue: 'New hall', notes: 'Bring lights' }), gig('2')]);
    fireEvent.click(screen.getByRole('button', { name: 'Save gig' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][1]).toMatchObject({ title: 'New name', venue: 'New hall', notes: 'Bring lights' });
  });

  it('asks before another gig replaces one being edited', async () => {
    mocks.confirm.mockResolvedValue(false);
    await openPage();
    edit('Gig 1');
    fireEvent.change(field('Title'), { target: { value: 'Half typed' } });
    edit('Gig 2');
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(field('Title').value).toBe('Half typed');
  });

  it('moves to the form when another gig is opened in it', async () => {
    await openPage();
    edit('Gig 1');
    screen.getByRole('button', { name: 'Edit Gig 2' }).focus();
    edit('Gig 2');
    await waitFor(() => expect(document.activeElement).toBe(field('Title')));
    expect(field('Title').value).toBe('Gig 2');
  });

  it('opens the setlist, a call, a mail and a map from the card', async () => {
    mocks.setlists = [{ id: 'set-1', name: 'Main set' }];
    mocks.cached = [gig('1', {
      setlistId: 'set-1', venue: 'Old hall', address: '1 High Street', contactPhone: '+47 400 00 001', contactEmail: 'sam@pub.example',
    })];
    await openPage();
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(await screen.findByRole('link', { name: 'Main set' })).toBeTruthy();
    expect(href('Main set')).toBe('/bands/band-1/setlists/set-1');
    expect(href('+47 400 00 001')).toBe('tel:+4740000001');
    expect(href('sam@pub.example')).toBe('mailto:sam@pub.example');
    expect(href('Old hall, 1 High Street')).toContain('query=Old%20hall%2C%201%20High%20Street');
  });

  it('keeps a gig that is on now under Upcoming', async () => {
    mocks.cached = [gig('1', { startsAt: at(-1 / 24), endsAt: at(1 / 24) })];
    await openPage();
    expect(screen.queryByRole('region', { name: 'Archive' })).toBeNull();
  });

  it('refuses a get-in after the show starts', async () => {
    mocks.cached = [gig('1', { getInAt: at(3) })];
    await openPage();
    edit('Gig 1');
    fireEvent.click(screen.getByRole('button', { name: 'Save gig' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('The get-in must be before the show starts.'));
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
