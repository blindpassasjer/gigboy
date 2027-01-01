import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FindChordsOnline from './FindChordsOnline';

const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href');

describe('FindChordsOnline', () => {
  afterEach(cleanup);

  it("opens the sites' front pages when there is nothing to search for", () => {
    render(<FindChordsOnline title=" " artist="" />);
    expect(href(/Ultimate Guitar/)).toBe('https://www.ultimate-guitar.com/');
    expect(href(/Nortabs/)).toBe('https://nortabs.net/');
    expect(href(/LaCuerda/)).toBe('https://lacuerda.net/');
  });

  it("searches for the song's title and artist, and by title alone on Nortabs", () => {
    render(<FindChordsOnline title="Blåbær & Øl" artist="Trio" />);
    const q = 'Bl%C3%A5b%C3%A6r%20%26%20%C3%98l';
    expect(href(/Ultimate Guitar/)).toBe(`https://www.ultimate-guitar.com/search.php?search_type=title&value=${q}%20Trio`);
    expect(href(/Nortabs/)).toBe(`https://nortabs.net/search/?q=${q}`);
    expect(href(/LaCuerda/)).toBe(`https://acordes.lacuerda.net/busca.php?exp=${q}%20Trio`);
  });

  it('searches for what is typed instead, and Enter does not save the song', () => {
    const onSubmit = vi.fn();
    render(<form onSubmit={onSubmit}><FindChordsOnline title="Old" artist="Name" /></form>);
    const box = screen.getByLabelText('Find chords online', { selector: 'input' });
    fireEvent.change(box, { target: { value: 'danny boy' } });
    expect(href(/Nortabs/)).toBe('https://nortabs.net/search/?q=danny%20boy');
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false);
  });
});
