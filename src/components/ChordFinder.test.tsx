import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChordFinder from './ChordFinder';

const auth = vi.hoisted(() => ({
  user: null as { id: string; preferences?: { chordDiagramInstrument?: string } } | null,
}));

const playNotes = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../lib/midiPlayer', () => ({ playNotes, preloadSampler: () => Promise.resolve() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: auth.user }),
}));

afterEach(() => {
  cleanup();
  auth.user = null;
});

function press(...keys: string[]) {
  for (const k of keys) fireEvent.click(screen.getByRole('button', { name: k }));
}

describe('ChordFinder', () => {
  it('opens on the instrument from the user preferences', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    render(<ChordFinder />);
    expect(screen.getByRole('button', { name: 'C3' })).toBeTruthy();
  });

  it('opens on guitar when the preference is none', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'none' } };
    render(<ChordFinder />);
    expect(screen.queryByRole('button', { name: 'C3' })).toBeNull();
  });

  it('identifies a two-octave piano voicing with the lowest key as bass', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    const { container } = render(<ChordFinder />);
    // Em9 spread out: E3 B3 D4 F#4 G4.
    press('E3', 'B3', 'D4', 'F#4', 'G4');
    expect(container.querySelector('.chord-finder-name')?.textContent).toBe('Em9');
  });

  it('names an inversion after the lowest key, not the lowest note name', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    const { container } = render(<ChordFinder />);
    // C major with E in the bass: E3 G3 C4.
    press('E3', 'G3', 'C4');
    expect(container.querySelector('.chord-finder-name')?.textContent).toBe('C/E');
  });

  it('marks notes that are not part of the identified chord', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    const { container } = render(<ChordFinder />);
    press('C3', 'E3', 'F3', 'G3');
    expect(container.querySelector('.chord-finder-name')?.textContent).toBe('C');
    const keyClass = (name: string) => screen.getByRole('button', { name }).className;
    expect(keyClass('F3')).toContain('off-chord');
    expect(keyClass('E3')).not.toContain('off-chord');
    expect(screen.getByText(/Not in C/)).toBeTruthy();
  });

  it('marks nothing when every note is in the chord', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    render(<ChordFinder />);
    press('C3', 'E3', 'G3');
    expect(screen.queryByText(/Not in/)).toBeNull();
  });

  it('names and marks nothing on the untouched guitar', () => {
    const { container } = render(<ChordFinder />);
    expect(container.innerHTML).not.toContain('off-chord');
    expect(container.querySelector('.chord-finder-name')?.textContent).toBe('–');
  });

  it('identifies a guitar shape placed on the fretboard and plays its notes', () => {
    const { container } = render(<ChordFinder />);
    // C major: x32010.
    press('Mute string 6 (E)', 'String 5 (A), fret 3', 'String 4 (D), fret 2', 'String 2 (B), fret 1');
    expect(container.querySelector('.chord-finder-name')?.textContent).toBe('C');
    expect(container.querySelector('.chord-finder-notes')?.textContent).toBe('CEG');
    press('Play the chord');
    expect(playNotes).toHaveBeenCalledWith([48, 52, 55, 60, 64], 'strings');
  });

  it('keeps each instrument as you left it, and resets only the one shown', () => {
    const { container } = render(<ChordFinder />);
    const name = () => container.querySelector('.chord-finder-name')?.textContent;
    const show = (instrument: string) => fireEvent.click(screen.getByRole('radio', { name: instrument }));
    press('String 6 (E), fret 3', 'String 5 (A), fret 2', 'String 1 (E), fret 3');
    expect(name()).toBe('G');
    show('Piano');
    expect(name()).toBe('–');
    press('C3', 'E3', 'G3', 'Reset');
    expect(name()).toBe('–');
    show('Guitar');
    expect(name()).toBe('G');
  });

  it('hands the picked name back when choosing a chord for a song', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    const onSelect = vi.fn();
    render(<ChordFinder onSelectChord={onSelect} />);
    press('C3', 'E3', 'G3', 'Use C');
    expect(onSelect).toHaveBeenCalledWith('C');
  });
});
