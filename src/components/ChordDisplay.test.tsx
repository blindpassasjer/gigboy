import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ChordDisplay from './ChordDisplay';

const SONG = [
  '{start_of_verse}',
  '[C]Hello [G]world',
  'No chords on this line',
  '{end_of_verse}',
  '[Am] [F]',
  '{start_of_tab}',
  'e|--0--|',
  '{end_of_tab}',
].join('\n');

const lyrics = (el: HTMLElement) => Array.from(el.querySelectorAll('.lyric-text')).map((n) => n.textContent).join('|');
const chords = (el: HTMLElement) => Array.from(el.querySelectorAll('.chord-name')).map((n) => n.textContent?.trim()).join(' ');

describe('ChordDisplay lyrics / chords visibility', () => {
  afterEach(cleanup);

  it('shows lyrics and chords by default', () => {
    const { container } = render(<ChordDisplay chordpro={SONG} />);
    expect(lyrics(container)).toContain('No chords on this line');
    expect(chords(container)).toContain('C');
    expect(container.querySelector('.tab-block, .tab-content')).toBeTruthy();
  });

  it('hides chords, chords-only lines and tabs for lyrics only', () => {
    const { container } = render(<ChordDisplay chordpro={SONG} showChords={false} />);
    expect(container.querySelector('.chord-display--lyrics-only')).toBeTruthy();
    expect(container.querySelector('.chord-name')).toBeNull();
    expect(container.querySelector('.tab-content')).toBeNull();
    expect(lyrics(container)).toContain('Hello');
    expect(lyrics(container)).toContain('No chords on this line');
    // The [Am] [F] line has no lyrics, so nothing of it is left.
    expect(container.querySelectorAll('.chord-line:not(.chord-line--empty)')).toHaveLength(2);
    expect(container.querySelector('.section-label')?.textContent).toBe('Verse');
  });

  it('lists just the chords for chords only, leaving out lyric-only lines', () => {
    const { container } = render(<ChordDisplay chordpro={SONG} showLyrics={false} />);
    expect(container.querySelector('.chord-display--chords-only')).toBeTruthy();
    expect(container.querySelector('.lyric-text')).toBeNull();
    expect(chords(container)).toBe('C G Am F');
    expect(container.querySelectorAll('.chord-line--chord-only')).toHaveLength(2);
    expect(container.querySelector('.tab-content')).toBeTruthy();
    expect(container.querySelector('.section-label')?.textContent).toBe('Verse');
  });

  it('shows the shapes above the capo, and leaves tab frets alone', () => {
    const { container } = render(<ChordDisplay chordpro={SONG} transpose={2} capo={2} showLyrics={false} />);
    expect(chords(container)).toBe('C G Am F');
    cleanup();
    const capoOnly = render(<ChordDisplay chordpro={SONG} capo={2} showLyrics={false} />).container;
    expect(chords(capoOnly)).toBe('A# F Gm D#');
    expect(capoOnly.querySelector('.tab-content')?.textContent).toContain('0');
  });

  it('draws bars and repeat counts of a chords-only line in the chord row', () => {
    const song = '[Em] [D] | [Am] [Em] (x4)\n| [G] | [C] |';
    const { container } = render(<ChordDisplay chordpro={song} />);
    expect(chords(container)).toBe('Em D | Am Em (x4) | G | C |');
    expect(lyrics(container).trim().replace(/[ |]/g, '')).toBe('');

    // Lyrics only: the line is all notation, so none of it is shown.
    const { container: lyricsOnly } = render(<ChordDisplay chordpro={song} showChords={false} />);
    expect(lyricsOnly.querySelectorAll('.chord-line:not(.chord-line--empty)')).toHaveLength(0);
  });

  it('keeps the spacing typed between the chords of a chords-only line', () => {
    const { container } = render(<ChordDisplay chordpro="[G]        [C]    [D]" />);
    expect([...container.querySelectorAll('.lyric-text')].map((el) => el.textContent)).toEqual([' '.repeat(8), ' '.repeat(4), ' ']);
  });

  it('falls back to lyrics when both are hidden', () => {
    const { container } = render(<ChordDisplay chordpro={SONG} showChords={false} showLyrics={false} />);
    expect(lyrics(container)).toContain('Hello');
  });
});
