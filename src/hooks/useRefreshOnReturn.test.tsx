import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRefreshOnReturn } from './useRefreshOnReturn';

let visibility: DocumentVisibilityState = 'visible';
const show = (state: DocumentVisibilityState) => act(() => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
});

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('loads again when the app is opened after a while in the background', () => {
  const refresh = vi.fn();
  renderHook(() => useRefreshOnReturn(refresh));
  show('hidden');
  vi.advanceTimersByTime(60_000);
  show('visible');
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('does not for a quick glance elsewhere', () => {
  const refresh = vi.fn();
  renderHook(() => useRefreshOnReturn(refresh));
  show('hidden');
  vi.advanceTimersByTime(2000);
  show('visible');
  expect(refresh).not.toHaveBeenCalled();
});

it('loads again when the connection comes back', () => {
  const refresh = vi.fn();
  renderHook(() => useRefreshOnReturn(refresh));
  act(() => { window.dispatchEvent(new Event('online')); });
  expect(refresh).toHaveBeenCalledTimes(1);
});
