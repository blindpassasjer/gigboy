import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isInUse, keepAppUpdated } from './appUpdate';
import { markReloadUnsafe } from './reloadGuard';

describe('a new version of the app', () => {
  let visibility: 'visible' | 'hidden';
  let serviceWorker: EventTarget & { controller: object | null };
  let registration: EventTarget & { waiting: { postMessage: () => void } | null; update: () => Promise<void> };
  let reload: () => void;
  let takeOver: () => void;

  const setVisibility = (state: typeof visibility) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const start = () => keepAppUpdated(registration as unknown as ServiceWorkerRegistration, reload);
  const ready = () => { registration.waiting = { postMessage: takeOver }; };

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    serviceWorker = Object.assign(new EventTarget(), { controller: {} });
    Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true });
    registration = Object.assign(new EventTarget(), { waiting: null, update: vi.fn(async () => undefined) });
    reload = vi.fn();
    takeOver = vi.fn(() => {
      registration.waiting = null;
      serviceWorker.dispatchEvent(new Event('controllerchange'));
    });
  });
  afterEach(() => {
    registration.waiting = null; // the listeners of this test outlive it
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    window.history.replaceState(null, '', '/');
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('waits while the app is in view, then loads once in the background', () => {
    start();
    ready();
    vi.advanceTimersByTime(60_000);
    expect(takeOver).not.toHaveBeenCalled();
    setVisibility('hidden');
    vi.advanceTimersByTime(10_000);
    expect(takeOver).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores a glance at something else', () => {
    start();
    ready();
    setVisibility('hidden');
    vi.advanceTimersByTime(500);
    setVisibility('visible');
    vi.advanceTimersByTime(10_000);
    expect(takeOver).not.toHaveBeenCalled();
  });

  it('waits for a recording or upload to finish', () => {
    start();
    ready();
    const done = markReloadUnsafe();
    setVisibility('hidden');
    vi.advanceTimersByTime(10_000);
    expect(takeOver).not.toHaveBeenCalled();
    done();
    vi.advanceTimersByTime(10_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload a page in view when another tab lets the new version in', () => {
    start();
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    vi.advanceTimersByTime(10_000);
    expect(reload).not.toHaveBeenCalled();
    setVisibility('hidden');
    vi.advanceTimersByTime(10_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('goes ahead at once when it was ready before the page opened', () => {
    ready();
    start();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload on a first visit', () => {
    serviceWorker.controller = null;
    start();
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    setVisibility('hidden');
    vi.advanceTimersByTime(10_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(['/songs/1/concert', '/bands/1/setlists/2/concert', '/songs/new', '/songs/1/edit'])('stays away from %s', (path) => {
    window.history.replaceState(null, '', path);
    expect(isInUse()).toBe(true);
  });

  it('stays away from an open dialog', () => {
    expect(isInUse()).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(isInUse()).toBe(true);
  });
});
