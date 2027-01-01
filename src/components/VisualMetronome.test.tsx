import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VisualMetronome from './VisualMetronome';

const pads = () => screen.getAllByRole('button', { name: /^Beat \d+:/ });

describe('VisualMetronome', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the song tempo and a pad for each beat of the bar', () => {
    render(<VisualMetronome tempo={96} timeSignature="3/4" />);
    expect(screen.getByRole('slider', { name: 'Tempo' }).getAttribute('aria-valuenow')).toBe('96');
    expect(screen.getByText('Andante')).toBeTruthy();
    expect(pads().map((p) => p.getAttribute('aria-label'))).toEqual([
      'Beat 1: accent',
      'Beat 2: normal',
      'Beat 3: normal',
    ]);
  });

  it('steps a pad through normal, soft, silent and accent', () => {
    render(<VisualMetronome tempo={96} timeSignature="4/4" />);
    const second = () => pads()[1];
    const levels = [];
    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(second());
      levels.push(second().getAttribute('aria-label'));
    }
    expect(levels).toEqual(['Beat 2: soft', 'Beat 2: silent', 'Beat 2: accent', 'Beat 2: normal']);
  });

  it('changes tempo with the ruler keys and stays in range', () => {
    render(<VisualMetronome tempo={295} />);
    const ruler = screen.getByRole('slider', { name: 'Tempo' });
    fireEvent.keyDown(ruler, { key: 'ArrowRight' });
    expect(ruler.getAttribute('aria-valuenow')).toBe('296');
    fireEvent.keyDown(ruler, { key: 'PageUp' });
    expect(ruler.getAttribute('aria-valuenow')).toBe('300');
    fireEvent.keyDown(ruler, { key: 'Home' });
    expect(ruler.getAttribute('aria-valuenow')).toBe('30');
  });

  it('sets the tempo from taps', () => {
    const now = vi.spyOn(performance, 'now');
    render(<VisualMetronome tempo={96} />);
    const tap = screen.getByRole('button', { name: 'Tap' });
    for (const t of [1000, 1500, 2000]) {
      now.mockReturnValue(t);
      fireEvent.pointerDown(tap, { pointerType: 'touch' });
    }
    now.mockRestore();
    expect(screen.getByRole('slider', { name: 'Tempo' }).getAttribute('aria-valuenow')).toBe('120');
  });

  it('lets you type a tempo', () => {
    render(<VisualMetronome tempo={96} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit tempo/ }));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '142' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('slider', { name: 'Tempo' }).getAttribute('aria-valuenow')).toBe('142');
  });

  const offBeats = () => screen.queryAllByRole('button', { name: /^Beat \d+ “/ }).map((b) => b.getAttribute('aria-label'));

  it('starts with the small beats of the song’s feel, and lets each be tapped on its own', () => {
    const { rerender } = render(<VisualMetronome tempo={96} timeSignature="2/4" feel="eighths" />);
    expect(offBeats()).toEqual(['Beat 1 “&”: soft', 'Beat 2 “&”: soft']);
    for (let i = 0; i < 2; i += 1) fireEvent.click(screen.getByRole('button', { name: /^Beat 2 “&”/ }));
    fireEvent.click(pads()[0]);
    expect(offBeats()).toEqual(['Beat 1 “&”: soft', 'Beat 2 “&”: accent']);
    fireEvent.click(screen.getByRole('radio', { name: 'Sixteenth notes' }));
    expect(offBeats()).toHaveLength(6);
    rerender(<VisualMetronome tempo={96} timeSignature="2/4" />);
    expect(offBeats()).toEqual([]);
  });

  it('lights a swung small beat two thirds into the beat', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const step = (to: number) => act(() => { clock = to; frames.splice(0).forEach((cb) => cb(to)); });
    render(<VisualMetronome tempo={60} timeSignature="4/4" feel="swing" isPlaying />);
    const lit = () => document.querySelector('.metronome-offbeat.is-active')?.getAttribute('aria-label') ?? null;
    step(60 + 600);
    expect(lit()).toBeNull();
    step(60 + 680);
    expect(lit()).toBe('Beat 1 “&”: soft');
    step(60 + 1010);
    expect(lit()).toBeNull();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lights the pads in turn while it plays', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const step = (to: number) => act(() => { clock = to; frames.splice(0).forEach((cb) => cb(to)); });

    render(<VisualMetronome tempo={120} timeSignature="4/4" isPlaying />);
    const active = () => pads().findIndex((p) => p.classList.contains('is-active'));
    step(30);
    expect(active()).toBe(-1); // before the first beat
    step(70);
    expect(active()).toBe(0);
    step(60 + 500 * 1 + 10);
    expect(active()).toBe(1);
    step(60 + 500 * 4 + 10);
    expect(active()).toBe(0);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
