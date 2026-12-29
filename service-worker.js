const scope = self.registration.scope;
const prefix = 'academic-desk:' + scope + ':';
const CACHE = prefix + '26.12.30-1';
const ASSETS = ['./index.html','./styles.css?v=26.12.30-1','./app.js?v=26.12.30-1','./db.js?v=26.12.02-7','./event-merge.js?v=26.12.16-8','./workflow-tools.js?v=26.12.16-9','./image-event-scan.js?v=26.12.24-1','./journal-directory.js?v=26.12.24-1','./journal-metrics.js?v=26.12.24-1','./csv-export.js?v=26.12.24-1','./lab-config.js','./academic-search.js?v=26.12.30-1','./open-access-reader.js?v=26.12.26-2','./research-citations.js?v=26.12.30-1','./day-rollover.js?v=26.12.30-1','./app-updates.js?v=26.12.30-1','./manifest.webmanifest','./logo-192.png','./logo-512.png','./InterVariable.woff2'];
const shell = new URL('./index.html', scope).href;
const assets = new Set(ASSETS.map(path => new URL(path, scope).href));
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll([...assets].map(url => new Request(url, {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.map(async key => {
    if (key === CACHE) return;
    if (key.startsWith(prefix)) { await caches.delete(key); return; }
    if (/^academic-desk-v[\d.-]+$/.test(key)) {
      const legacy = await caches.open(key);
      const entries = await legacy.keys();
      if (entries.some(entry => entry.url === shell) && entries.every(entry => entry.url.startsWith(scope))) await caches.delete(key);
    }
  }));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isShell = request.mode === 'navigate' && [scope, shell].includes(url.origin + url.pathname);
  const sdk = url.origin === 'https://www.gstatic.com' && /^\/firebasejs\/10\.13\.2\/firebase-(app|auth|firestore)\.js$/.test(url.pathname) && !url.search;
  if (!isShell && !sdk && !assets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(isShell ? shell : request);
    if (hit) return hit;
    const response = await fetch(request);
    if (sdk && response.ok && !response.redirected) await cache.put(request, response.clone());
    return response;
  })());
});
// The first page may load the SDK before this worker takes control.
self.addEventListener('message', event => {
  if(event.data?.type==='GET_APP_RELEASE'){
    event.ports[0]?.postMessage({type:'APP_RELEASE',release:CACHE.slice(prefix.length)});
    return;
  }
  if (event.data !== 'cache-lab-sdk') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(['app','auth','firestore'].map(async name => {
      const url = 'https://www.gstatic.com/firebasejs/10.13.2/firebase-' + name + '.js';
      if (await cache.match(url)) return;
      const response = await fetch(url,{mode:'cors',credentials:'omit',cache:'force-cache'});
      if (response.ok && !response.redirected) await cache.put(url,response);
    }));
  })().catch(() => {}));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destination = new URL('./#notifications', scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window'});
    const client = windows.find(win => win.url.split('#')[0] === destination.split('#')[0]);
    if (!client) return self.clients.openWindow(destination);
    await client.navigate(destination);
    return client.focus();
  })());
});
