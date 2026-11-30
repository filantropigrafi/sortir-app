const CACHE_NAME = "sortir-shell-v2";
const IMAGE_CACHE = "sortir-images-v2";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([
          "./",
          "./index.html",
          "./manifest.webmanifest",
          "./favicon.svg",
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith("sortir-") || key.startsWith("photosort-")) &&
                ![CACHE_NAME, IMAGE_CACHE].includes(key),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
async function store(cacheName, request, response) {
  if (!response.ok && response.type !== "opaque") return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
    if (cacheName === IMAGE_CACHE) {
      const keys = await cache.keys();
      await Promise.all(
        keys
          .slice(0, Math.max(0, keys.length - 120))
          .map((key) => cache.delete(key)),
      );
    }
  } catch {
    /* A full cache must never prevent the network response from reaching the app. */
  }
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          event.waitUntil(store(CACHE_NAME, "./index.html", response));
          return response;
        })
        .catch(
          async () => (await caches.match("./index.html")) || Response.error(),
        ),
    );
    return;
  }
  if (
    url.origin === self.location.origin &&
    /\/assets\/|\.(?:js|css|svg)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            event.waitUntil(store(CACHE_NAME, request, response));
            return response;
          }),
      ),
    );
    return;
  }
  if (request.destination === "image") {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((response) => {
              event.waitUntil(store(IMAGE_CACHE, request, response));
              return response;
            })
            .catch(() => Response.error()),
      ),
    );
  }
});
