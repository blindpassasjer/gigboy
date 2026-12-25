import i18n from '../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  claimSetlistHost,
  pushSetlistSession,
  releaseSetlistHost,
  subscribeSetlistSession,
  type SessionPatch,
  type SetlistSessionState,
} from '../lib/setlistSession';
import { isDemoMode } from '../lib/demo/demoMode';
import { DEMO_SESSION_HOST_ID } from '../lib/setlistSession';

export type SessionMode = 'solo' | 'follow' | 'lead';

interface Params {
  bandId: string | null | undefined;
  setlistId: string | null | undefined;
  currentUserId: string | null | undefined;
}

/**
 * Drives a shared "now playing" setlist session. In `follow` mode the returned `state`
 * tracks the leader's position; in `lead` mode call `push` on every local navigation.
 */
export function useSetlistSession({ bandId, setlistId, currentUserId }: Params) {
  const [mode, setModeState] = useState<SessionMode>('solo');
  const [state, setState] = useState<SetlistSessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const enabled = Boolean(bandId && setlistId) && mode !== 'solo';

  // Live subscription while following or leading.
  useEffect(() => {
    if (!enabled || !bandId || !setlistId) {
      setState(null);
      return;
    }
    const unsubscribe = subscribeSetlistSession(bandId, setlistId, setState);
    return unsubscribe;
  }, [enabled, bandId, setlistId]);

  // While leading: the claim under way or done (updates sent before it are refused), and
  // everything sent since, to send again should the lead have to be claimed back.
  const claimRef = useRef<Promise<unknown> | null>(null);
  const claimedRef = useRef(false);
  const sentRef = useRef<SessionPatch>({});

  // Claim / release host when entering / leaving lead mode.
  useEffect(() => {
    if (mode !== 'lead' || !bandId || !setlistId) return;
    let left = false;
    claimedRef.current = false;
    sentRef.current = {};
    const claim = claimSetlistHost(bandId, setlistId)
      .then((s) => {
        if (left) return;
        claimedRef.current = true;
        setState(s);
      })
      .catch((err) => {
        if (left) return; // solo by now, or in another setlist: nothing to say any more
        setError(err instanceof Error ? err.message : i18n.t('concert.leadFailed'));
        setModeState('follow');
      });
    claimRef.current = claim;
    return () => {
      left = true;
      // After the claim: arriving before it, the release would leave the lead with someone gone.
      void claim.then(() => releaseSetlistHost(bandId, setlistId)).catch(() => {});
    };
  }, [mode, bandId, setlistId]);

  const isHost = mode === 'lead'
    && state?.hostUserId != null
    && (isDemoMode ? state.hostUserId === DEMO_SESSION_HOST_ID : state.hostUserId === currentUserId);

  // One update at a time, so they arrive in order; what comes in meanwhile goes out together.
  // Resolves to whether it got through to the server.
  const pendingPatchRef = useRef<SessionPatch | null>(null);
  const waitingRef = useRef<((sent: boolean) => void)[]>([]);
  const pushingRef = useRef(false);
  const push = useCallback(
    (patch: SessionPatch): Promise<boolean> => {
      if (modeRef.current !== 'lead' || !bandId || !setlistId) return Promise.resolve(false);
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      sentRef.current = { ...sentRef.current, ...patch };
      const result = new Promise<boolean>((resolve) => { waitingRef.current.push(resolve); });
      if (pushingRef.current) return result;
      pushingRef.current = true;
      void (async () => {
        while (pendingPatchRef.current) {
          await claimRef.current;
          const next = pendingPatchRef.current;
          const waiting = waitingRef.current;
          pendingPatchRef.current = null;
          waitingRef.current = [];
          const sent = modeRef.current === 'lead'
            && await pushSetlistSession(bandId, setlistId, next).then(() => true, () => false);
          waiting.forEach((resolve) => resolve(sent));
        }
        pushingRef.current = false;
      })();
      return result;
    },
    [bandId, setlistId],
  );

  // The connection dropped for a moment, and the server gave up the lead: take it back.
  const lostLead = mode === 'lead' && state !== null && state.hostUserId === null;
  useEffect(() => {
    if (!lostLead || !claimedRef.current || !bandId || !setlistId) return;
    claimSetlistHost(bandId, setlistId)
      .then((s) => {
        setState(s);
        void push(sentRef.current);
      })
      .catch(() => {}); // someone else has it now, or still offline
  }, [lostLead, bandId, setlistId, push]);

  const setMode = useCallback((next: SessionMode) => {
    setError(null);
    setModeState(next);
  }, []);

  return {
    mode,
    setMode,
    /** Leader's position while following; also reflects your own pushes while leading. */
    state: mode === 'solo' ? null : state,
    isHost,
    host: mode === 'solo' ? null : state?.host ?? null,
    isFollowing: mode === 'follow',
    error,
    push,
  };
}
