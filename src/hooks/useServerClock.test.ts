import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useServerClock } from './useServerClock';

/** A server whose clock is `ahead` ms ahead, `there` and `back` ms away. */
let link = { ahead: 5000, there: 20, back: 20, down: false };
const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

beforeEach(() => {
  vi.useFakeTimers();
  link = { ahead: 5000, there: 20, back: 20, down: false };
  vi.stubGlobal('fetch', vi.fn(async () => {
    const { ahead, there, back, down } = link;
    if (down) throw new TypeError('Failed to fetch');
    await wait(there);
    const now = performance.now() + ahead;
    await wait(back);
    return new Response(JSON.stringify({ now }));
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('useServerClock', () => {
  it('asks nothing while it is not needed', async () => {
    const { result } = renderHook(() => useServerClock(false));
    await pass(5000);
    expect(result.current.offset).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('knows the clock after a few answers, and how long a round trip takes', async () => {
    const { result } = renderHook(() => useServerClock(true));
    await pass(60);
    expect(result.current.offset).toBeNull(); // one answer is too few to go by
    await pass(1000);
    expect(result.current.offset).toBeCloseTo(5000, 0);
    expect(result.current.roundTrip).toBe(40);
  });

  it('is not thrown off by a slow spell later on', async () => {
    const { result } = renderHook(() => useServerClock(true));
    await pass(1000);
    link = { ...link, there: 400 };
    await pass(8000);
    expect(result.current.offset).toBeCloseTo(5000, 0);
    // A count-in does need to know about it, to leave enough time.
    expect(result.current.roundTrip).toBe(420);
  });

  it('starts without a connection and catches up once there is one', async () => {
    link.down = true;
    const { result } = renderHook(() => useServerClock(true));
    await pass(1000);
    expect(result.current.offset).toBeNull();
    link.down = false;
    await pass(3000);
    expect(result.current.offset).toBeCloseTo(5000, 0);
  });

  it('measures afresh when the device wakes up, as its clock may have stood still', async () => {
    const { result } = renderHook(() => useServerClock(true));
    await pass(1000);
    link.ahead = 9000;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(1000);
    expect(result.current.offset).toBeCloseTo(9000, 0);
  });

  it('stops asking, and forgets the clock, when it is no longer needed', async () => {
    const { result, rerender } = renderHook(({ on }) => useServerClock(on), { initialProps: { on: true } });
    await pass(1000);
    rerender({ on: false });
    expect(result.current.offset).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.length;
    await pass(120_000);
    expect(fetch).toHaveBeenCalledTimes(asked);
  });
});
