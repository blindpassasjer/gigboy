import { useCallback, useMemo, useRef, useState } from 'react';
import type { BandScopedCrudClient } from '../lib/dataClient/types';

type ByBandId<T> = Record<string, T[]>;

interface SaveQueue<T> {
  /** What the server last told us it has; null once we learn the item is gone. */
  saved: T | null;
  pending: number;
  tail: Promise<unknown>;
}

/** The place after the last item. Not the number of items: deleting one leaves a gap. */
export function nextSortOrder(items: Array<{ sortOrder?: number }>): number {
  return items.reduce((highest, item) => Math.max(highest, item.sortOrder ?? -1), -1) + 1;
}

/** `next`, but reusing the objects in `prev` that are the same, so what shows them needn't render again. */
function keepUnchanged<T extends { id: string }>(prev: T[] | undefined, next: T[]): T[] {
  if (!prev) return next;
  const before = new Map(prev.map((item) => [item.id, item]));
  const kept = next.map((item) => {
    const old = before.get(item.id);
    return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
  });
  return kept.length === prev.length && kept.every((item, index) => item === prev[index]) ? prev : kept;
}

/**
 * One kind of band-owned item (setlists, songs, …), cached per band, with saves that survive two
 * bandmates editing at once.
 */
export function useBandItems<T extends { id: string }>(client: BandScopedCrudClient<T>) {
  const [byBandId, setByBandId] = useState<ByBandId<T>>({});
  // Always the newest cache, so calls made one after another from the same render see each other.
  const latest = useRef(byBandId);
  const queues = useRef(new Map<string, SaveQueue<T>>());

  const set = useCallback((next: ByBandId<T> | ((prev: ByBandId<T>) => ByBandId<T>)) => {
    latest.current = typeof next === 'function' ? next(latest.current) : next;
    setByBandId(latest.current);
  }, []);

  /** Caches a band's items as just fetched. */
  const load = useCallback((bandId: string, items: T[]) => set((prev) => {
    // One with a save under way may have been fetched from before it; what is shown is newer.
    const shown = new Map(prev[bandId]?.map((item) => [item.id, item]));
    const current = items.map((item) => (queues.current.has(`${bandId}/${item.id}`) && shown.get(item.id)) || item);
    const kept = keepUnchanged(prev[bandId], current);
    return kept === prev[bandId] ? prev : { ...prev, [bandId]: kept };
  }), [set]);

  /** Shows a newly created item, last. False when the band's items aren't loaded: load them instead. */
  const add = useCallback((bandId: string, item: T): boolean => {
    const items = latest.current[bandId];
    if (!items) return false;
    set((prev) => ({ ...prev, [bandId]: [...items.filter((entry) => entry.id !== item.id), item] }));
    return true;
  }, [set]);

  const get = useCallback((bandId: string) => latest.current[bandId] ?? [], []);

  /**
   * Changes one item: at once on screen, then on the server, one save at a time. `change` is either
   * the new field values, or a function from the item to them for changes that build on what is
   * there (adding to a list). The function also runs on a fresh copy from the server, so a
   * bandmate's newer changes are kept; it returns null when there is nothing to do.
   *
   * Returns an error message, or null. After a failure the item goes back to what the server has.
   */
  const edit = useCallback(async (
    bandId: string,
    id: string,
    change: Partial<T> | ((item: T) => Partial<T> | null),
    messages: { missing: string; failed: string },
  ): Promise<string | null> => {
    const place = (item: T | null) => set((prev) => ({
      ...prev,
      [bandId]: (prev[bandId] ?? []).flatMap((entry) => {
        if (entry.id !== id) return [entry];
        return item ? [item] : [];
      }),
    }));

    const cached = get(bandId).find((entry) => entry.id === id);
    if (!cached) return messages.missing;
    const expected = typeof change === 'function' ? change(cached) : change;
    if (!expected) return null;

    const key = `${bandId}/${id}`;
    const queue: SaveQueue<T> = queues.current.get(key) ?? { saved: cached, pending: 0, tail: Promise.resolve() };
    queues.current.set(key, queue);
    queue.pending += 1;
    place({ ...cached, ...expected });

    const save = queue.tail.then(async () => {
      try {
        let changes: Partial<T> | null = expected;
        if (typeof change === 'function') {
          queue.saved = (await client.list(bandId, { fresh: true })).find((entry) => entry.id === id) ?? null;
          if (!queue.saved) return messages.missing;
          changes = change(queue.saved);
          if (!changes) return null;
        }
        queue.saved = await client.patch(bandId, id, changes);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : messages.failed;
      } finally {
        queue.pending -= 1;
        // While more saves wait, the screen already shows their result too; leave it.
        if (queue.pending === 0) {
          queues.current.delete(key);
          place(queue.saved);
        }
      }
    });
    queue.tail = save;
    return save;
  }, [client, get, set]);

  return useMemo(() => ({ byBandId, set, load, add, get, edit }), [byBandId, set, load, add, get, edit]);
}
