/*
 * Family data without internet (loaded before app.js, so every request of the portal goes
 * through it). The answers of /support/lookup, /support/notifications and /support/distributions
 * are kept on this device, encrypted with AES-GCM under a key that cannot leave the browser
 * (WebCrypto key, non-extractable, stored in IndexedDB). They are shown when the server cannot be
 * reached or answers too slowly, and erased at sign-out or when the server ends the session.
 */
(function(){
'use strict';
const MOOOD='https://moood.eyad2000515.workers.dev';
const fmtDate=t=>{const d=new Date(Number(t));return Number.isFinite(d.getTime())?d.toLocaleString('ar',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):''};
const Vault=(()=>{
 const DB='abuOreibanVault',STORE='kv';let dbp=null,keyp=null;
 const db=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
 const tx=async(mode,fn)=>{const d=await db();return new Promise((res,rej)=>{const t=d.transaction(STORE,mode);const out=fn(t.objectStore(STORE));t.oncomplete=()=>res(out&&out.result);t.onerror=()=>rej(t.error)})};
 const get=k=>tx('readonly',s=>s.get(k));
 const put=(k,v)=>tx('readwrite',s=>s.put(v,k));
 async function key(){
  if(keyp)return keyp;
  keyp=(async()=>{let k=await get('key');if(!k){k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await put('key',k)}return k})();
  keyp.catch(()=>{keyp=null});return keyp;
 }
 async function tokenId(token){const d=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));return [...d.slice(0,10)].map(b=>b.toString(16).padStart(2,'0')).join('')}
 return {
  ok:!!(window.indexedDB&&window.crypto&&crypto.subtle),
  async save(token,path,body){const k=await key();const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(body)));await put('data:'+await tokenId(token)+':'+path,{iv,data,savedAt:Date.now()})},
  async load(token,path){const rec=await get('data:'+await tokenId(token)+':'+path);if(!rec)return null;const k=await key();const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:rec.iv},k,rec.data);return {body:JSON.parse(new TextDecoder().decode(plain)),savedAt:rec.savedAt}},
  async clear(){try{await tx('readwrite',s=>s.clear());keyp=null}catch(e){}}
 };
})();

const CACHED_PATHS=['/support/lookup','/support/notifications','/support/distributions'];
const SLOW_NETWORK_MS=8000;
const realFetch=window.fetch.bind(window);
let offlineSince=0;
window.fetch=async function(input,init){
 const url=typeof input==='string'?input:input&&input.url||'';
 const path=url.startsWith(MOOOD)?url.slice(MOOOD.length).split('?')[0]:'';
 if(!Vault.ok||!CACHED_PATHS.includes(path))return realFetch(input,init);
 const token=(init&&init.headers&&(init.headers['X-Support-Session']||(init.headers.get&&init.headers.get('X-Support-Session'))))||'';
 if(!token)return realFetch(input,init);
 const network=realFetch(input,init).then(res=>{
  if(res.status===401){Vault.clear();return res}
  if(res.ok)res.clone().json().then(b=>{if(b&&b.ok){Vault.save(token,path,b).catch(()=>{});setOffline(0)}}).catch(()=>{});
  return res;
 });
 network.catch(()=>{});
 const fromCache=async()=>{const c=await Vault.load(token,path).catch(()=>null);if(!c)return null;setOffline(c.savedAt);return new Response(JSON.stringify(c.body),{status:200,headers:{'Content-Type':'application/json','X-From-Device-Cache':'1'}})};
 // Slow network: after 8 seconds show the saved copy; the network answer still refreshes it.
 let timer;const slow=new Promise(res=>{timer=setTimeout(async()=>res(await fromCache()),SLOW_NETWORK_MS)});
 try{
  const first=await Promise.race([network,slow.then(r=>r||network)]);
  clearTimeout(timer);return first;
 }catch(err){
  clearTimeout(timer);const cached=await fromCache();if(cached)return cached;throw err;
 }
};

function setOffline(savedAt){
 offlineSince=savedAt||0;
 let bar=document.getElementById('offlineDataBar');
 if(!bar){bar=document.createElement('div');bar.id='offlineDataBar';bar.className='offline-data-bar';bar.setAttribute('role','status');bar.hidden=true;document.body.prepend(bar)}
 if(!savedAt){bar.hidden=true;return}
 bar.textContent='أنت تتصفح بدون إنترنت: تعرض البوابة آخر بيانات محفوظة على هذا الجهاز ('+fmtDate(savedAt)+'). ستتحدث تلقائيًا عند عودة الاتصال.';
 bar.hidden=false;
}

window.PortalVault={ok:Vault.ok,save:Vault.save,load:Vault.load,clear:Vault.clear,realFetch,setOffline,offlineSince:()=>offlineSince};
})();
