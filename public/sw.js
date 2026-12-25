/* HiSi офлайн кэші. API жауаптары ешқашан сақталмайды. */
const CACHE = "hisi-v3";
const START = ["/app", "/brand/hisi.svg", "/brand/mark-192.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(START)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const keep = (r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); } return r; };
  // Бірден кэштен беріледі. _next файлдарының аты мазмұнына байланған, ал /brand суреті өзгерсе, CACHE нұсқасын көтер: әйтпесе бұрын кіргендерде ескісі қалады
  if (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/brand/")) { e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then(keep))); return; }
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).then(keep).catch(() => caches.match(e.request).then((r) => r || caches.match("/app"))));
});
