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
const setlist: Setlist = {
  id: 'setlist-1',
  name: 'Two sets',
  songIds: ['song-1', 'break:b1', 'song-2'],
  breaks: { 'break:b1': { minutes: 15 } },
};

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
    refreshBandSetlists: vi.fn(),
    refreshBandSongs: vi.fn(),
    updateBandSong: vi.fn(),
  }),
}));

vi.mock('../hooks/useSongHandNotes', () => ({
  useSongHandNotes: () => ({
    myStrokes: [], visibleNotes: [], saveMyNotes: vi.fn(), clearMyNotes: vi.fn(), saveState: 'idle',
    authors: [], visibleAuthorIds: [], showAll: vi.fn(), toggleVisibleAuthor: vi.fn(),
    undoStroke: vi.fn(), redoStroke: vi.fn(), canUndo: false, canRedo: false,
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
