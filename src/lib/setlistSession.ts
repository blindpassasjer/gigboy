import i18n from '../i18n';
import { serverFetch } from './serverFetch';
import { translateServerError } from '../i18n/serverErrors';
import { isDemoMode } from './demo/demoMode';
import type { SessionPlayback } from '../utils/bandPlayback';

export interface SetlistSessionHost {
  id: string;
  name: string;
  avatar: string | null;
}

export interface SetlistSessionState {
  songIndex: number;
  pageIndex: number;
  /** The chart line at the top of the leader's page (null: unknown, or scrolling). Page
   * breaks differ between screens, so followers turn to the page holding this line. */
  lineId: number | null;
  /** The last chart line on the leader's page: a follower whose pages hold less can tell
   * that the leader's page carries on past its own. */
  lastLineId: number | null;
  transpose: number;
  /** The leader's autoscroll (or count-in) in this song; null when it isn't under way. */
  playback: SessionPlayback | null;
  hostUserId: string | null;
  host: SetlistSessionHost | null;
}

export type SessionPatch = Partial<Pick<SetlistSessionState, 'songIndex' | 'pageIndex' | 'lineId' | 'lastLineId' | 'transpose' | 'playback'>>;

const API_BASE = '/api';
const PUSH_TIMEOUT_MS = 5000;

function sessionBase(bandId: string, setlistId: string): string {
  return `${API_BASE}/bands/${bandId}/setlists/${setlistId}/session`;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await serverFetch(path, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let message = i18n.t('serverErrors.requestFailed', { status: response.status });
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = translateServerError(body.error);
    } catch {
      // not JSON
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

// ─── Demo transport (BroadcastChannel across tabs) ────────────────────────────

const DEMO_HOST_ID = `tab-${crypto.randomUUID()}`;

function demoStorageKey(setlistId: string): string {
  return `gigboy-demo-setlist-session:${setlistId}`;
}

const DEMO_FAKE_LEADER: SetlistSessionHost = { id: 'demo-fake-leader', name: 'Sample Bandmate', avatar: '🥁' };
const DEMO_SELF: SetlistSessionHost = { id: DEMO_HOST_ID, name: 'Demo Musician', avatar: null };

/** In demo mode a fake bandmate leads whenever nobody has claimed lead, so the leader indicator is visible. */
function withDemoLeader(state: SetlistSessionState): SetlistSessionState {
  return state.hostUserId ? state : { ...state, hostUserId: DEMO_FAKE_LEADER.id, host: DEMO_FAKE_LEADER };
}

function demoReadState(setlistId: string): SetlistSessionState {
  try {
    const raw = localStorage.getItem(demoStorageKey(setlistId));
    if (raw) return withDemoLeader(JSON.parse(raw) as SetlistSessionState);
  } catch {
    // ignore
  }
  return withDemoLeader({ songIndex: 0, pageIndex: 0, lineId: null, lastLineId: null, transpose: 0, playback: null, hostUserId: null, host: null });
}

function demoWriteState(setlistId: string, state: SetlistSessionState): void {
  try {
    localStorage.setItem(demoStorageKey(setlistId), JSON.stringify(state));
  } catch {
    // ignore
  }
}

function demoChannel(setlistId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  return new BroadcastChannel(`gigboy-setlist-session:${setlistId}`);
}

// ─── Public API ──────────────────────────────────────────────────────────────

export function subscribeSetlistSession(
  bandId: string,
  setlistId: string,
  onState: (state: SetlistSessionState) => void,
): () => void {
  if (isDemoMode) {
    onState(demoReadState(setlistId));
    const channel = demoChannel(setlistId);
    const handler = (event: MessageEvent) => onState(withDemoLeader(event.data as SetlistSessionState));
    channel?.addEventListener('message', handler);
    return () => {
      channel?.removeEventListener('message', handler);
      channel?.close();
    };
  }

  let source: EventSource;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const connect = () => {
    source = new EventSource(`${sessionBase(bandId, setlistId)}/stream`, { withCredentials: true });
    source.onmessage = (event) => {
      failures = 0;
      try {
        onState(JSON.parse(event.data) as SetlistSessionState);
      } catch {
        // ignore malformed frames
      }
    };
    // The browser reconnects by itself after a dropped connection, but gives up for good on an
    // error answer, such as the 502 a proxy sends while the server restarts.
    source.onerror = () => {
      if (source.readyState !== EventSource.CLOSED) return;
      retry = setTimeout(connect, Math.min(2000 * 2 ** failures, 30_000));
      failures += 1;
    };
  };
  connect();
  return () => {
    clearTimeout(retry);
    source.close();
  };
}

export async function claimSetlistHost(bandId: string, setlistId: string): Promise<SetlistSessionState> {
  if (isDemoMode) {
    const next = { ...demoReadState(setlistId), hostUserId: DEMO_HOST_ID, host: DEMO_SELF };
    demoWriteState(setlistId, next);
    demoChannel(setlistId)?.postMessage(next);
    return next;
  }
  return apiFetch<SetlistSessionState>(`${sessionBase(bandId, setlistId)}/claim`, { method: 'POST' });
}

export async function releaseSetlistHost(bandId: string, setlistId: string): Promise<void> {
  if (isDemoMode) {
    const current = demoReadState(setlistId);
    if (current.hostUserId === DEMO_HOST_ID) {
      const next = withDemoLeader({ ...current, playback: null, hostUserId: null, host: null });
      demoWriteState(setlistId, next);
      demoChannel(setlistId)?.postMessage(next);
    }
    return;
  }
  await apiFetch<Record<string, never>>(`${sessionBase(bandId, setlistId)}/release`, { method: 'POST' });
}

export async function pushSetlistSession(
  bandId: string,
  setlistId: string,
  patch: SessionPatch,
): Promise<void> {
  if (isDemoMode) {
    const current = demoReadState(setlistId);
    const next = { ...current, ...patch, hostUserId: DEMO_HOST_ID, host: DEMO_SELF };
    // Like the server: playback belongs to its song.
    if (next.playback && next.playback.songIndex !== next.songIndex) next.playback = null;
    demoWriteState(setlistId, next);
    demoChannel(setlistId)?.postMessage(next);
    return;
  }
  await apiFetch<SetlistSessionState>(sessionBase(bandId, setlistId), {
    method: 'POST',
    body: JSON.stringify(patch),
    // Later updates wait for this one (see useSetlistSession), so don't let it hang.
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
  });
}

export const DEMO_SESSION_HOST_ID = DEMO_HOST_ID;
