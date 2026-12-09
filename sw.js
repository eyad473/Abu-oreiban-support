/* Cache only the public application shell and public fonts; never cache API or private responses. */
const VERSION='redesign5-shell-v12';
const PREFIX='abu-oreiban-residents-';
const CACHE=PREFIX+VERSION;
const FONT_CACHE=PREFIX+'fonts-v1';
const SHELL=[
 './index.html','./manifest.webmanifest',
 './css/base.css','./css/motion.css','./css/interactive.css','./css/dark-theme.css','./css/design-system.css',
 './js/app.js','./js/motion.js','./js/interactive.js','./js/theme.js'
];
const scope=self.registration.scope;
const shellURL=new URL('./index.html',scope).href;
const shellAssets=new Set(SHELL.map(path=>new URL(path,scope).href));
const FONT_HOSTS=new Set(['fonts.googleapis.com','fonts.gstatic.com']);

self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE)
  .then(cache=>cache.addAll(SHELL.map(path=>new Request(path,{cache:'reload'}))))
  .then(()=>self.skipWaiting()));
 // If a file cannot be fetched, install fails and the previous, complete cache stays in use.
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE&&key!==FONT_CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});

/* Network first, so updates appear at once; the cached copy is used only when offline. */
function networkFirst(event,request,cacheKey){
 event.respondWith(fetch(request).then(response=>{
  if(response.ok&&response.type==='basic'){
   const copy=response.clone();
   event.waitUntil(caches.open(CACHE).then(cache=>cache.put(cacheKey,copy)));
  }
  return response;
 }).catch(async()=>(await caches.match(cacheKey,{ignoreSearch:true}))||Response.error()));
}

self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.cache==='no-store')return;
 const url=new URL(request.url);

 // Public web font (stylesheet + font files): serve from cache, refresh in the background.
 if(FONT_HOSTS.has(url.hostname)){
  event.respondWith(caches.open(FONT_CACHE).then(async cache=>{
   const cached=await cache.match(request);
   const network=fetch(request).then(response=>{if(response.ok||response.type==='opaque')cache.put(request,response.clone());return response});
   if(cached){event.waitUntil(network.catch(()=>{}));return cached}
   return network;
  }));
  return;
 }
 if(url.origin!==self.location.origin)return;

 const isShellNavigation=request.mode==='navigate'&&(url.pathname===new URL('./',scope).pathname||url.pathname===new URL('./index.html',scope).pathname);
 if(isShellNavigation){networkFirst(event,request,shellURL);return}
 const asset=url.origin+url.pathname;
 if(shellAssets.has(asset)){networkFirst(event,request,asset);return}
 // All other requests bypass service-worker caching (including API and user data).
});
