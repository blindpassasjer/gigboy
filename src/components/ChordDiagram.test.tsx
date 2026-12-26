import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ChordDiagram from './ChordDiagram';

afterEach(cleanup);

function renderPiano(chord: string) {
  render(
    <ChordDiagram chord={chord} instrument="piano" anchorRect={new DOMRect(0, 0, 10, 10)} onClose={() => {}} />,
  );
}

function shownOctaves(): number {
  return Number(document.querySelector('.piano-diagram')?.getAttribute('data-octaves'));
}

describe('ChordDiagram piano octaves', () => {
  it('pads a one-octave chord to two octaves', () => {
    renderPiano('C');
    expect(shownOctaves()).toBe(2);
  });

  it('shows two octaves for a chord crossing one octave boundary', () => {
    renderPiano('G7');
    expect(shownOctaves()).toBe(2);
  });

  it('shows three octaves only when the chord touches three', () => {
    renderPiano('Bm9'); // B3–C#5
    expect(shownOctaves()).toBe(3);
  });

  it('drops an empty lowest octave in a high inversion', () => {
    renderPiano('B7');
    fireEvent.click(screen.getByLabelText('Inverted chords'));
    fireEvent.click(screen.getByRole('button', { name: '3rd inv' })); // A4–F#5
    expect(shownOctaves()).toBe(2);
  });

  it('puts the ninth lowest in the last inversion of a ninth chord', () => {
    renderPiano('Cadd9');
    fireEvent.click(screen.getByLabelText('Inverted chords'));
    fireEvent.click(screen.getByRole('button', { name: '3rd inv' }));
    const keys = [...document.querySelectorAll<HTMLElement>('.piano-diagram > div')];
    // White keys come first, left to right. The lowest C isn't part of this voicing.
    const lowest = keys.findIndex((key) => key.style.background !== keys[0].style.background);
    expect(lowest).toBe(1); // D, the second white key
  });
});
