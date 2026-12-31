import { useCallback, useRef } from 'react';

export interface SharedLoadOptions {
  /**
   * Make do with the same load if it is already under way or has only just finished, instead of
   * starting another. Only for a first load: one started before a change was saved would bring back
   * the old data.
   */
  join?: boolean;
}

/** Long enough for everything on a page to have asked for its data, also on a slow phone. */
const JUST_FINISHED_MS = 5_000;

interface Load {
  done: Promise<void>;
  finishedAt: number | null;
}

/**
 * Several parts of the screen (the sidebar, the page itself) ask for the same data as the app opens.
 * This lets them share one request.
 */
export function useSharedLoads() {
  const loads = useRef(new Map<string, Load>());

  return useCallback((key: string, { join = false }: SharedLoadOptions = {}, start: () => Promise<void>): Promise<void> => {
    const last = loads.current.get(key);
    if (join && last && (last.finishedAt === null || Date.now() - last.finishedAt < JUST_FINISHED_MS)) return last.done;

    const load: Load = { done: start(), finishedAt: null };
    loads.current.set(key, load);
    load.done.then(
      () => { load.finishedAt = Date.now(); },
      () => { if (loads.current.get(key) === load) loads.current.delete(key); }, // so that the next one tries again
    );
    return load.done;
  }, []);
}
