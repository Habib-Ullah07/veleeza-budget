/* Veleeza ADHD Budget Planner — service worker.
   Caches the app files so it opens and works without internet. It never sees or sends budget data:
   budget data lives in IndexedDB and is not part of any network request. */
var VERSION = '1.0.0+f1eca69e';
var CACHE = 'veleeza-budget-' + VERSION;
var PRECACHE = ["./", "./css/app.css", "./fonts/dmserif.woff2", "./fonts/poppins-400.woff2", "./fonts/poppins-500.woff2", "./fonts/poppins-600.woff2", "./icons/apple-touch-icon.png", "./icons/favicon-32.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./index.html", "./js/app.js", "./js/db.js", "./js/engine.js", "./js/sample.js", "./manifest.webmanifest"];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    /* cache: 'reload' bypasses the HTTP cache so a new version never mixes with old files */
    return Promise.all(PRECACHE.map(function (url) { return cache.add(new Request(url, { cache: 'reload' })); }));
  }));
  /* First install activates immediately; updates wait until the user taps "Update ready". */
  if (!self.registration.active) self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('veleeza-budget-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    return self.clients.matchAll().then(function (cs) { cs.forEach(function (c) { c.postMessage({ type: 'CACHED', version: VERSION }); }); });
  }));
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* the app never loads anything from other sites */
  if (req.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(function (cache) {
      return cache.match('./index.html').then(function (hit) {
        return hit || fetch(req).catch(function () { return new Response('<h1>Offline</h1><p>Open the app once with internet so it can be saved for offline use.</p>', { headers: { 'Content-Type': 'text/html' } }); });
      });
    }));
    return;
  }
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
      });
    });
  }));
});
