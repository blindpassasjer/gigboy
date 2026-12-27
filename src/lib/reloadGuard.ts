let activeCount = 0
const listeners = new Set<() => void>()

/** Call while an operation that must not be interrupted by a reload is in progress (e.g. audio recording). Call the returned function when it's done. */
export function markReloadUnsafe(): () => void {
  activeCount++
  let released = false
  return () => {
    if (released) return
    released = true
    activeCount = Math.max(0, activeCount - 1)
    if (activeCount === 0) listeners.forEach((listener) => listener())
  }
}

/** Runs an operation that a reload would cut short, such as an upload or an export. */
export async function withoutReload<T>(operation: () => Promise<T>): Promise<T> {
  const done = markReloadUnsafe()
  try {
    return await operation()
  } finally {
    done()
  }
}

export function isReloadUnsafe(): boolean {
  return activeCount > 0
}

/** Calls `listener` each time the last unsafe operation finishes. Returns a function that stops it. */
export function onReloadSafe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
