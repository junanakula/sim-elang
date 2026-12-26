/* ELANG / SIMGURU PWA v5.8.3.3
 * Cache strictly limited to public static files. No API, credentials,
 * session pages, student data, attendance submissions or third-party requests.
 */
'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = 'simguru-pwa-' + encodeURIComponent(scope.pathname) + '-';
const cacheName = cachePrefix + 'v5.8.3.3';
const absolute = path => new URL(path, scope).href;
const offlineURL = absolute('offline.html');
const staticURLs = new Set([
  'offline.html',
  'manifest.webmanifest?v=5.8.2',
  'icons/icon-192.png?v=5.3',
  'icons/icon-512.png?v=5.3',
  'icons/apple-touch-icon.png?v=5.3',
  'css/style.css?v=5.4',
  'css/dashboard-glass.css?v=5.7',
  'css/pwa.css?v=5.2',
  'css/login-glass.css?v=5.4',
  'css/liquid-glass.css?v=5.8.3',
  'css/pagination.css?v=5.8.3.1',
  'js/app.js?v=5.8.3.3',
  'js/import-db-v5833.js?v=5.8.3.3',
  'js/pwa.js?v=5.2'
].map(absolute));
const entryURLs = new Set([scope.href, absolute('index.html')]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...staticURLs].map(url =>
      new Request(url, {cache: 'reload', credentials: 'omit', redirect: 'error'})
    ))
  ));
  // Do not force an update while staff are entering attendance.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;

  // Always fetch the entry page online; never store it in the SW cache.
  // If internet is unavailable, present an explicit offline page instead.
  if (request.mode === 'navigate' && entryURLs.has(url.href)) {
    event.respondWith((async () => {
      try {
        return await fetch(request, {cache: 'no-store'});
      } catch (_) {
        const cache = await caches.open(cacheName);
        return (await cache.match(offlineURL)) || new Response(
          'SIMGURU sedang offline. Sambungkan internet lalu muat ulang.',
          {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}
        );
      }
    })());
    return;
  }

  // Only return *pre-cached*, exact, public asset URLs. Never populate cache
  // from arbitrary runtime requests; do not handle navigations to any asset.
  if (request.mode !== 'navigate' && staticURLs.has(url.href)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(url.href)) || fetch(request);
    })());
  }
});
