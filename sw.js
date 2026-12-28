/* Placement Notice Board — service worker.
 * Shows phone notifications, puts a badge on the app icon, and keeps a copy of the Notice Board
 * page itself so the app opens at once. The saved copy is shown immediately and replaced in the
 * background for the next opening. Drives and notices are still fetched fresh every time.
 * No other page of the site (admin panel, registration forms...) is ever cached.
 */
var SHELL_CACHE = 'nb-shell-v1';
var SHELL_PAGE = '/?page=notice';
var SHIM = '/gas-shim.js';

// Downloads a file and saves it, but only a normal, complete answer (never an error or a redirect).
function refresh(key, request) {
  return fetch(request).then(function (res) {
    if (!res.ok || res.redirected) return res;
    var copy = res.clone();
    return caches.open(SHELL_CACHE)
      .then(function (c) { return c.put(key, copy); })
      .catch(function () {})
      .then(function () { return res; });
  });
}

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(Promise.all([SHELL_PAGE, SHIM].map(function (u) {
    return refresh(u, new Request(u, { cache: 'reload' })).catch(function () {});
  })));
});
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  var key = null;
  if (req.mode === 'navigate' && url.searchParams.get('page') === 'notice') key = SHELL_PAGE;
  else if (url.pathname === SHIM && /[?&]page=notice/.test(req.referrer)) key = SHIM;
  if (!key) return;                       // everything else goes to the network as before

  var latest = refresh(key, req);
  event.waitUntil(latest.catch(function () {}));
  event.respondWith(caches.match(key).then(function (saved) { return saved || latest; }));
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }

  var title = data.title || 'Placement Notice Board';
  var options = {
    body: data.body || 'There is an update on the Notice Board. Tap to check.',
    icon: '/icons/icon-192-v2.png',
    badge: '/icons/badge-96.png',
    tag: data.tag || 'notice-update',
    renotify: true,
    data: { url: data.url || '/?page=notice&source=notification' }
  };

  event.waitUntil((async function () {
    await self.registration.showNotification(title, options);

    // Red dot / number on the app icon (works on installed apps: Android Chrome, iPhone iOS 16.4+, desktop Chrome).
    try {
      var shown = await self.registration.getNotifications();
      if (self.navigator && self.navigator.setAppBadge) await self.navigator.setAppBadge(shown.length || 1);
    } catch (e) {}

    // If the board is already open, tell it to refresh itself right away.
    try {
      var open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      open.forEach(function (c) { c.postMessage({ type: 'notice-update' }); });
    } catch (e) {}
  })());
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || '/?page=notice&source=notification';
  event.waitUntil((async function () {
    var open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (var i = 0; i < open.length; i++) {
      if (open[i].url.indexOf('page=notice') > -1 && 'focus' in open[i]) {
        try { open[i].postMessage({ type: 'notice-update' }); } catch (e) {}
        return open[i].focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
