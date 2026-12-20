// App files: network first (so updates show up straight away), cache as offline fallback.
// LRCLIB requests are not touched; the app caches lyrics itself.
const RELEASE = '1.3.27';
const CACHE = 'ca-v'+RELEASE;
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'vendor/pinyin-pro.js', 'vendor/t2s.js','vendor/s2t.js','vendor/ko-rom.js','vendor/vi.js','vendor/pop.js','vendor/ko-artists.js', 'vendor/catalog.js', 'vendor/to-jyutping.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  const files=SHELL.map(name=>new Request(name,{cache:'reload'}));
  await cache.addAll(files);
  // A partially propagated Pages deployment should never replace the working shell.
  const html=await (await cache.match('index.html')).text();
  const js=await (await cache.match('app.js')).text();
  if(!html.includes('app.js?v='+RELEASE) || !js.includes("const VERSION = '"+RELEASE+"'"))
    throw Error('Release files are still propagating');
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async()=>{
  await self.clients.claim();
  const keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith('ca-v') && k!==CACHE).map(k=>caches.delete(k)));
})()));
self.addEventListener('message',e=>{
  if(e.data==='app-version')e.source?.postMessage({type:'app-version',version:RELEASE});
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // Only cache the Japanese dictionary and reader after a Japanese song is opened.
  if(['japanese.js','vendor/kana.js','vendor/ja-ipadic.bin'].some(name=>new URL(name,self.location).pathname===u.pathname)) {
    e.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const hit=await cache.match(e.request);
      if(hit)return hit;
      const res=await fetch(e.request);
      if(res.ok)try{await cache.put(e.request,res.clone());}catch{}
      return res;
    })());
    return;
  }
  // A controlled update opens the already installed shell, even if the network drops.
  if(e.request.mode==='navigate' && u.searchParams.get('caUpdate')===RELEASE) {
    e.respondWith(caches.open(CACHE).then(c=>c.match('index.html')).then(hit=>hit || fetch(e.request)));
    return;
  }
  if(u.searchParams.get('v')===RELEASE && SHELL.some(name=>new URL(name,self.location).pathname===u.pathname)) {
    e.respondWith(caches.open(CACHE).then(c=>c.match(u.pathname,{ignoreSearch:true})).then(hit=>hit || fetch(e.request)));
    return;
  }
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok && !u.search && e.request.mode!=='navigate') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
