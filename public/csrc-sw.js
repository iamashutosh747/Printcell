// Network first, so a new deploy is picked up at once; the cache is only the offline fallback.
const CACHE = "csrc-shell-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("csrc-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return; // data always goes live
  const page = request.mode === "navigate" && url.pathname === "/csrc";
  if (!page && !url.pathname.startsWith("/_next/static/")) return;
  const key = page ? "/csrc" : request;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.status === 200 && !response.redirected) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(key, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(key)) ?? Response.error()),
  );
});
