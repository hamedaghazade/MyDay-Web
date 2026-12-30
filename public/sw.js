const CACHE_NAME = "myday-shell-v2";
const BASE_PATH = new URL("./", self.registration.scope).pathname;
const INDEX_URL = new URL("index.html", self.registration.scope).href;
const ROOT_URL = self.registration.scope;
const ASSETS_PATH = new URL("assets/", self.registration.scope).pathname;
const APP_SHELL = [ROOT_URL, INDEX_URL];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("myday-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE_PATH)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_URL, copy));
        }
        return response;
      }).catch(async () => (await caches.match(INDEX_URL)) || (await caches.match(ROOT_URL))),
    );
    return;
  }

  if (url.pathname.startsWith(ASSETS_PATH) || /\.(?:svg|png|webp|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })),
    );
  }
});
