/**
 * The count-in on stage: Concert Mode with the real session hook and shared clock, against a fake
 * server whose clock is far from this device's.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BandSetlistConcertPage from './BandSetlistConcertPage';
import type { SetlistSessionState } from '../lib/setlistSession';
import type { SessionPlayback } from '../utils/bandPlayback';
import type { Song } from '../types';

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
  useNavigate: () => vi.fn(),
  useParams: () => ({ bandId: 'band-1', setlistId: 'setlist-1' }),
  useLocation: () => ({ pathname: '/', search: '', hash: '', state: null, key: 'default' }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', username: 'me' } }) }));

const songs: Song[] = [
  { id: 'song-1', title: 'Opener', language: 'en', chordpro: '[G]One', tempo: 120, timeSignature: '4/4' },
  { id: 'song-2', title: 'Waltz', language: 'en', chordpro: '[C]Two', tempo: 90, timeSignature: '3/4', feel: 'eighths' },
];
vi.mock('../context/BandsContext', () => ({
  useBands: () => ({
    bands: [{
      id: 'band-1', name: 'Crew Band', ownerId: 'me', memberIds: ['me'], memberRoles: { me: 'editor' },
      memberEmails: {}, memberUsernames: {}, memberFullNames: {}, memberAvatars: {}, createdAt: '2026-01-01T00:00:00.000Z',
    }],
    bandSetlistsByBandId: { 'band-1': [{ id: 'setlist-1', name: 'Set', songIds: ['song-1', 'song-2'] }] },
    bandSongsByBandId: { 'band-1': songs },
    refreshBandSetlists: vi.fn(async () => {}), refreshBandSongs: vi.fn(async () => {}), updateBandSong: vi.fn(),
  }),
}));
vi.mock('../hooks/useSongHandNotes', () => ({
  useSongHandNotes: () => ({
    visibleNotes: [], saveState: 'idle', authors: [], visibleAuthorIds: [], showAll: vi.fn(), toggleVisibleAuthor: vi.fn(),
  }),
}));
vi.mock('../utils/anchoredToast', () => ({ default: { error: mocks.toastError, success: vi.fn() } }));
vi.mock('../components/ChordDisplay', () => ({ default: () => <div /> }));
vi.mock('../components/ChordDiagram', () => ({ default: () => null }));
vi.mock('../components/VisualTuner', () => ({ default: () => <div /> }));
vi.mock('../components/VisualMetronome', () => ({ default: () => <div /> }));
vi.mock('../components/LyricHandNotesOverlay', () => ({ default: () => null }));

/** How far the server's clock is ahead of this device's: they need not agree at all. */
const AHEAD = 5_000_000;
const serverNow = () => performance.now() + AHEAD;

let session: SetlistSessionState;
let sent: Array<Partial<SetlistSessionState>>;
let reachable: boolean;
let streams: Array<{ onmessage: ((event: { data: string }) => void) | null }>;

const broadcast = (patch: Partial<SetlistSessionState>) => {
  session = { ...session, ...patch };
  streams.forEach((stream) => stream.onmessage?.({ data: JSON.stringify(session) }));
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.toastError.mockReset();
  localStorage.setItem('gigboy.concert.quickMenuIntroSeen', '1');
  session = {
    songIndex: 0, pageIndex: 0, lineId: null, lastLineId: null, transpose: 0, playback: null, hostUserId: null, host: null,
  };
  sent = [];
  reachable = true;
  streams = [];
  vi.stubGlobal('EventSource', class {
    onmessage = null;
    constructor() { streams.push(this); }
    close() { streams = streams.filter((stream) => stream !== this); }
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/time') return new Response(JSON.stringify({ now: serverNow() }));
    if (url.endsWith('/session/claim')) {
      broadcast({ hostUserId: 'me', host: { id: 'me', name: 'Me', avatar: null } });
      return new Response(JSON.stringify(session));
    }
    if (url.endsWith('/session') && init?.method === 'POST') {
      if (!reachable) return new Promise<Response>(() => {});
      const patch = JSON.parse(String(init.body)) as Partial<SetlistSessionState>;
      sent.push(patch);
      broadcast(patch);
      return new Response(JSON.stringify(session));
    }
    return new Response('{}');
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const key = (name: string) => act(async () => { fireEvent.keyDown(window, { key: name }); });
const shown = () => screen.queryByRole('timer')?.querySelector('.concert-count-in-number')?.textContent ?? null;
/** The numbers shown over the next `ms`, without repeats. */
async function watch(ms: number): Promise<Array<string | null>> {
  const seen = [shown()];
  for (let passed = 0; passed < ms; passed += 50) {
    await pass(50);
    if (shown() !== seen[seen.length - 1]) seen.push(shown());
  }
  return seen;
}

async function enter(role?: 'Lead' | 'Follow') {
  render(<BandSetlistConcertPage />);
  await pass(100);
  if (!role) return;
  await key('m');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: role })); });
  await key('Escape');
  await pass(1000);
}

