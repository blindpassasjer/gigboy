import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Stageplot, StageplotItem } from '../types';
import StageplotEditor from './StageplotEditor';

const guitar: StageplotItem = { id: 'g', kind: 'guitar', label: 'Guitar', x: 0.5, y: 0.5, rotation: 0, channel: '1' };
const plot = { id: 'p', name: 'Plot', items: [guitar], drawingLayers: [] } as unknown as Stageplot;
const save = vi.fn(async (items: StageplotItem[]) => { void items; });

function show() {
  render(<StageplotEditor stageplot={plot} canEdit onRename={vi.fn()} onDelete={vi.fn()} onSaveContent={save} onCopyPublicLink={vi.fn()} />);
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
});
