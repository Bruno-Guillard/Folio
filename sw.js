const CACHE = 'folio-v6-79-collapsible-workshop';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=6.79',
  './assets/snow-crystal.webp?v=2',
  './assets/saira-expanded-bold-italic.woff',
  './db.js?v=6.47',
  './cloud.js?v=6.77',
  './chat-ui.js?v=1',
  './messages.js?v=1',
  './app.js?v=6.79',
  './folio-export.js?v=3',
  './seiko-calibres.js?v=1',
  './calibre-explorer.js?v=1',
  './manifest.webmanifest',
  './icons/dial-32.png',
  './icons/dial-192.png',
  './icons/dial-512.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192.png?v=2',
  './icons/icon-512.png?v=2'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('folio-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Ne jamais mettre en cache les appels privés Supabase ou d'autres origines.
  if (url.origin !== self.location.origin) return;

  // Android consulte le manifeste et les icônes pour mettre à jour son WebAPK.
  // Toujours privilégier les fichiers publiés, sans toucher aux données locales.
  const scopePath = new URL('./', self.location.href).pathname;
  const isInstallationAsset = url.pathname === scopePath + 'manifest.webmanifest' ||
    url.pathname.startsWith(scopePath + 'icons/');
  if (isInstallationAsset) {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request, { cache: 'reload' });
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {}));
          return response;
        }
        return (await caches.match(event.request)) || response;
      } catch (error) {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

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

