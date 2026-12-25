import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSetlistSession } from './useSetlistSession';
import type { SetlistSessionState } from '../lib/setlistSession';

const BASE = '/api/bands/b1/setlists/s1/session';
const state = (patch: Partial<SetlistSessionState> = {}): SetlistSessionState => ({
  songIndex: 0, pageIndex: 0, lineId: null, lastLineId: null, transpose: 0, playback: null, hostUserId: null, host: null, ...patch,
});
const led = (patch: Partial<SetlistSessionState> = {}) => state({ hostUserId: 'me', host: { id: 'me', name: 'Me', avatar: null }, ...patch });

/** The live stream, as the browser's EventSource. */
class FakeStream {
  static open: FakeStream[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(readonly url: string) { FakeStream.open.push(this); }
  close() { FakeStream.open = FakeStream.open.filter((s) => s !== this); }
}
const receive = (next: SetlistSessionState | string) => act(() => {
  FakeStream.open.forEach((s) => s.onmessage?.({ data: typeof next === 'string' ? next : JSON.stringify(next) }));
});

/** Requests made, in order; each is answered by hand unless `answers` has something ready for it. */
interface Call { path: string; body: unknown; answer: (body: unknown, status?: number) => Promise<void>; fail: () => Promise<void> }
let calls: Call[] = [];

beforeEach(() => {
  calls = [];
  FakeStream.open = [];
  vi.stubGlobal('EventSource', FakeStream);
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    calls.push({
      path: url.replace(BASE, '') || '/',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      answer: (body, status = 200) => act(async () => { resolve(new Response(JSON.stringify(body), { status })); }),
      fail: () => act(async () => { reject(new TypeError('Failed to fetch')); }),
    });
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = () => renderHook(() => useSetlistSession({ bandId: 'b1', setlistId: 's1', currentUserId: 'me' }));
const paths = () => calls.map((call) => call.path);

async function lead() {
  const hook = setup();
  act(() => hook.result.current.setMode('lead'));
  await calls[0].answer(led());
  return hook;
}

describe('following', () => {
  it('opens no connection until asked to, and closes it afterwards', () => {
    const { result } = setup();
    expect(FakeStream.open).toHaveLength(0);
    act(() => result.current.setMode('follow'));
    expect(FakeStream.open.map((s) => s.url)).toEqual([`${BASE}/stream`]);
    receive(state({ songIndex: 2, hostUserId: 'you', host: { id: 'you', name: 'You', avatar: null } }));
    expect(result.current.state?.songIndex).toBe(2);
    expect(result.current.host?.name).toBe('You');

    act(() => result.current.setMode('solo'));
    expect(FakeStream.open).toHaveLength(0);
    expect(result.current.state).toBeNull();
  });

  it('keeps the last place when a message arrives garbled', () => {
    const { result } = setup();
    act(() => result.current.setMode('follow'));
    receive(state({ songIndex: 2 }));
    receive('{"songIndex":');
    expect(result.current.state?.songIndex).toBe(2);
  });

  it('sends nothing', async () => {
    const { result } = setup();
    act(() => result.current.setMode('follow'));
    expect(await result.current.push({ songIndex: 4 })).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe('leading', () => {
  it('waits for the lead before sending, then sends one update at a time with the latest of each', async () => {
    const { result } = setup();
    act(() => result.current.setMode('lead'));
    const first = result.current.push({ songIndex: 1 });
    await act(async () => {});
    expect(paths()).toEqual(['/claim']); // the server would refuse it still

    await calls[0].answer(led());
    expect(result.current.isHost).toBe(true);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ path: '/', body: { songIndex: 1 } });

    // Turning pages quickly on a slow connection.
    const second = result.current.push({ pageIndex: 1, lineId: 10 });
    const third = result.current.push({ pageIndex: 2 });
    await act(async () => {});
    expect(calls).toHaveLength(2);
    await calls[1].answer(led());
    expect(await first).toBe(true);
    expect(calls[2].body).toEqual({ pageIndex: 2, lineId: 10 });
    await calls[2].answer(led());
    expect(await Promise.all([second, third])).toEqual([true, true]);
  });

  it('says so when an update did not get through, and carries on', async () => {
    const { result } = await lead();
    const lost = result.current.push({ songIndex: 1 });
    await waitFor(() => expect(calls).toHaveLength(2));
    await calls[1].fail();
    expect(await lost).toBe(false);

    const next = result.current.push({ songIndex: 2 });
    await waitFor(() => expect(calls).toHaveLength(3));
    await calls[2].answer(led());
    expect(await next).toBe(true);
  });

  it('follows instead when someone else leads already, and says who', async () => {
    const { result } = setup();
    act(() => result.current.setMode('lead'));
    await calls[0].answer({ error: 'Kari is already leading this setlist.' }, 409);
    expect(result.current.mode).toBe('follow');
    expect(result.current.error).toContain('Kari');
    act(() => result.current.setMode('solo'));
    expect(result.current.error).toBeNull();
  });

  it('gives the lead back when leaving', async () => {
    const { result, unmount } = await lead();
    await act(async () => result.current.setMode('solo'));
    expect(paths()).toEqual(['/claim', '/release']);
    unmount();
    expect(paths()).toEqual(['/claim', '/release']);
  });

  it('gives it back only once it has it, or the band would be left with a leader who is gone', async () => {
    const { result } = setup();
    act(() => result.current.setMode('lead'));
    await act(async () => result.current.setMode('solo'));
    expect(paths()).toEqual(['/claim']);
    await calls[0].answer(led());
    expect(paths()).toEqual(['/claim', '/release']);
    expect(result.current.mode).toBe('solo');
  });

  it('stays solo when a lead asked for before is refused after all', async () => {
    const { result } = setup();
    act(() => result.current.setMode('lead'));
    act(() => result.current.setMode('solo'));
    await calls[0].answer({ error: 'Kari is already leading this setlist.' }, 409);
    expect(result.current.mode).toBe('solo');
    expect(result.current.error).toBeNull();
  });

  it('takes the lead back after a dropped connection, and sends the band its place again', async () => {
    const { result } = await lead();
    void result.current.push({ songIndex: 3, pageIndex: 1 });
    await waitFor(() => expect(calls).toHaveLength(2));
    await calls[1].answer(led({ songIndex: 3, pageIndex: 1 }));

    receive(state({ songIndex: 3 })); // back online: the server had given the lead up
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2].path).toBe('/claim');
    await calls[2].answer(led());
    await waitFor(() => expect(calls).toHaveLength(4));
    expect(calls[3]).toMatchObject({ path: '/', body: { songIndex: 3, pageIndex: 1 } });
    expect(result.current.isHost).toBe(true);
  });
});
