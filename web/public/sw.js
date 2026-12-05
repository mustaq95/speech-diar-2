// Offline support for the home-screen app. Plain service worker, no build step.
// Bump VERSION only when this file's caching changes: index.html refreshes itself and assets are hashed.
const VERSION = 'v1'
const SHELL = 'umrah-shell-' + VERSION // app shell, hashed assets, maps, fonts
const BOOKS = 'umrah-books-' + VERSION // PDFs and their search text, kept apart because they are big
const SHELL_FILES = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/maps/makkah.json', '/maps/madinah.json']

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL)
    // One by one, so a missing file never fails the install.
    await Promise.all(SHELL_FILES.map(u => cache.add(u).catch(() => {})))
    // Also the hashed JS/CSS index.html points at: the first visit loaded them before this worker existed.
    const html = await (await cache.match('/index.html'))?.text() || ''
    await Promise.all([...new Set(html.match(/\/assets\/[^"'\s>]+/g))].map(u => cache.add(u).catch(() => {})))
  })())
})

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL && k !== BOOKS) await caches.delete(k)
    await self.clients.claim()
  })())
})

const keep = r => r && (r.ok || r.type === 'opaque') // opaque = the no-cors Google Fonts stylesheet

// Serve from cache; otherwise fetch, store and serve.
async function cacheFirst(e, name) {
  const hit = await caches.match(e.request)
  if (hit) return hit
  const res = await fetch(e.request)
  if (keep(res)) { const copy = res.clone(); e.waitUntil(caches.open(name).then(c => c.put(e.request, copy))) } // clone now: the page reads res
  return res
}

// The network, stored for later; the stored copy when offline or after 3 s without an answer.
async function networkFirst(e, name) {
  try {
    const res = await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(no, 3000))])
    if (keep(res)) { const copy = res.clone(); e.waitUntil(caches.open(name).then(c => c.put(e.request, copy))) }
    return res
  } catch {
    return (await caches.match(e.request)) || fetch(e.request)
  }
}

// Serve from cache straight away and refresh it in the background; wait for the network only on a miss.
async function staleWhileRevalidate(e, name) {
  const hit = await caches.match(e.request)
  const fresh = fetch(e.request).then(async res => {
    if (keep(res)) await (await caches.open(name)).put(e.request, res.clone())
    return res
  })
  e.waitUntil(fresh.catch(() => {}))
  return hit || fresh
}

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return // sync PUTs and anything else go straight to the network
  const url = new URL(req.url)
  const same = url.origin === location.origin
  if (same && url.pathname.startsWith('/api/')) return // weather and sync must be live; the app copes when they fail

  // Pages: network first so a new deploy shows up, but give up after 3 s and open the cached app.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(no, 3000))])
        if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(SHELL).then(c => c.put('/index.html', copy))) }
        return res
      } catch {
        return (await caches.match('/index.html')) || fetch(req)
      }
    })())
    return
  }

  // The du'a list changes when du'as are added, so it comes from the network when online (cached copy offline);
  // cache-first kept a phone on the first version it ever saw.
  if (same && url.pathname === '/books/duas.json') return e.respondWith(networkFirst(e, BOOKS))
  if (same && url.pathname.startsWith('/books/')) {
    // Cache first, stored when a book is first opened. pdf.js also asks for byte ranges when the server allows
    // them: online those pass through, and a cached copy hides Accept-Ranges so pdf.js reads it whole offline.
    if (req.headers.has('range')) return
    e.respondWith((async () => {
      const hit = await caches.match(req)
      if (!hit) return cacheFirst(e, BOOKS)
      const headers = new Headers(hit.headers); headers.delete('accept-ranges')
      return new Response(hit.body, { status: hit.status, headers })
    })())
    return
  }
  if (same && url.pathname.startsWith('/assets/')) return e.respondWith(cacheFirst(e, SHELL)) // hashed, never change
  if (same && url.pathname.startsWith('/maps/')) return e.respondWith(staleWhileRevalidate(e, SHELL))
  if (url.hostname === 'fonts.gstatic.com') return e.respondWith(cacheFirst(e, SHELL)) // font files are versioned by URL
  if (url.hostname === 'fonts.googleapis.com') return e.respondWith(staleWhileRevalidate(e, SHELL))
  // Everything else (icons, manifest): the cached copy if there is one, else the network.
  if (same) e.respondWith(caches.match(req).then(hit => hit || fetch(req)))
})
