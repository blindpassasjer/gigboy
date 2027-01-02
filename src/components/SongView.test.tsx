import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SongView from './SongView';
import type { Song } from '../types';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  location: { state: null as { backTo?: string; backLabel?: string; bandId?: string } | null },
  updateBandSong: vi.fn(),
  saveBandSongTranspose: vi.fn(),
  saveMyCapo: vi.fn(),
  preferences: {} as { instrumentKey?: string; showInstrumentKey?: boolean },
  updatePreferences: vi.fn(),
  bands: [] as unknown[],
  removeSongFromBandLibrary: vi.fn(),
  showConfirmToast: vi.fn(),
  showPromptToast: vi.fn(),
  toast: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
    useLocation: () => mocks.location,
  };
});

vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bands: mocks.bands,
    bandSongListsByBandId: {},
    bandSetlistsByBandId: {},
    updateBandSong: mocks.updateBandSong,
    saveBandSongTranspose: mocks.saveBandSongTranspose,
    addSongToBandSongList: vi.fn(),
    removeSongFromBandSongList: vi.fn(),
    addSongToBandSetlist: vi.fn(),
    removeSongFromBandSetlist: vi.fn(),
    removeSongFromBandLibrary: mocks.removeSongFromBandLibrary,
  }),
}));

vi.mock('../lib/songMemberPrefs', () => ({
  loadMyCapo: () => Promise.resolve({ fret: 0, movesSong: false, movedFrom: 0 }),
  saveMyCapo: mocks.saveMyCapo,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', preferences: mocks.preferences },
    updatePreferences: mocks.updatePreferences,
  }),
}));

vi.mock('../hooks/useSongHandNotes', () => ({
  useSongHandNotes: () => ({
    notes: [],
    visibleNotes: [],
    saveState: 'idle',
    authors: [],
    visibleAuthorIds: [],
    showAll: vi.fn(),
    showMineOnly: vi.fn(),
    toggleVisibleAuthor: vi.fn(),
  }),
}));

vi.mock('../hooks/useSongRecordings', () => ({
  useSongRecordings: () => ({
    recordings: [],
  }),
}));

vi.mock('../hooks/useSongAttachments', () => ({
  useSongAttachments: () => ({
    attachments: [],
  }),
}));

vi.mock('../utils/toastDialogs', () => ({
  showConfirmToast: mocks.showConfirmToast,
  showPromptToast: mocks.showPromptToast,
}));

vi.mock('../utils/anchoredToast', () => {
  const toast = Object.assign(mocks.toast, {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  });
  return { default: toast };
});

vi.mock('../utils/songMedia', () => ({
  parseSongMedia: () => null,
}));

vi.mock('./ChordDisplay', () => ({
  default: () => <div data-testid="chord-display" />,
}));

vi.mock('./ChordDiagram', () => ({
  default: () => null,
}));

vi.mock('./LanguageBadge', () => ({
  default: () => <span>lang</span>,
}));

vi.mock('./VisualMetronome', () => ({
  default: () => <div />,
}));

vi.mock('./VisualTuner', () => ({
  default: () => <div />,
}));

vi.mock('./SongHandNotesOverlay', () => ({
  default: () => <div />,
}));

vi.mock('./SongMediaPlayer', () => ({
  default: () => <div />,
}));

vi.mock('./SongRecorder', () => ({
  default: () => <div />,
}));

const baseSong: Song = {
  id: 'song-1',
  title: 'My Song',
  language: 'en',
  chordpro: '[G]Hello',
};

