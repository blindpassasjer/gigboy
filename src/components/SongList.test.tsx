import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Song } from '../types';
import SongList from './SongList';

const rendered = vi.hoisted(() => ({ titles: [] as string[] }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('./SongMetaBadges', () => ({
  default: ({ song }: { song: Song }) => { rendered.titles.push(song.title); return null; },
}));

const songs = ['Wonderwall', 'Creep', 'Angie'].map((title) => (
  { id: title, title, language: 'en', chordpro: `[G]${title} lyrics` } as Song
));
const titles = () => [...document.querySelectorAll('.song-card-title')].map((node) => node.textContent);
const search = (text: string) => fireEvent.change(document.querySelector('.search-input')!, { target: { value: text } });
const show = (onDeleteSong = vi.fn()) => render(
  <MemoryRouter><SongList songs={songs} listName="Band" onDeleteSong={onDeleteSong} /></MemoryRouter>,
);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  rendered.titles = [];
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('sorts the songs, and searching keeps the order', () => {
  show();
  expect(titles()).toEqual(['Angie', 'Creep', 'Wonderwall']);
  search('e');
  expect(titles()).toEqual(['Angie', 'Creep', 'Wonderwall']);
  search('cr');
  expect(titles()).toEqual(['Creep']);
  search('');
  expect(titles()).toEqual(['Angie', 'Creep', 'Wonderwall']);
});

it('does not render songs again that stay in the list', () => {
  show();
  rendered.titles = [];
  search('an');
  expect(titles()).toEqual(['Angie']);
  expect(rendered.titles).toEqual([]);
});

it('deletes with the callback from the latest render', () => {
  const [first, second] = [vi.fn(), vi.fn()];
  const { rerender } = show(first);
  rerender(<MemoryRouter><SongList songs={songs} listName="Band" onDeleteSong={second} /></MemoryRouter>);
  fireEvent.click(screen.getAllByTitle(/delete/i)[0]);
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledWith(expect.objectContaining({ title: 'Angie' }));
});

it('shows the first lyrics on cards', () => {
  localStorage.setItem('gigboy-view-mode', 'cards');
  show();
  expect(screen.getByText('Creep lyrics')).toBeTruthy();
});
