import { describe, expect, it } from 'vitest';
import { getToastAnchor, placeByAnchor } from './toastAnchor';

const phone = { width: 390, height: 844 };
const size = { width: 300, height: 100 };

describe('placeByAnchor', () => {
  it('opens below the control, centred on it', () => {
    expect(placeByAnchor({ top: 100, bottom: 140, left: 180, right: 220 }, size, phone)).toEqual({ top: 150, left: 50 });
  });

  it('opens above a control near the bottom', () => {
    expect(placeByAnchor({ top: 780, bottom: 820, left: 180, right: 220 }, size, phone).top).toBe(670);
  });

  it('stays inside the window at the edges, whatever its size', () => {
    expect(placeByAnchor({ top: 100, bottom: 140, left: 350, right: 390 }, { width: 360, height: 100 }, phone).left).toBe(18);
    expect(placeByAnchor({ top: 100, bottom: 140, left: 0, right: 40 }, size, phone).left).toBe(12);
  });

  it('is centred when nothing was pressed', () => {
    expect(placeByAnchor(null, size, phone).left).toBe(45);
  });
});

describe('getToastAnchor', () => {
  it('finds the button around a pressed icon, and remembers it after it is gone', () => {
    document.body.innerHTML = '<button><svg><path /></svg></button>';
    const button = document.querySelector('button')!;
    button.getBoundingClientRect = () => new DOMRect(10, 20, 30, 40);
    document.querySelector('path')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const expected = { top: 20, bottom: 60, left: 10, right: 40 };
    expect(getToastAnchor()).toEqual(expected);
    button.remove();
    button.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    expect(getToastAnchor()).toEqual(expected);
  });
});
