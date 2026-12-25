// App installabile e utilizzabile offline. La pubblicazione sostituisce «dev» con la versione.
const CACHE = "alice-9ba07cfc68a9";
const SHELL = ["./", "style.css", "app.js", "logic.js", "store.js", "web.js", "motion.js", "colors.js", "theme-init.js", "catalog.json", "expansions.json", "manifest.webmanifest",
  "fonts/inter-latin-wght-normal.woff2", "fonts/inter-latin-ext-wght-normal.woff2", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "no-cache" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith("alice-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url); if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // file grandi che cambiano solo con una nuova versione: prima la copia salvata
  const big = /(catalog|catalog-more|expansions)\.json$|\.woff2$/.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = () => cache.match(e.request, { ignoreSearch: true });
    if (big) { const h = await hit(); if (h) return h; }
    try {
      const res = await fetch(e.request, big ? {} : { signal: AbortSignal.timeout(5000) });
      if (big && res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    }
    catch (err) { const h = await hit(); if (h) return h; throw err; }
  })());
});
