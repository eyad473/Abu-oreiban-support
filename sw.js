/*
 * Service worker of the residents' portal. Caches only public files; never the API or family data.
 *
 * - The page (/) : network first, but after 4 seconds without an answer the saved copy is shown
 *   (and replaced in the background when the network answers). Works offline too.
 * - /dist and /fonts files carry a content hash (?v=...): served from the cache at once, they never
 *   go stale, because a change produces a new address. tools/build.mjs fills SHELL and the versions.
 */
const VERSION='build-fa5c3c7f31';
const PREFIX='abu-oreiban-residents-';
const CACHE=PREFIX+VERSION;
const SHELL=["/","/manifest.webmanifest","/dist/portal.css","/dist/offline-vault.min.js","/dist/app.min.js","/dist/motion.min.js","/dist/interactive.min.js","/dist/portal-plus.min.js","/dist/theme.min.js","/fonts/ibm-plex-sans-arabic-arabic-400.woff2","/fonts/ibm-plex-sans-arabic-arabic-500.woff2","/fonts/ibm-plex-sans-arabic-arabic-700.woff2"];
const ASSET_VERSIONS={"/dist/portal.css":"06594d7acf","/dist/pages.css":"714f94607f","/dist/offline-vault.min.js":"64ee9c3280","/dist/app.min.js":"e9fdff591c","/dist/motion.min.js":"2a8a5421cf","/dist/interactive.min.js":"83b65ddcd4","/dist/portal-plus.min.js":"1da34d4fcd","/dist/theme.min.js":"6e2288174c"};
const NAV_TIMEOUT_MS=4000;
const scope=self.registration.scope;
const shellURL=new URL('./',scope).href;

const versioned=path=>ASSET_VERSIONS[path]?path+'?v='+ASSET_VERSIONS[path]:path;

self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE)
  .then(cache=>cache.addAll(SHELL.map(path=>new Request(new URL(versioned(path),scope).href,{cache:'reload'}))))
  .then(()=>self.skipWaiting()));
 // If a file cannot be fetched, install fails and the previous, complete cache stays in use.
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
  if(self.registration.navigationPreload)await self.registration.navigationPreload.enable().catch(()=>{});
  await self.clients.claim();
 })());
});

function pageResponse(event){
 const fromNetwork=(event.preloadResponse?Promise.resolve(event.preloadResponse).then(r=>r||fetch(event.request)):fetch(event.request))
  .then(response=>{
   if(response.ok&&response.type==='basic'){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(shellURL,copy)))}
   return response;
  });
 event.waitUntil(fromNetwork.catch(()=>{}));
 return new Promise(resolve=>{
  let done=false;
  const useCache=async()=>{const cached=await caches.match(shellURL);if(cached&&!done){done=true;resolve(cached)}return cached};
  const timer=setTimeout(useCache,NAV_TIMEOUT_MS);
  fromNetwork.then(r=>{clearTimeout(timer);if(!done){done=true;resolve(r)}})
   .catch(async()=>{clearTimeout(timer);const cached=await useCache();if(!done){done=true;resolve(cached||Response.error())}});
 });
}

function cacheFirst(event){
 event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{
  if(response.ok&&response.type==='basic'){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(event.request,copy)))}
  return response;
 })));
}

self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.cache==='no-store')return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 const root=new URL('./',scope).pathname;
 if(request.mode==='navigate'&&(url.pathname===root||url.pathname===root+'index.html')){event.respondWith(pageResponse(event));return}
 if(url.pathname.startsWith(root+'dist/')||url.pathname.startsWith(root+'fonts/')||url.pathname===root+'manifest.webmanifest'){cacheFirst(event);return}
 // Everything else (including API calls and family data) bypasses the service worker.
});

/* Web Push: a reply or status change on a request, or a new announcement (sent by the Moood server). */
self.addEventListener('push',event=>{
 let data={};try{data=event.data?event.data.json():{}}catch(e){}
 const title=data.title||'بوابة أهالي مخيم أبو عريبان';
 event.waitUntil(self.registration.showNotification(title,{
  body:data.body||'لديك تحديث جديد في البوابة.',icon:'/img/icon-192.png',badge:'/img/favicon-32.png',
  tag:data.tag||'portal',renotify:true,dir:'rtl',lang:'ar',data:{url:data.url||'/'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL(event.notification.data&&event.notification.data.url||'/',self.location.origin);
 if(target.origin!==self.location.origin)return;
 event.waitUntil((async()=>{
  const wins=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const w of wins){if(new URL(w.url).origin===target.origin){await w.focus();return w.navigate(target.href)}}
  return self.clients.openWindow(target.href);
 })());
});
