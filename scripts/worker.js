// "build" is injected by offline.mjs and includes the fonts and the lazy PDF chunk.
const prefix = 'probenmaker:' + self.registration.scope + ':'
const current = prefix + build.version

self.addEventListener('install', event => {
  event.waitUntil(caches.open(current).then(cache => cache.addAll(build.assets)))
})

// The default waiting phase lets existing editors finish without a forced reload.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== current)
      .map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const url = new URL(request.url)
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('/manifest.json') || /\/\d+-[a-f0-9]{64}\.json$/.test(url.pathname)) return
  url.search = ''
  if (url.href === self.registration.scope) url.pathname += 'index.html'
  event.respondWith((async () => {
    const cache = await caches.open(current)
    return await cache.match(url.href) || fetch(request)
  })())
})
