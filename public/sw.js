/* Offline shell. The build step (scripts/gen-sw.mjs) fills in PRECACHE and VERSION; in development this file lists nothing. */
const VERSION = "dev";
const PRECACHE = [];
self.addEventListener("install", (e) => { e.waitUntil(caches.open("ns-" + VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== "ns-" + VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).catch(() => (e.request.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
