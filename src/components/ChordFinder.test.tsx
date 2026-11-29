import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChordFinder from './ChordFinder';

const auth = vi.hoisted(() => ({
  user: null as { id: string; preferences?: { chordDiagramInstrument?: string } } | null,
}));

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
    expect(container.querySelector('.chord-finder-match--primary')?.textContent).toBe('Em9');
  });

  it('names an inversion after the lowest key, not the lowest note name', () => {
    auth.user = { id: 'u', preferences: { chordDiagramInstrument: 'piano' } };
    const { container } = render(<ChordFinder />);
    // C major with E in the bass: E3 G3 C4.
    press('E3', 'G3', 'C4');
    expect(container.querySelector('.chord-finder-match--primary')?.textContent).toBe('C/E');
  });
});
