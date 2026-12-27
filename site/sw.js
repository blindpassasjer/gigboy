// The demo used to live at /gigboy/ and left its service worker in visitors' browsers, where it
// would keep showing the old demo instead of this page. Browsers look for a new version of it
// here, find this one, and it removes itself.
self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Only this worker's own files: the demo at /gigboy/demo/ keeps its caches on the same origin.
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.endsWith(self.registration.scope)).map((name) => caches.delete(name)))
    await self.registration.unregister()
    // Load open pages again, now from the network.
    const pages = await self.clients.matchAll({ type: 'window' })
    await Promise.all(pages.map((page) => page.navigate(page.url).catch(() => undefined)))
  })())
})
