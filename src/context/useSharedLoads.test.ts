import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSharedLoads } from './useSharedLoads';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup() {
  const finish: Array<(error?: Error) => void> = [];
  const load = vi.fn(() => new Promise<void>((resolve, reject) => {
    finish.push((error) => (error ? reject(error) : resolve()));
  }));
  return { shared: renderHook(() => useSharedLoads()).result.current, load, finish };
}

it('joins a load of the same thing that is under way or has just finished', async () => {
  const { shared, load, finish } = setup();
  const both = [shared('songs/a', { join: true }, load), shared('songs/a', { join: true }, load)];
  void shared('songs/b', { join: true }, load);
  expect(load).toHaveBeenCalledTimes(2);
  finish[0]();
  await Promise.all(both);
  await shared('songs/a', { join: true }, load);
  expect(load).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(6_000);
  void shared('songs/a', { join: true }, load);
  expect(load).toHaveBeenCalledTimes(3);
});

it('always starts another when not joining, and later ones join that', async () => {
  const { shared, load, finish } = setup();
  const first = shared('songs/a', {}, load);
  void shared('songs/a', {}, load);
  finish[0]();
  await first;
  void shared('songs/a', { join: true }, load);
  expect(load).toHaveBeenCalledTimes(2);
});

it('can be tried again after a failure', async () => {
  const { shared, load, finish } = setup();
  const first = shared('songs/a', { join: true }, load);
  finish[0](new Error('no signal'));
  await expect(first).rejects.toThrow('no signal');
  void shared('songs/a', { join: true }, load);
  expect(load).toHaveBeenCalledTimes(2);
});
