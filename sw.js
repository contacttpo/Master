/* Placement Notice Board — service worker.
 * Does only two jobs: show a phone notification when the T&P Cell pushes an update, and put a
 * badge (red dot / number) on the app icon. It never caches pages, so it cannot show old content
 * and cannot interfere with any other page of the site (the admin panel, registration forms...).
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

// Present only so browsers treat the page as an installable app. It lets every request go to the network.
self.addEventListener('fetch', function () {});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }

  var title = data.title || 'Placement Notice Board';
  var options = {
    body: data.body || 'There is an update on the Notice Board. Tap to check.',
    icon: '/icons/icon-192.png',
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
