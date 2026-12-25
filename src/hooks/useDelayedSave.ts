import { useCallback, useEffect, useMemo, useRef } from 'react';

/**
 * Autosave that waits for a pause in typing, but never drops what is waiting: it is saved at once
 * when the page is left or the app goes to the background. Call `flush` before switching to
 * another item in the same view.
 */
export function useDelayedSave(delayMs: number) {
  const waiting = useRef<{ timer: number; save: () => void } | null>(null);

  const cancel = useCallback(() => {
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
  }, []);

  const flush = useCallback(() => {
    const save = waiting.current?.save;
    cancel();
    save?.();
  }, [cancel]);

  const schedule = useCallback((save: () => void) => {
    cancel();
    waiting.current = { save, timer: window.setTimeout(flush, delayMs) };
  }, [cancel, delayMs, flush]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  return useMemo(() => ({ schedule, flush, cancel }), [schedule, flush, cancel]);
}
