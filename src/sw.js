self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      for (let i = 0; i < files.length; i += 16) await cache.addAll(files.slice(i, i + 16))
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('lhot-') && key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin || e.request.method !== 'GET') return
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // The build manifest lists immutable, same-origin assets with no negotiated variants.
      const path = e.request.mode === 'navigate' ? '/' : url.pathname
      const hit = files.includes(path)
        ? await cache.match(path, { ignoreVary: true })
        : await cache.match(e.request)
      if (hit) return hit
      const res = await fetch(e.request)
      if (
        res.ok &&
        (url.pathname.startsWith('/cf-fonts/') || url.pathname.startsWith('/assets/IBMPlexSansSC-'))
      )
        await cache.put(e.request, res.clone())
      return res
    })(),
  )
})
