import { useEffect, useRef } from 'react';

/** Shorter than this in the background is a glance at another app, not worth loading again for. */
const MIN_AWAY_MS = 15_000;

/**
 * Runs `refresh` when the app is opened again after a while, or the connection comes back. An
 * installed app stays open for days, and nothing else tells it what bandmates have changed.
 */
export function useRefreshOnReturn(refresh: () => void) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; });

  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= MIN_AWAY_MS) latest.current();
      hiddenAt = null;
    };
    const onOnline = () => latest.current();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, []);
}
