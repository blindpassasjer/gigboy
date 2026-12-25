import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BandGigsPage from './BandGigsPage';
import type { Gig, GigAvailability } from '../types';

const day = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * day).toISOString();
const gig = (id: string, extra: Partial<Gig> = {}): Gig => ({
  id, kind: 'gig', title: `Gig ${id}`, startsAt: at(Number(id)), status: 'confirmed', ...extra,
});

const mocks = vi.hoisted(() => ({
  listGigs: vi.fn(),
  update: vi.fn(),
  setAnswer: vi.fn(),
  confirm: vi.fn(),
  toastError: vi.fn(),
  answers: [] as unknown[],
  cached: [] as unknown[],
}));

vi.mock('../lib/dataClient', () => {
  const none = { list: async () => [] };
  return {
    dataClient: {
      bandGigs: { list: mocks.listGigs, update: mocks.update },
      bandSetlists: none, bandSongLists: none, bandPressKits: none, bandRiders: none,
      calendarFeed: { get: async () => null },
      gigAvailability: { list: async () => mocks.answers, set: mocks.setAnswer },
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
  mocks.answers = [];
  mocks.listGigs.mockImplementation(async () => mocks.cached);
  mocks.update.mockImplementation(async (_: string, item: Gig) => item);
  mocks.setAnswer.mockResolvedValue(undefined);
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

  it('takes back only the answer that failed to save', async () => {
    let fail: (error: Error) => void = () => {};
    mocks.setAnswer.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    await openPage();
    const yes = () => screen.getAllByRole('button', { name: 'Yes' });
    fireEvent.click(yes()[0]);
    fireEvent.click(yes()[1]);
    fail(new Error('offline'));
    await waitFor(() => expect(yes()[0].getAttribute('aria-pressed')).toBe('false'));
    expect(yes()[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('shows what bandmates answered when the app is opened again', async () => {
    await openPage();
    mocks.answers = [{ gigId: '1', userId: 'anna', status: 'maybe', updatedAt: at(0) } satisfies GigAvailability];
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Maybe' })[0].getAttribute('aria-pressed')).toBe('true'));
  });
});
