// Service worker: makes the app installable and usable offline (PLAN.md §8).
//
// The build (vite.config.ts) replaces the two placeholders below with the
// list of files in dist/ and a hash of that list. In `npm run dev` this file
// is not registered at all.
const VERSION = "d4fa2b7bdd74"
const PRECACHE = ["assets/index-B7EmGbIq.css","assets/index-BQyJKk6A.js","data/caro-slav-black.json","data/e4-white.json","data/london-white.json","engine/stockfish-19-lite-single.js","engine/stockfish-19-lite-single.wasm","favicon.svg","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","index.html","manifest.webmanifest"]
const CACHE = `opening-trainer-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((path) => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('opening-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Other origins (game imports from Lichess / Chess.com) always go to the network.
  if (url.origin !== self.location.origin) return

  // Pages: fresh from the network when online, the cached app shell when not.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('index.html', { cacheName: CACHE }).then((r) => r || Response.error())))
    return
  }

  // Everything else is versioned with the build: cache first.
  event.respondWith(
    caches.match(request, { cacheName: CACHE }).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return res
        }),
    ),
  )
})
