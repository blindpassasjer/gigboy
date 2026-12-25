import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeSetlistSession } from './setlistSession';

class FakeEventSource {
  static CLOSED = 2;
  static all: FakeEventSource[] = [];
  readyState = 1;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn(() => { this.readyState = 2; });
  constructor(readonly url: string) { FakeEventSource.all.push(this); }
  /** What a browser does when the server answers with an error (restarting, too many requests). */
  refuse() { this.readyState = 2; this.onerror?.(); }
}

describe('following a setlist session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.all = [];
    vi.stubGlobal('EventSource', FakeEventSource);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('connects again after the server refused, and goes on following', () => {
    const states: number[] = [];
    subscribeSetlistSession('b', 's', (state) => states.push(state.songIndex));
    FakeEventSource.all[0].refuse();
    vi.advanceTimersByTime(3000);
    expect(FakeEventSource.all).toHaveLength(2);
    FakeEventSource.all[1].onmessage?.({ data: '{"songIndex":4}' });
    expect(states).toEqual([4]);
  });

  it('leaves a dropped connection to the browser, which retries by itself', () => {
    subscribeSetlistSession('b', 's', () => {});
    FakeEventSource.all[0].readyState = 0;
    FakeEventSource.all[0].onerror?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.all).toHaveLength(1);
  });

  it('stops trying once unsubscribed', () => {
    const unsubscribe = subscribeSetlistSession('b', 's', () => {});
    FakeEventSource.all[0].refuse();
    unsubscribe();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.all).toHaveLength(1);
  });
});
