import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pollWhileVisible } from './pollWhileVisible';

let visibility: DocumentVisibilityState = 'visible';
function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  visibility = 'visible';
  vi.useFakeTimers();
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('checks at once and then regularly, until stopped', () => {
  const check = vi.fn();
  const stop = pollWhileVisible(check, 1000);
  expect(check).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2000);
  expect(check).toHaveBeenCalledTimes(3);
  stop();
  setVisibility('visible');
  vi.advanceTimersByTime(5000);
  expect(check).toHaveBeenCalledTimes(3);
});

it('rests in the background and checks as soon as the app is back', () => {
  const check = vi.fn();
  const stop = pollWhileVisible(check, 1000);
  setVisibility('hidden');
  vi.advanceTimersByTime(60_000);
  expect(check).toHaveBeenCalledTimes(1);
  setVisibility('visible');
  expect(check).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1000);
  expect(check).toHaveBeenCalledTimes(3);
  stop();
});
