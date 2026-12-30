const CACHE_NAME = 'fably-fonia-v1.1.0';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './assets/favicon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './js/theme-init.js',
  './js/app.js',
  './js/state.js',
  './js/routines.js',
  './js/audio.js',
  './js/routines-ui.js',
  './js/monitor.js',
  './js/bitacora.js',
  './js/sync.js',
  './js/profile.js'
];

const API_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Nunca cachear llamadas a Google Apps Script (coincidencia exacta de dominio)
  if (API_HOSTS.has(url.hostname)) {
    return;
  }

  // Google Fonts: Stale-while-revalidate para tipografía offline
  if (FONT_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 408 });
      })
    );
    return;
  }

  // Mismo origen: Network-first con respaldo inmediato en caché offline
  // Así las actualizaciones en GitHub Pages llegan al instante y sigue funcionando 100 % sin conexión.
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || caches.match('./index.html');
        })
    );
  }
});
