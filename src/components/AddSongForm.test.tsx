import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AddSongForm from './AddSongForm';
import toast from '../utils/anchoredToast';
import type { Song } from '../types';

vi.mock('../utils/anchoredToast', () => ({
  default: vi.fn(),
}));

describe('AddSongForm', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderAddFromLibrary() {
    const router = createMemoryRouter(
      [
        { path: '/library', element: <div>Library page</div> },
        { path: '/add', element: <AddSongForm onSave={vi.fn().mockResolvedValue(null)} /> },
      ],
      { initialEntries: ['/library', '/add'], initialIndex: 1 },
    );
    return render(<RouterProvider router={router} />);
  }

  it('cancels an untouched form without asking', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    renderAddFromLibrary();

    fireEvent.click(screen.getAllByRole('button', { name: /cancel/i })[0]);

    await screen.findByText('Library page');
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('asks before discarding a dirty form on Escape', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAddFromLibrary();

    fireEvent.change(screen.getByPlaceholderText('Song title'), { target: { value: 'Draft' } });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByPlaceholderText('Song title')).toHaveValue('Draft');

    fireEvent.keyDown(window, { key: 'Escape' });
    await screen.findByText('Library page');
  });

  it('does not show unsaved changes warning when saving and navigating', async () => {
    const onSave = vi.fn().mockResolvedValue(null);

    const randomUuidSpy = vi
      .spyOn(globalThis.crypto, 'randomUUID')
      .mockReturnValue('00000000-0000-4000-8000-000000000000');

    const router = createMemoryRouter(
      [
        {
          path: '/add',
          element: <AddSongForm onSave={onSave} />,
        },
        {
          path: '/songs/:songId',
          element: <div>Song page</div>,
        },
      ],
      {
        initialEntries: ['/add'],
      }
    );

    const { container } = render(<RouterProvider router={router} />);

    fireEvent.change(screen.getByPlaceholderText('Song title'), {
      target: { value: 'Amazing Grace' },
    });

    const chordproField = container.querySelector('textarea');
    if (!chordproField) {
      throw new Error('Expected chordpro textarea to be present.');
    }

    fireEvent.change(chordproField, {
      target: { value: '[G]Amazing grace' },
    });

    fireEvent.click(screen.getAllByRole('button', { name: /save song/i })[0]);

    await screen.findByText('Song page');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalledWith('You have unsaved changes.', { icon: '!' });
    expect(toast).not.toHaveBeenCalled();

    randomUuidSpy.mockRestore();
  });

  it('parses pasted chord sheets automatically', () => {
    const onSave = vi.fn().mockResolvedValue(null);

    const router = createMemoryRouter(
      [
        {
          path: '/add',
          element: <AddSongForm onSave={onSave} />,
        },
      ],
      {
        initialEntries: ['/add'],
      }
    );

    const { container } = render(<RouterProvider router={router} />);

    const chordproField = container.querySelector('textarea');
    if (!chordproField) {
      throw new Error('Expected chordpro textarea to be present.');
    }

    fireEvent.paste(chordproField, {
      clipboardData: {
        getData: (type: string) => (type === 'text/plain'
          ? 'Amazing Grace\nby Traditional\n\n[ch]G[/ch]Amazing [ch]C[/ch]grace, how [ch]G[/ch]sweet the [ch]D[/ch]sound'
          : ''),
      },
    });

    expect(screen.getByPlaceholderText('Song title')).toHaveValue('');
    expect(screen.getByPlaceholderText('Artist / band')).toHaveValue('');
    expect((chordproField as HTMLTextAreaElement).value).toContain('[G]');
    expect(screen.getByText('Pasted content was parsed automatically.')).toBeInTheDocument();
    expect(screen.getByText('Detected source format: Ultimate Guitar.')).toBeInTheDocument();
  });

  it('leaves a word pasted into a chart to the browser, so the cursor and undo keep working', () => {
    const { container } = renderAddFromLibrary();
    const chart = container.querySelector('textarea')!;
    fireEvent.change(chart, { target: { value: '[G]Amazing\nhow sweet' } });
    const paste = (text: string) => fireEvent.paste(chart, { clipboardData: { getData: () => text } });
    // fireEvent returns false when the default (the browser's own paste) was prevented.
    expect(paste('grace')).toBe(true);
    expect(paste('G   C\nThat saved')).toBe(false);
  });

  it('hides the parse button in edit mode', () => {
    const onSave = vi.fn().mockResolvedValue(null);
    const initialSong: Song = {
      id: 'song-1',
      title: 'Existing Song',
      chordpro: '[G]Existing',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      language: 'en',
      tags: [],
    };

    const router = createMemoryRouter(
      [
        {
          path: '/edit',
          element: <AddSongForm onSave={onSave} initialSong={initialSong} mode="edit" />,
        },
      ],
      {
        initialEntries: ['/edit'],
      }
    );

    const { container } = render(<RouterProvider router={router} />);

    expect(within(container).queryByRole('button', { name: /parse/i })).not.toBeInTheDocument();
  });

  it('saves one edit at a time, each against what the last save left behind', async () => {
    const answers: Array<(error: string | null) => void> = [];
    const onSave = vi.fn<(song: Song, base?: Song) => Promise<string | null>>(() => new Promise<string | null>((resolve) => { answers.push(resolve); }));
    const initialSong: Song = { id: 'song-1', title: 'First', chordpro: '[G]la', language: 'en', tags: [] };
    const router = createMemoryRouter(
      [{ path: '/edit', element: <AddSongForm onSave={onSave} initialSong={initialSong} mode="edit" /> }],
      { initialEntries: ['/edit'] },
    );
    render(<RouterProvider router={router} />);
    const title = screen.getByPlaceholderText('Song title');

    fireEvent.change(title, { target: { value: 'Second' } });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(onSave.mock.calls[0].map((song) => song?.title)).toEqual(['Second', 'First']);

    // Changed back while the first save is still on its way.
    fireEvent.change(title, { target: { value: 'First' } });
    answers[0](null);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(onSave.mock.calls[1].map((song) => song?.title)).toEqual(['First', 'Second']);
  });
});
