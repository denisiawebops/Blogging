// ============================================================================
// TripLedger Pro — Production Service Worker
// Strategy:
//   - Cache-first for same-origin static assets (Trip-calculator.html, manifest, icons)
//   - Network-first with cache fallback for external CDNs / dynamic requests
//   - Automatic old-cache cleanup on activate
// ============================================================================

const CACHE_VERSION = 'tripledger-pro-v1';
const STATIC_ASSETS = [
  '/Trip-calculator.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      // Cache core static assets; skip individual failures so install still succeeds
      return Promise.allSettled(
        STATIC_ASSETS.map((url) => cache.add(url).catch((err) => console.warn('[SW] Pre-cache skipped:', url, err)))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((oldKey) => caches.delete(oldKey))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    // Cache-first for same-origin static assets
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        }).catch(() => {
          // Offline fallback to the main app shell for navigation requests
          if (request.mode === 'navigate') {
            return caches.match('/Trip-calculator.html');
          }
        });
      })
    );
  } else {
    // Network-first with safe cache fallback for external CDNs (Tailwind, Fonts, Lucide)
    event.respondWith(
      fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const copy = networkResponse.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
        }
        return networkResponse;
      }).catch(() => caches.match(request))
    );
  }
});

// Allow the page to trigger immediate activation on update
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
