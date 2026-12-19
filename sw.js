const CACHE='piccino-shell-v21';
const ASSETS=['./','./index.html','./style.css','./app.js','./navigation.js','./auth-client.js','./partner-ui.js','./memories-ui.js','./calendar-ui.js','./preparation-ui.js','./names.js','./rank-history.js','./name-tools.js','./discovery-ui.js','./manifest.webmanifest','./brand-mark.png','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png','./favicon.png','./preg-food-early.webp','./preg-food-middle.webp','./preg-food-later.webp','./preg-food-final.webp'];
const allowed=new Set(ASSETS.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('piccino-shell-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!allowed.has(e.request.url))return;
  e.respondWith(fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});}
    return r;
  }).catch(()=>caches.match(e.request).then(r=>r||Response.error())));
});

