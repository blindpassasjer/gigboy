import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Stageplot, StageplotItem } from '../types';
import StageplotEditor from './StageplotEditor';

const guitar: StageplotItem = { id: 'g', kind: 'guitar', label: 'Guitar', x: 0.5, y: 0.5, rotation: 0, channel: '1' };
const plot = { id: 'p', name: 'Plot', items: [guitar], drawingLayers: [] } as unknown as Stageplot;
const save = vi.fn(async (items: StageplotItem[]) => { void items; });

function show() {
  render(<StageplotEditor stageplot={plot} canEdit onSaveContent={save} />);
  return screen.getByTitle(/^Guitar —/);
}
// jsdom has no PointerEvent, so a mouse event with the same name carries the position.
const pointer = (el: Element, type: string, clientX: number, clientY: number) =>
  fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));

beforeEach(() => {
  save.mockClear();
  Element.prototype.setPointerCapture = vi.fn();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StageplotEditor', () => {
  it('selects an item without moving or saving it when it is tapped off-centre', () => {
    const item = show();
    pointer(item, 'pointerdown', 110, 58);
    pointer(item, 'pointermove', 111, 59);
    pointer(item, 'pointerup', 111, 59);
    expect([item.style.left, item.style.top]).toEqual(['50%', '50%']);
    expect(save).not.toHaveBeenCalled();
    expect(item.className).toContain('stageplot-item--selected');
  });

  it('moves a dragged item as far as the finger moves', () => {
    const item = show();
    pointer(item, 'pointerdown', 110, 58);
    pointer(item, 'pointermove', 130, 48);
    pointer(item, 'pointerup', 130, 48);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0][0]).toMatchObject({ x: 0.6, y: 0.4 });
  });

  it('does not save when a handle is only touched', () => {
    const item = show();
    pointer(item, 'pointerdown', 100, 50);
    pointer(item, 'pointerup', 100, 50);
    for (const name of ['Rotate item', 'Resize item']) {
      const handle = screen.getByLabelText(name);
      pointer(handle, 'pointerdown', 110, 40);
      pointer(handle, 'pointerup', 110, 40);
    }
    expect(save).not.toHaveBeenCalled();
  });

  const showItems = (items: StageplotItem[], props: Partial<Parameters<typeof StageplotEditor>[0]> = {}) =>
    render(<StageplotEditor stageplot={{ ...plot, items }} canEdit onSaveContent={save} {...props} />);
  const saved = () => save.mock.calls[save.mock.calls.length - 1][0];

  it('saves what is typed in the input list, and only when it changed', () => {
    showItems([guitar]);
    const player = screen.getByRole('textbox', { name: 'Player' });
    fireEvent.change(player, { target: { value: 'Maja' } });
    fireEvent.blur(player);
    expect(saved()).toEqual([{ ...guitar, player: 'Maja' }]);
    save.mockClear();
    fireEvent.blur(player);
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /48 V/ }));
    expect(saved()[0].phantom).toBe(true);
  });

  it('marks a channel used twice, but not an input and a monitor mix with the same number', () => {
    showItems([guitar, { ...guitar, id: 'b', label: 'Bass' }, { ...guitar, id: 'm', kind: 'monitor', label: 'Wedge' }]);
    const marked = screen.getAllByRole('textbox', { name: 'Channel number' }).map((input) => input.getAttribute('aria-invalid'));
    expect(marked).toEqual(['true', 'true', null]);
  });

  it('puts stage gear on the stage without a channel', () => {
    showItems([guitar]);
    fireEvent.click(screen.getByRole('button', { name: 'Stage gear' }));
    fireEvent.click(screen.getByRole('button', { name: /Power/ }));
    expect(saved()[1]).toMatchObject({ kind: 'power', noChannel: true });
  });

  it('shows one part at a time on a phone, and a panel for the tapped item', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('720px'), addEventListener() {}, removeEventListener() {} }));
    try {
      const { rerender } = showItems([guitar], { phoneTab: 'stage' });
      expect(screen.queryByRole('heading', { name: 'Input list' })).toBeNull();
      fireEvent.click(screen.getByTitle(/^Guitar —/));
      const name = within(screen.getByRole('dialog', { name: 'Guitar' })).getByLabelText('Name');
      fireEvent.change(name, { target: { value: 'Telecaster' } });
      fireEvent.blur(name);
      expect(saved()[0].label).toBe('Telecaster');
      rerender(<StageplotEditor stageplot={plot} canEdit phoneTab="list" onSaveContent={save} />);
      expect(screen.getByRole('heading', { name: 'Input list' })).toBeTruthy();
      expect(screen.queryByTitle(/^Guitar —/)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