const bandPlayback = (patch: Partial<SessionPlayback> = {}): SessionPlayback => ({
  songIndex: 0, seconds: 0, at: serverNow() + 2700, running: true, duration: 180,
  downbeatAt: serverNow() + 2700, countInBeats: 4, bpm: 120, beatsPerBar: 4, ...patch,
});

describe('counting in', () => {
  it('counts the small beats of the song’s feel under the number', async () => {
    await enter();
    const ticks = () => Array.from(document.querySelectorAll('.concert-count-in-tick'), (el) => el.textContent).join(' ');
    await key('c');
    await pass(1000);
    expect(ticks()).toBe(''); // a straight song keeps its plain dots
    await pass(3000);
    await key('ArrowRight');
    await pass(500);
    await key('c');
    await pass(100);
    expect(ticks()).toBe('1 & 2 & 3 &');
    const seen: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      await pass(50);
      const now = document.querySelector('.concert-count-in-tick.is-now')?.textContent;
      if (now && now !== seen[seen.length - 1]) seen.push(now);
    }
    expect(seen).toEqual(['1', '&', '2', '&', '3', '&']);
  });

  it('counts a bar and is gone on the downbeat, playing alone', async () => {
    await enter();
    await key('c');
    expect(await watch(4000)).toEqual(['·', '1', '2', '3', '4', null]);
    expect(sent).toEqual([]);
  });

  it.each(['Escape', ' '])('is called off with the key "%s", without leaving Concert Mode', async (name) => {
    await enter('Lead');
    await key('c');
    await pass(1000);
    expect(shown()).toBe('1');
    await key(name);
    expect(shown()).toBeNull();
    expect(sent[sent.length - 1]).toEqual({ playback: null });
    expect(screen.getByRole('heading', { name: /Opener/ })).toBeInTheDocument();
  });

  it("sends the band the start on the server's clock", async () => {
    await enter('Lead');
    const pressed = serverNow();
    await key('c');
    const { playback } = sent[sent.length - 1];
    expect(playback).toMatchObject({ songIndex: 0, running: true, seconds: 0, bpm: 120, beatsPerBar: 4, countInBeats: 4 });
    // Some notice, then four beats of half a second.
    expect(playback!.downbeatAt).toBeCloseTo(pressed + 700 + 2000, -1);
    expect(playback!.at).toBe(playback!.downbeatAt);
    expect(await watch(4000)).toEqual(['·', '1', '2', '3', '4', null]);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("is called off before beat one when the band can't be reached, and says so", async () => {
    await enter('Lead');
    reachable = false;
    await key('c');
    expect(shown()).toBe('·');
    expect(await watch(4000)).toEqual(['·', null]);
    expect(mocks.toastError).toHaveBeenCalledOnce();
  });

  it('shows a follower the beat the leader is on, also when joining halfway', async () => {
    await enter('Follow');
    await act(async () => broadcast({ hostUserId: 'you', playback: bandPlayback() }));
    expect(shown()).toBe('·');
    await pass(750);
    expect(shown()).toBe('1');
    await pass(500);
    expect(shown()).toBe('2');
    cleanup();

    // Another device, a second into the count.
    const downbeatAt = serverNow() + 750;
    session = { ...session, playback: bandPlayback({ at: downbeatAt, downbeatAt }) };
    await enter();
    await key('m');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Follow' })); });
    await act(async () => broadcast({}));
    await pass(50);
    expect(shown()).toBe('3');
  });

  it("can't be started or called off by a follower", async () => {
    await enter('Follow');
    await key('c');
    expect(shown()).toBeNull();
    await act(async () => broadcast({ hostUserId: 'you', playback: bandPlayback() }));
    await pass(750);
    expect(screen.queryByText('Tap to cancel')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('timer')); });
    expect(shown()).toBe('1');
    expect(sent).toEqual([]);
  });

  it('disappears for followers when the leader calls it off', async () => {
    await enter('Follow');
    await act(async () => broadcast({ hostUserId: 'you', playback: bandPlayback() }));
    await pass(750);
    await act(async () => broadcast({ playback: null }));
    expect(shown()).toBeNull();
  });

  it('takes a follower along to the song it is for', async () => {
    await enter('Follow');
    await act(async () => broadcast({
      hostUserId: 'you', songIndex: 1, playback: bandPlayback({ songIndex: 1, bpm: 90, beatsPerBar: 3, countInBeats: 3 }),
    }));
    expect(screen.getByRole('heading', { name: /Waltz/ })).toBeInTheDocument();
    const seen = await watch(4000);
    expect(seen.filter((label) => label !== '·')).toEqual(['1', '2', '3', null]);
  });
});
