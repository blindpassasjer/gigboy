import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BandSetlistConcertPage from './BandSetlistConcertPage';
import type { Setlist, Song } from '../types';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => (
      <a href={to} {...props}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
    useParams: () => ({ bandId: 'band-1', setlistId: 'setlist-1' }),
    useLocation: () => ({ pathname: '/bands/band-1/setlists/setlist-1/concert', search: '', hash: '', state: null, key: 'default' }),
  };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', username: 'owner' } }),
}));

const songs: Song[] = [
  { id: 'song-1', title: 'Opener', language: 'en', chordpro: '[G]One' },
  { id: 'song-2', title: 'Second Set Opener', language: 'en', chordpro: '[C]Two', key: 'D' },
];
const twoSets: Setlist = {
  id: 'setlist-1',
  name: 'Two sets',
  songIds: ['song-1', 'break:b1', 'song-2'],
  breaks: { 'break:b1': { minutes: 15 } },
};

let setlist = twoSets;
let session: { mode: string; state: { songIndex: number } | null } = { mode: 'solo', state: null };
const refreshBandSetlists = vi.fn(async () => {});
const refreshBandSongs = vi.fn(async () => {});

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bands: [{
      id: 'band-1',
      name: 'Crew Band',
      ownerId: 'user-1',
      memberIds: ['user-1'],
      memberRoles: { 'user-1': 'editor' },
      memberEmails: {},
      memberUsernames: {},
      memberFullNames: {},
      memberAvatars: {},
      createdAt: '2026-01-01T00:00:00.000Z',
    }],
    bandSetlistsByBandId: { 'band-1': [setlist] },
    bandSongsByBandId: { 'band-1': songs },
    refreshBandSetlists,
    refreshBandSongs,
    updateBandSong: vi.fn(),
  }),
}));

vi.mock('../hooks/useSetlistSession', () => ({ useSetlistSession: () => session }));
vi.mock('../hooks/useSongHandNotes', () => ({
  useSongHandNotes: () => ({
    visibleNotes: [], saveState: 'idle',
    authors: [], visibleAuthorIds: [], showAll: vi.fn(), toggleVisibleAuthor: vi.fn(),
  }),
}));
vi.mock('../utils/songMedia', () => ({ parseSongMedia: () => null }));
vi.mock('../lib/userColors', () => ({ getUserNoteColor: () => '#22c55e' }));
vi.mock('../utils/anchoredToast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../components/ChordDisplay', () => ({ default: () => <div data-testid="chord-display" /> }));
vi.mock('../components/ChordDiagram', () => ({ default: () => null }));
vi.mock('../components/VisualTuner', () => ({ default: () => <div /> }));
vi.mock('../components/LyricHandNotesOverlay', () => ({ default: () => null }));

describe('BandSetlistConcertPage set breaks', () => {
  beforeEach(() => {
    localStorage.setItem('gigboy.concert.quickMenuIntroSeen', '1');
  });

  afterEach(() => {
    cleanup();
    localStorage.removeItem('gigboy.concert.quickMenuIntroSeen');
  });

  it('turns from the end of a set to the break screen, then to the next set', async () => {
    render(<BandSetlistConcertPage />);
    expect(await screen.findByRole('heading', { name: /Opener/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Break' })).toHaveTextContent('Break · 15 min');

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const breakScreen = await screen.findByRole('dialog', { name: /Break/ });
    expect(breakScreen).toHaveTextContent('15:00');
    expect(breakScreen).toHaveTextContent('Set 2 opens with');
    expect(breakScreen).toHaveTextContent('Second Set Opener');

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.queryByRole('dialog', { name: /Break/ })).toBeNull();
    expect(await screen.findByRole('heading', { name: /Second Set Opener/ })).toBeInTheDocument();
  });

  it('closes the break screen with Escape and stays on the song', async () => {
    render(<BandSetlistConcertPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start Break' }));
    expect(await screen.findByRole('dialog', { name: /Break/ })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Break/ })).toBeNull();
    expect(screen.getByRole('heading', { name: /Opener/ })).toBeInTheDocument();
  });
});

describe('BandSetlistConcertPage when the setlist is changed elsewhere', () => {
  afterEach(() => {
    cleanup();
    setlist = twoSets;
    session = { mode: 'solo', state: null };
  });

  it('fetches the setlist on opening, even when an older copy is at hand', () => {
    refreshBandSetlists.mockClear();
    refreshBandSongs.mockClear();
    render(<BandSetlistConcertPage />);
    expect(refreshBandSetlists).toHaveBeenCalledWith('band-1');
    expect(refreshBandSongs).toHaveBeenCalledWith('band-1');
  });

  it('stays on the song being played when it gets another place in the list', async () => {
    const { rerender } = render(<BandSetlistConcertPage />);
    expect(await screen.findByRole('heading', { name: /^(?!.*Second).*Opener/ })).toBeInTheDocument();

    setlist = { ...twoSets, songIds: ['song-2', 'song-1'], breaks: undefined };
    rerender(<BandSetlistConcertPage />);

    expect(await screen.findByRole('heading', { name: /^(?!.*Second).*Opener/ })).toBeInTheDocument();
    expect(screen.getAllByText('2/2').length).toBeGreaterThan(0);
  });

  it('checks the setlist again at each song while playing with the band', () => {
    // jsdom has no animations; the page turn asks for one.
    Element.prototype.animate ??= vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }) as unknown as Animation);
    session = { mode: 'follow', state: { songIndex: 0 } };
    const { rerender } = render(<BandSetlistConcertPage />);
    refreshBandSetlists.mockClear();
    session = { mode: 'follow', state: { songIndex: 1 } };
    rerender(<BandSetlistConcertPage />);
    expect(refreshBandSetlists).toHaveBeenCalledTimes(1);
  });

  it('fetches a song that was added to the library and the setlist meanwhile', () => {
    const { rerender } = render(<BandSetlistConcertPage />);
    refreshBandSongs.mockClear();
    setlist = { ...twoSets, songIds: [...twoSets.songIds, 'new-song'] };
    rerender(<BandSetlistConcertPage />);
    rerender(<BandSetlistConcertPage />);
    expect(refreshBandSongs).toHaveBeenCalledTimes(1);
  });
});
