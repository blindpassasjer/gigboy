/**
 * Runs `check` now and every `intervalMs` while the app is on screen. In the background it rests, to
 * spare the battery and the server, and checks once as soon as the app is back. Returns a stop function.
 */
export function pollWhileVisible(check: () => void, intervalMs: number): () => void {
  let timer: number | undefined;
  const start = () => {
    window.clearInterval(timer);
    timer = window.setInterval(check, intervalMs);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      window.clearInterval(timer);
      return;
    }
    check();
    start();
  };

  check();
  if (document.visibilityState !== 'hidden') start();
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
