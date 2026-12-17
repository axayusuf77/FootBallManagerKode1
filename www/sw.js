/* Service Worker untuk Over-The-Air (OTA) Patch Overlay pada mode Web / PWA */
const OTA_CACHE = "ppm-ota-overlay-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  const d = event.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  if (d.type === "OTA_RESET") {
    event.waitUntil(caches.delete(OTA_CACHE));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ota/") || url.searchParams.has("_ota")) return;

  event.respondWith(
    caches.open(OTA_CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: false }).then((hit) => hit || fetch(req))
    )
  );
});
