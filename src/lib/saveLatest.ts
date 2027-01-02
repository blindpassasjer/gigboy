interface Entry<T> {
  /** The last value known to be saved, put back if the newest write fails. */
  confirmed: T;
  newest: number;
  tail: Promise<unknown>;
}

const entries = new Map<string, Entry<unknown>>();

/**
 * Saves a value the user steps with − / +. `apply` shows the value at once; the writes for one
 * `key` go out one at a time, and a value stepped past while waiting is never sent, so taps
 * can't land out of order. Resolves to an error message, or null.
 */
export function saveLatest<T>({ key, value, previous, write, apply }: {
  key: string;
  value: T;
  previous: T;
  write: (value: T) => Promise<T>;
  apply: (value: T) => void;
}): Promise<string | null> {
  const entry = (entries.get(key) as Entry<T> | undefined) ?? { confirmed: previous, newest: 0, tail: Promise.resolve() };
  entries.set(key, entry);
  entry.newest += 1;
  const mine = entry.newest;
  apply(value);

  const run = entry.tail.then(async () => {
    if (entry.newest !== mine) return null;
    let error: string | null = null;
    try {
      entry.confirmed = await write(value);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    if (entry.newest === mine) {
      entries.delete(key);
      if (error !== null) apply(entry.confirmed);
    }
    return error;
  });
  entry.tail = run;
  return run;
}

/** Resolves once every write under way has finished, for a read that must see them. */
export async function savesSettled(): Promise<void> {
  await Promise.all([...entries.values()].map((entry) => entry.tail));
}
