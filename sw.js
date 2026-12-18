// Offline support. Online, every request goes to the network first (revalidating
// past the host's 10-minute HTTP cache), so a new version shows up on the next
// load. Offline, the last copy saved in the cache is served instead. On a slow or
// patchy connection, the saved copy is used if the network hasn't answered within
// NETWORK_WAIT_MS; the network request carries on and refreshes the cache for next time.
const CACHE = "qiz-v12";
const NETWORK_WAIT_MS = 6000;
const FILES = ["./", "index.html", "style.css", "app.js", "questions.json",
  "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const cacheReady = caches.open(CACHE);
  // Fetch from the network and save a good answer. Resolves to null on failure.
  const network = fetch(req, { cache: "no-cache" })
    .then(async res => {
      if (res.ok) await (await cacheReady).put(req, res.clone());
      return res;
    })
    .catch(() => null);
  e.waitUntil(network); // let the cache refresh finish even if the saved copy was served
  e.respondWith((async () => {
    const cache = await cacheReady;
    const cached = await cache.match(req, { ignoreSearch: true });
    if (!cached) return (await network) || Response.error(); // nothing saved: wait for the network
    const timeout = new Promise(resolve => setTimeout(() => resolve("timeout"), NETWORK_WAIT_MS));
    const first = await Promise.race([network, timeout]);
    if (first && first !== "timeout") return first;
    return cached; // offline, failed or too slow
  })());
});
