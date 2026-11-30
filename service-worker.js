const CACHE='academic-desk-v26.11.30-4';
const ASSETS=['./','./index.html','./styles.css?v=26.11.30-4','./app.js?v=26.11.30-4','./db.js','./image-event-scan.js?v=26.11.30-4','./lab-config.js','./manifest.webmanifest','./logo-192.png','./logo-512.png','./InterVariable.woff2'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok&&new URL(event.request.url).origin===location.origin){caches.open(CACHE).then(cache=>cache.put(event.request,response.clone()))}
    return response;
  }).catch(()=>caches.match(event.request).then(hit=>hit||caches.match('./index.html'))));
});
