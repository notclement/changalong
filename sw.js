// App files: network first (so updates show up straight away), cache as offline fallback.
// LRCLIB requests are not touched; the app caches lyrics itself.
const CACHE = 'ca-v1.3.15';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'vendor/pinyin-pro.js', 'vendor/t2s.js','vendor/s2t.js','vendor/ko-rom.js', 'vendor/catalog.js', 'vendor/to-jyutping.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
