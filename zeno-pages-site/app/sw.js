/* ZENO PWA service worker — bump CACHE_NAME for every published app release. */
const CACHE_NAME = 'zeno-app-shell-v9-ember-light';
const APP_SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './css/zeno-v2.css', './css/prototype.css', './css/ember-theme.css',
  './js/db.js', './js/install-gate.js', './js/app.js', './js/app-experience.js',
  './assets/icons/zeno-desktop-180-v1-1-3.png',
  './assets/icons/zeno-desktop-192-v1-1-3.png',
  './assets/icons/zeno-desktop-512-v1-1-3.png',
  './assets/icons/zeno-desktop-maskable-512-v1-1-3.png',
  './assets/images/zeno-app-mark-512.png', './assets/images/zeno-app-mark-192.png',
  './assets/images/home-red-tree-poster.webp', './assets/images/focus-temple-poster.webp',
  './assets/images/insights-mountains.webp', './assets/images/insights-fire.webp',
  './assets/images/planner-duel.webp', './assets/images/planner-bridge.webp',
  './assets/images/projects-staircase.webp'
];

self.addEventListener('install', event => {
  // Download the complete new shell first. Do NOT activate over an open app
  // until the user chooses the in-app Update now action.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'ZENO_SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith('zeno-app-shell-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin ||
      url.pathname.includes('/rest/v1/') ||
      url.pathname.includes('/auth/v1/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match(request);
        return cached || (await caches.match('./index.html'));
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    })
  );
});
