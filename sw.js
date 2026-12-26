const CACHE = 'folio-v6-67-refresh-on-demand';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=6.67',
  './assets/snow-crystal.webp?v=2',
  './assets/saira-expanded-bold-italic.woff',
  './db.js?v=6.47',
  './cloud.js?v=6.50',
  './app.js?v=6.59',
  './folio-export.js?v=3',
  './seiko-calibres.js?v=1',
  './calibre-explorer.js?v=1',
  './manifest.webmanifest',
  './icons/dial-32.png',
  './icons/dial-192.png',
  './icons/dial-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Ne jamais mettre en cache les appels privés Supabase ou d'autres origines.
  if (url.origin !== self.location.origin) return;

  // Pour les navigations, privilégie le réseau pour recevoir rapidement les mises à jour.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
      return response;
    }))
  );
});

