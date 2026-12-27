import { isReloadUnsafe, onReloadSafe } from './reloadGuard.ts'

const CHECK_EVERY_MS = 45_000

/**
 * How long the app must have been in the background before it updates. Long enough for autosaves
 * to start as the app is left, and to pass over a glance at a notification.
 */
const SETTLE_MS = 1_000

/** Concert mode, printing and the song form: places to come back to exactly as they were left. */
const KEEP_AS_LEFT = /\/(concert|print|new|edit)\/?$/

const editedFields = new Set<Element>()
let choosingFile = false

/** Notes what the person has typed or picked, so an update never throws it away. */
function watchForUnsavedInput(): void {
  document.addEventListener('input', (event) => {
    if (event.target instanceof Element) editedFields.add(event.target)
  }, true)
  // On phones the camera or file picker covers the app, which then counts as in the background.
  document.addEventListener('click', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'file') choosingFile = true
  }, true)
}

/** Whether loading the page again now would lose something. */
function hasUnsavedWork(): boolean {
  // A field that is gone from the page was saved, or given up.
  editedFields.forEach((field) => { if (!field.isConnected) editedFields.delete(field) })
  return isReloadUnsafe() || choosingFile || editedFields.size > 0
}

/** Whether loading the page again now would lose or interrupt something. */
export function isInUse(): boolean {
  return hasUnsavedWork()
    || KEEP_AS_LEFT.test(window.location.pathname)
    // An open dialog, or an embedded player that may be playing.
    || document.querySelector('[aria-modal="true"], iframe') !== null
    || Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video')).some((media) => !media.paused)
}

/**
 * Keeps the app up to date without getting in the way. A new version is fetched as soon as it is
 * out, but its service worker (src/sw/sw.ts) waits, so the running version keeps all its files.
 * It takes over, and the page loads again, once the app is in the background and not in use.
 */
export function keepAppUpdated(
  registration: ServiceWorkerRegistration,
  reload: () => void = () => window.location.reload(),
): void {
  let newVersionInCharge = false
  let reloading = false
  let settleTimer: number | undefined

  const update = () => {
    if (reloading) return
    if (newVersionInCharge) {
      reloading = true
      reload()
    } else {
      registration.waiting?.postMessage({ type: 'SKIP_WAITING' })
    }
  }

  const updateInBackground = () => {
    window.clearTimeout(settleTimer)
    if (document.visibilityState !== 'hidden') return
    settleTimer = window.setTimeout(() => {
      if (document.visibilityState === 'hidden' && !isInUse()) update()
    }, SETTLE_MS)
  }

  // Without a controller this is a first visit: the service worker takes charge of a page that is
  // already up to date.
  let hadController = Boolean(navigator.serviceWorker.controller)
  // An update that was ready before the page was opened: nothing has been started yet, so it can
  // go ahead in view. This is also what makes a manual refresh bring the new version.
  let updateInView = Boolean(registration.waiting)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    newVersionInCharge = true
    if (updateInView && !hasUnsavedWork()) update()
    updateInView = false
    updateInBackground()
  })
  if (updateInView) update()

  registration.addEventListener('updatefound', () => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') updateInBackground()
    })
  })
  onReloadSafe(updateInBackground)

  // Browsers only look for a new version when a page is opened, or about once a day.
  const checkForUpdate = () => {
    if (document.visibilityState === 'visible') void registration.update().catch(() => undefined)
  }
  setInterval(checkForUpdate, CHECK_EVERY_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') choosingFile = false
    checkForUpdate()
    updateInBackground()
  })
}

export async function setupServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  watchForUnsavedInput()
  try {
    const base = import.meta.env.BASE_URL
    keepAppUpdated(await navigator.serviceWorker.register(`${base}sw.js`, { scope: base }))
  } catch (error) {
    // Private windows and some browsers refuse. The app works without it, just not offline.
    console.warn('No service worker:', error)
  }
}
