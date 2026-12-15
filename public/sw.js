// Service worker. The build fills in the cache version and the precache list
// (every file in dist/, with hashed JS/CSS names), so each release gets a new cache.
const CACHE = 'material-timer-%CACHE_VERSION%';
const PRECACHE = '%PRECACHE%';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('material-timer') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Pages: network first, so a new release shows up; the cache keeps it working offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }
  // Assets: hashed or versioned with the cache, so cache first.
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});

// A notification's buttons (Stop, +1 min, Pause) go to the page, which acts without
// coming to the front; a click on the notification itself brings the app forward.
self.addEventListener('notificationclick', (event) => {
  const { action } = event;
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => 'focus' in c);
      if (action) {
        list.forEach((c) => c.postMessage({ type: 'mt-notification', action }));
        return;
      }
      return client ? client.focus() : self.clients.openWindow('./');
    }),
  );
});