describe('SongView actions', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.updateBandSong.mockReset();
    mocks.removeSongFromBandLibrary.mockReset();
    mocks.showConfirmToast.mockReset();
    mocks.showPromptToast.mockReset();
    mocks.toast.mockReset();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    mocks.location.state = null;
    mocks.bands = [];
    mocks.preferences = {};
    mocks.saveBandSongTranspose.mockReset().mockResolvedValue(null);
    mocks.saveMyCapo.mockReset().mockImplementation((_band: string, _song: string, capo: unknown) => Promise.resolve(capo));
  });

  it('moves the key for the band and the capo only for this member', async () => {
    render(<SongView song={{ ...baseSong, preferredTranspose: 1 }} bandId="band-1" />);
    fireEvent.click(screen.getByLabelText('Transpose up for the band'));
    expect(mocks.saveBandSongTranspose).toHaveBeenCalledWith('band-1', 'song-1', 2);

    fireEvent.click(screen.getByLabelText('Increase capo'));
    await waitFor(() => expect(mocks.saveMyCapo).toHaveBeenCalledWith('band-1', 'song-1', { fret: 1, movesSong: false, movedFrom: 0 }));
    expect(mocks.saveBandSongTranspose).toHaveBeenCalledTimes(1);
    expect(mocks.updateBandSong).not.toHaveBeenCalled();
  });

  it('lets a viewer set a capo but not the key', () => {
    mocks.bands = [{ id: 'band-1', memberIds: ['user-1'], memberRoles: { 'user-1': 'viewer' } }];
    render(<SongView song={baseSong} bandId="band-1" />);
    expect(screen.getByLabelText('Transpose up for the band')).toBeDisabled();
    expect(screen.queryByLabelText('Capo moves the song')).toBeNull();
    fireEvent.click(screen.getByLabelText('Increase capo'));
    expect(mocks.saveBandSongTranspose).not.toHaveBeenCalled();
  });

  it('moves the key along with a capo that moves the song', async () => {
    render(<SongView song={baseSong} bandId="band-1" />);
    expect(screen.getByLabelText('Capo moves the song')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('Capo moves the song'));
    fireEvent.click(screen.getByLabelText('Increase capo'));
    expect(mocks.saveBandSongTranspose).toHaveBeenCalledWith('band-1', 'song-1', 1);
    await waitFor(() => expect(mocks.saveMyCapo).toHaveBeenCalledWith('band-1', 'song-1', { fret: 1, movesSong: true, movedFrom: 0 }));
  });

  it('shows a trumpet player the key and chords they read, in place of the capo', () => {
    mocks.preferences = { instrumentKey: 'Bb' };
    const song = { ...baseSong, key: 'Eb', preferredTranspose: 2, chordpro: '[Eb]One [Bb]two' };
    const { container } = render(<SongView song={song} bandId="band-1" />);
    // The band plays in F, two up from E flat; a trumpet reads that as G.
    expect(container.querySelector('.key-stepper--readout')).toHaveTextContent('G');
    expect(screen.getByText('You read (B♭)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Increase capo')).toBeNull();
  });

  it('lets a horn player switch to the band\'s chords, and back when saving fails', async () => {
    mocks.preferences = { instrumentKey: 'Bb' };
    let answer: (error: string | null) => void = () => {};
    mocks.updatePreferences.mockReset().mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    render(<SongView song={{ ...baseSong, key: 'C' }} bandId="band-1" />);
    const box = screen.getByRole('checkbox', { name: 'You read (B♭)' });
    expect(box).toBeChecked();

    fireEvent.click(box);
    expect(mocks.updatePreferences).toHaveBeenCalledWith({ showInstrumentKey: false });
    expect(box).not.toBeChecked();
    answer('Offline');
    await waitFor(() => expect(box).toBeChecked());
    expect(mocks.toastError).toHaveBeenCalledWith('Offline');
  });

  it('passes song page state to edit navigation', () => {
    const state = { backTo: '/bands/band-1/library', backLabel: 'Band library', bandId: 'band-1' };
    mocks.location.state = state;

    render(<SongView song={baseSong} bandId="band-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit My Song' }));

    expect(mocks.navigate).toHaveBeenCalledWith('/songs/song-1/edit', { state });
  });

  it('deletes from band library when viewed in band context', async () => {
    const state = { backTo: '/bands/band-1/library', backLabel: 'Band library', bandId: 'band-1' };
    mocks.location.state = state;
    mocks.showConfirmToast.mockResolvedValue(true);
    mocks.removeSongFromBandLibrary.mockResolvedValue(null);

    render(<SongView song={{ ...baseSong }} bandId="band-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete song' }));

    await waitFor(() => {
      expect(mocks.removeSongFromBandLibrary).toHaveBeenCalledWith('band-1', 'song-1');
    });
    expect(mocks.navigate).toHaveBeenCalledWith('/bands/band-1/library', { state });
  });

  it('renames band song through band updater', async () => {
    mocks.showPromptToast.mockResolvedValue('Renamed Song');
    mocks.updateBandSong.mockResolvedValue(null);

    render(<SongView song={{ ...baseSong }} bandId="band-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Rename My Song' }));

    await waitFor(() => {
      expect(mocks.updateBandSong).toHaveBeenCalledWith(
        'band-1',
        expect.objectContaining({ id: 'song-1', title: 'Renamed Song' })
      );
    });
  });
});
