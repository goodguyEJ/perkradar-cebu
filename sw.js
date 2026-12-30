const CACHE = "perkradar-v1";
const SITE_FILES = [
  "./",
  "index.html",
  "css/app.css",
  "js/app.js",
  "js/deals.js",
  "js/feed.js",
  "js/map.js",
  "js/store.js",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SITE_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // deals.json is left to the page, which keeps its own copy and tells the visitor when it is offline.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.endsWith("/deals.json")) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached ?? Response.error());
      if (cached) event.waitUntil(fresh);
      return cached ?? fresh;
    }),
  );
});
