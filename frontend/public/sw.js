/* BUSE AI University — Service Worker
   Caches app shell for full offline access.
   Serves cached app when network is unavailable (common in Zimbabwe).
*/

const CACHE_NAME = 'buse-ai-v1';
const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
];

// Install: cache app shell
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS))
  );
  self.skipWaiting();
});

// Activate: clear old caches
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch strategy:
//   - API requests: network first, offline fallback response
//   - App shell:    cache first, then network
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);

  // API calls — network first
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request).catch(() =>
        new Response(
          JSON.stringify({
            offline: true,
            answer: '[Offline] The AI backend is unreachable. Your notes are cached locally. Please reconnect to get AI responses.',
            sources: [],
            rag_used: false,
          }),
          { headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    return;
  }

  // App shell — cache first
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((res) => {
        if (res.ok && e.request.method === 'GET') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
        }
        return res;
      });
    })
  );
});
