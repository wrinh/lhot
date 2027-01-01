self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      try {
        for (let i = 0; i < files.length; i += 16) {
          const batch = files.slice(i, i + 16).map((path) => new Request(path, { cache: 'reload' }))
          await cache.addAll(batch)
        }
      } catch (error) {
        await caches.delete(CACHE)
        throw error
      }
      // Switch only after a complete offline copy is available. Never reload an open editor.
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      await self.clients.claim()
      for (const key of await caches.keys())
        if (key.startsWith('lhot-') && key !== CACHE) await caches.delete(key)
      for (const client of await self.clients.matchAll({ type: 'window' }))
        client.postMessage({ type: 'lhot:activated', entry: ENTRY })
    })(),
  ),
)

async function navigate(request) {
  try {
    const response = await fetch(request, { cache: 'no-store', signal: AbortSignal.timeout(4500) })
    if (response.ok) return response
    return (await caches.match('/', { cacheName: CACHE, ignoreVary: true })) ?? response
  } catch (error) {
    const fallback = await caches.match('/', { cacheName: CACHE, ignoreVary: true })
    if (fallback) return fallback
    throw error
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin || e.request.method !== 'GET') return
  if (e.request.mode === 'navigate') {
    e.respondWith(navigate(e.request))
    return
  }
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // The build manifest lists immutable, same-origin assets with no negotiated variants.
      const path = url.pathname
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
