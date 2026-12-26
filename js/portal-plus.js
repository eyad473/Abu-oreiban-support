/*
 * Portal additions, loaded after app.js (classic scripts share its globals: API, api, $, esc,
 * supportSessionToken, verifiedFamily, familyRequests, renderNotifications, tab, toast ...).
 *
 * 1. Family data without internet: the answers of /support/lookup, /support/notifications and
 *    /support/distributions are kept on this device, encrypted with AES-GCM under a key that
 *    cannot leave the browser (WebCrypto, stored in IndexedDB). Shown when the network fails or
 *    is too slow, and erased at sign-out or when the session ends.
 * 2. Conversation on a request: the full thread, and a reply box with attachments.
 * 3. Confidential complaints and suggestions (the name reaches the camp administration only).
 * 4. «حسابي وأجهزتي»: notifications on this device (Web Push) and the family's signed-in devices.
 * 5. Reading preferences remembered on this device (no personal data).
 * 6. Android: a banner to install the app, and the session handed to the app for notifications.
 */
(function(){
'use strict';
const IN_APP=/AbuOreibanPortalApp\//.test(navigator.userAgent);
const ANDROID=/Android/i.test(navigator.userAgent);
const APP_DOWNLOAD='https://distribution-lookup.eyad2000515.workers.dev/portal-app';
const fmtDate=t=>{const d=new Date(Number(t));return Number.isFinite(d.getTime())?d.toLocaleString('ar',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):''};

/* ================= 1. Encrypted copy for offline use (js/offline-vault.js) ================= */
const Vault=window.PortalVault,realFetch=window.PortalVault.realFetch,setOffline=window.PortalVault.setOffline;
window.addEventListener('online',()=>{if(Vault.offlineSince()&&supportSessionToken){refreshFamilyNotifications();if(typeof aidLoaded!=='undefined'&&aidLoaded)aidLoad(true)}});

/* Offline start: the request list also comes from the saved copy (app.js skips it while offline). */
async function loadSavedRequests(){
 if(navigator.onLine||!supportSessionToken||notificationsInitialized)return;
 const c=await Vault.load(supportSessionToken,'/support/notifications').catch(()=>null);
 if(!c||!Array.isArray(c.body.items))return;
 familyRequests=c.body.items;notificationsInitialized=true;setOffline(c.savedAt);renderNotifications();
}

/* ================= 2. Conversation on a request ================= */
const CLOSED=/تم\s*الحل|مرفوض|مغلق|ملغي|ملغى/;
const replyDrafts=new Map();   // ticket → text being written (survives list refreshes)
const replyFiles=new Map();    // ticket → File[]
const ownReplies=new Set();
window.__ownReplyTickets=ownReplies;
const ALLOWED_FILES=new Set(['image/jpeg','image/png','image/webp','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

function filesLine(files){return files&&files.length?`<span class="thread-files">${files.map(f=>`<span>${noteIcon('clip')}${esc(f.name)}</span>`).join('')}</span>`:''}
function threadMarkup(x){
 const msgs=Array.isArray(x.messages)?x.messages.slice():[];
 if(!msgs.some(m=>m.author==='staff')&&String(x.staffReply||'').trim())msgs.push({author:'staff',body:x.staffReply,createdAt:x.repliedAt||x.updatedAt});
 msgs.sort((a,b)=>Number(a.createdAt)-Number(b.createdAt));
 const all=[{author:'family',body:x.message||'',createdAt:x.createdAt,extra:x.requestedChanges,attachments:x.attachments},...msgs];
 let day='';
 const rows=all.map(m=>{
  const staff=m.author==='staff',d=noteDay(m.createdAt),sep=d&&d!==day?`<p class="thread-day"><span>${esc(d)}</span></p>`:'';day=d||day;
  return `${sep}<div class="thread-msg ${staff?'staff':'family'}"><small>${staff?noteIcon('tent')+'إدارة المخيم':'أنت'}</small><p>${esc(m.body)}</p>${m.extra?`<p class="thread-extra"><b>البيانات المطلوب تحديثها:</b> ${esc(m.extra)}</p>`:''}${filesLine(m.attachments)}<time>${Number(m.createdAt)?esc(noteClock(m.createdAt)):''}</time></div>`;
 }).join('');
 const st=statusInfo(x.status),end=CLOSED.test(String(x.status||''))?`<p class="thread-event is-${st.cls}">${noteIcon(st.cls==='rejected'?'close':'check')}${st.cls==='rejected'?'لم تتم الموافقة على الطلب':st.cls==='done'?'تم حل الطلب':'أُغلق الطلب'}${x.resolvedAt?' · '+esc(dateTimeLabel(x.resolvedAt)):''}</p>`:'';
 return '<div class="request-thread">'+rows+(end||(msgs.some(m=>m.author==='staff')?'':`<p class="thread-wait">${noteIcon('clock')}لم يصل رد من الإدارة بعد. سيصلك إشعار عند الرد.</p>`))+'</div>';
}
function replyBoxMarkup(x){
 const ticket=String(x.ticketNo||'');
 if(CLOSED.test(String(x.status||'')))return `<div class="thread-closed"><p>هذا الطلب مغلق. إذا بقي عندك شيء بخصوصه، أرسل طلب متابعة.</p><button type="button" class="btn secondary" data-follow-up="${esc(ticket)}">${noteIcon('send')}إرسال طلب متابعة</button></div>`;
 const files=replyFiles.get(ticket)||[];
 return `<form class="thread-reply" data-reply-ticket="${esc(ticket)}" novalidate><div class="thread-quick">${['شكرًا لكم','هل من جديد؟','ما زالت المشكلة قائمة'].map(t=>`<button type="button" data-quick-reply>${t}</button>`).join('')}</div><div class="thread-reply-files">${files.map((f,i)=>`<span>${esc(f.name)} <button type="button" data-reply-remove="${i}" aria-label="حذف ${esc(f.name)}">×</button></span>`).join('')}</div><p class="message" role="status"></p><div class="thread-write"><label class="thread-attach" title="إرفاق ملف">${noteIcon('clip')}<span class="visually-hidden">إرفاق ملف</span><input type="file" class="visually-hidden" multiple accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx"></label><label class="visually-hidden" for="reply-${esc(ticket)}">ردّك على الإدارة</label><textarea id="reply-${esc(ticket)}" maxlength="2000" rows="1" placeholder="اكتب ردّك…">${esc(replyDrafts.get(ticket)||'')}</textarea><button class="btn thread-send" type="submit" aria-label="إرسال الرد">${noteIcon('send')}</button></div></form>`;
}
window.requestDetailExtras=x=>threadMarkup(x)+replyBoxMarkup(x);

const list=$('notificationList');
list.addEventListener('input',e=>{const f=e.target.closest('.thread-reply');if(f&&e.target.tagName==='TEXTAREA')replyDrafts.set(f.dataset.replyTicket,e.target.value)});
list.addEventListener('change',async e=>{
 const f=e.target.closest('.thread-reply');if(!f||e.target.type!=='file')return;
 const ticket=f.dataset.replyTicket;const files=replyFiles.get(ticket)||[];const out=f.querySelector('.message');
 const picked=Array.from(e.target.files||[]);e.target.value='';
 for(const original of picked){
  const file=await fitFile(original);
  if(files.length>=3){out.textContent='الحد الأقصى ثلاثة ملفات.';out.className='message show err';break}
  if(!ALLOWED_FILES.has(file.type)){out.textContent='نوع الملف غير مسموح: '+file.name;out.className='message show err';continue}
  if(file.size>512*1024){out.textContent='حجم الملف أكبر من 512 كيلوبايت: '+file.name;out.className='message show err';continue}
  files.push(file);
 }
 replyFiles.set(ticket,files);if(!f.isConnected){renderNotifications();return}
 f.querySelector('.thread-reply-files').innerHTML=files.map((x,i)=>`<span>${esc(x.name)} <button type="button" data-reply-remove="${i}" aria-label="حذف ${esc(x.name)}">×</button></span>`).join('');
});
list.addEventListener('click',e=>{
 const q=e.target.closest('[data-quick-reply]');if(q){const t=q.closest('form').querySelector('textarea');t.value=(t.value.trim()?t.value.trimEnd()+' ':'')+q.textContent;t.dispatchEvent(new Event('input',{bubbles:true}));t.focus();return}
 const b=e.target.closest('[data-reply-remove]');if(!b)return;
 const f=b.closest('.thread-reply');const files=replyFiles.get(f.dataset.replyTicket)||[];files.splice(Number(b.dataset.replyRemove),1);
 b.parentElement.remove();
});
list.addEventListener('submit',async e=>{
 const f=e.target.closest('.thread-reply');if(!f)return;e.preventDefault();
 const ticket=f.dataset.replyTicket,text=f.querySelector('textarea').value.trim(),out=f.querySelector('.message'),btn=f.querySelector('button[type=submit]');
 const say=(t,k)=>{out.textContent=t;out.className='message show '+k};
 if(text.length<2){say('اكتب ردّك أولًا.','err');return}
 if(!navigator.onLine){say('لا يوجد اتصال بالإنترنت. ردّك محفوظ هنا، أرسله عند عودة الاتصال.','err');return}
 btn.disabled=true;btn.classList.add('is-loading');
 try{
  const attachments=await Promise.all((replyFiles.get(ticket)||[]).map(fileAsRequestPayload));
  await api('/support/reply',{ticketNo:ticket,message:text,attachments});
  replyDrafts.delete(ticket);replyFiles.delete(ticket);ownReplies.add(ticket);
  toast('تم إرسال ردّك إلى إدارة المخيم','ok');
  familyNotificationsLastFetch=0;await refreshFamilyNotifications();
  const item=familyRequests.find(x=>String(x.ticketNo)===ticket);
  if(item){readNotifications.add(requestNoticeKey(item));persistReadNotifications();renderNotifications()}
 }catch(err){say(err.message||'تعذر إرسال الرد. حاول مرة أخرى.','err')}
 finally{btn.disabled=false;btn.classList.remove('is-loading')}
});

/* ================= 3. Confidential complaints and suggestions ================= */
const typeSelect=$('requestType'),confWrap=$('confidentialWrap'),confBox=$('confidentialToggle');
function syncConfidential(){const can=['شكوى','اقتراح'].includes(typeSelect.value);if(confWrap)confWrap.classList.toggle('hidden',!can);if(!can&&confBox)confBox.checked=false}
typeSelect.addEventListener('change',syncConfidential);syncConfidential();
window.requestIsConfidential=()=>!!(confBox&&confBox.checked&&['شكوى','اقتراح'].includes(typeSelect.value));

/* ================= 4. Account: notifications and devices ================= */
const pushBtn=$('pushToggle'),pushState=$('pushState'),devList=$('deviceList');
function b64ToBytes(s){s=s.replace(/-/g,'+').replace(/_/g,'/');const bin=atob(s+'='.repeat((4-s.length%4)%4));return Uint8Array.from(bin,c=>c.charCodeAt(0))}
async function pushSubscription(){if(!('serviceWorker'in navigator)||!('PushManager'in window))return null;const reg=await navigator.serviceWorker.ready;return reg.pushManager.getSubscription()}
async function paintPush(){
 if(!pushBtn)return;
 if(IN_APP){pushState.textContent='الإشعارات يرسلها تطبيق البوابة على هذا الجوال. يمكنك إيقافها من إعدادات الإشعارات في الجوال.';pushBtn.hidden=true;return}
 if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)){
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  pushState.textContent=ios?'على آيفون: أضف البوابة إلى الشاشة الرئيسية (زر المشاركة ← «إضافة إلى الشاشة الرئيسية») ثم افتحها من أيقونتها لتفعيل الإشعارات.':'هذا المتصفح لا يدعم الإشعارات.';
  pushBtn.hidden=true;return;
 }
 pushBtn.hidden=false;
 const sub=await pushSubscription().catch(()=>null);
 if(Notification.permission==='denied'){pushState.textContent='الإشعارات محظورة في إعدادات المتصفح لهذا الموقع. فعّلها من إعدادات الموقع ثم عد إلى هنا.';pushBtn.textContent='تفعيل الإشعارات';pushBtn.disabled=true;return}
 pushBtn.disabled=false;
 pushBtn.textContent=sub?'إيقاف الإشعارات على هذا الجهاز':'تفعيل الإشعارات على هذا الجهاز';
 pushBtn.setAttribute('aria-pressed',String(!!sub));
 pushState.textContent=sub?'مفعّلة: يصلك إشعار عند رد الإدارة على طلباتك أو تغيّر حالتها، وعند نشر إعلان جديد، حتى لو كانت البوابة مغلقة.':'غير مفعّلة على هذا الجهاز.';
}
async function enablePush(){
 const perm=await Notification.requestPermission();if(perm!=='granted'){await paintPush();return}
 const key=await (await realFetch(API+'/support/push/key',{cache:'no-store'})).json();
 const reg=await navigator.serviceWorker.ready;
 const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64ToBytes(key.publicKey)});
 await api('/support/push/subscribe',sub.toJSON());
 toast('تم تفعيل الإشعارات على هذا الجهاز','ok');
}
async function disablePush(){
 const sub=await pushSubscription();if(!sub)return;
 try{await api('/support/push/unsubscribe',{endpoint:sub.endpoint})}catch(e){}
 await sub.unsubscribe();toast('تم إيقاف الإشعارات على هذا الجهاز','ok');
}
if(pushBtn)pushBtn.addEventListener('click',async()=>{
 if(!navigator.onLine){toast('تفعيل الإشعارات يحتاج اتصالًا بالإنترنت','err');return}
 pushBtn.disabled=true;
 try{(await pushSubscription())?await disablePush():await enablePush()}
 catch(e){toast('تعذر تغيير إعداد الإشعارات: '+(e.message||''),'err')}
 finally{pushBtn.disabled=false;paintPush()}
});
/* Keep the server in step when the browser renewed the subscription. */
async function resyncPush(){try{const sub=await pushSubscription();if(sub&&supportSessionToken&&navigator.onLine)await api('/support/push/subscribe',sub.toJSON())}catch(e){}}

async function loadDevices(){
 if(!devList||!supportSessionToken)return;
 if(!navigator.onLine){devList.innerHTML='<p class="sub">قائمة الأجهزة تحتاج اتصالًا بالإنترنت.</p>';return}
 devList.innerHTML=window.skeletonMarkup?skeletonMarkup('جارٍ تحميل الأجهزة…',2,'row'):'جارٍ التحميل…';
 try{
  const r=await realFetch(API+'/support/devices',{headers:{'X-Support-Session':supportSessionToken},cache:'no-store'});const b=await r.json();
  if(!r.ok||!b.ok||!Array.isArray(b.items))throw Error();
  const others=b.items.filter(x=>!x.current).length;
  devList.innerHTML='<ul class="device-list">'+b.items.map(d=>`<li><span class="device-ico" aria-hidden="true"><svg class="pi" focusable="false"><use href="#i-device"/></svg></span><div><b>${esc(d.device)}${d.current?' <span class="pill">هذا الجهاز</span>':''}</b><small>آخر استخدام: ${esc(fmtDate(d.lastSeen))}</small></div>${d.current?'':`<button type="button" class="btn secondary" data-revoke="${esc(d.id)}">إخراج</button>`}</li>`).join('')+'</ul>'+(others?`<button type="button" class="btn secondary" data-revoke="others">تسجيل الخروج من كل الأجهزة الأخرى (${others})</button>`:'<p class="sub">لا توجد أجهزة أخرى مسجلة الدخول بحساب أسرتك.</p>');
 }catch(e){devList.innerHTML='<p class="sub">تعذر تحميل قائمة الأجهزة الآن. حاول لاحقًا.</p>'}
}
if(devList)devList.addEventListener('click',async e=>{
 const b=e.target.closest('[data-revoke]');if(!b)return;
 const all=b.dataset.revoke==='others';
 if(!await uiConfirm(all?'سيتم تسجيل الخروج من كل الأجهزة الأخرى. متابعة؟':'سيتم تسجيل الخروج من هذا الجهاز. متابعة؟',{ok:'تسجيل الخروج',cancel:'إلغاء'}))return;
 b.disabled=true;
 try{await api('/support/devices/revoke',{id:b.dataset.revoke});toast('تم تسجيل الخروج من الجهاز','ok');loadDevices()}
 catch(err){toast(err.message||'تعذر تنفيذ الطلب','err');b.disabled=false}
});

/* ================= 5. Reading preferences remembered ================= */
const A11Y_KEY='abuOreibanReadingPrefs';
function saveA11y(){try{localStorage.setItem(A11Y_KEY,JSON.stringify({font:typeof fontLevel==='number'?fontLevel:0,contrast:document.body.classList.contains('high-contrast'),motion:document.body.classList.contains('reduce-motion')}))}catch(e){}}
(function restoreA11y(){
 let p=null;try{p=JSON.parse(localStorage.getItem(A11Y_KEY)||'null')}catch(e){}
 if(!p)return;
 if(typeof p.font==='number'&&p.font){fontLevel=Math.max(-2,Math.min(2,p.font));setFont()}
 if(p.contrast){document.body.classList.add('high-contrast');$('contrastToggle')?.setAttribute('aria-pressed','true')}
 if(p.motion){document.body.classList.add('reduce-motion');$('motionToggle')?.setAttribute('aria-pressed','true')}
})();
// This file loads after app.js, so these listeners run after its own and see the new state.
['fontLarger','fontSmaller','fontReset','contrastToggle','motionToggle'].forEach(id=>$(id)?.addEventListener('click',saveA11y));
addEventListener('pagehide',saveA11y);

/* ================= 6. Android app ================= */
function tellApp(message){try{if(IN_APP&&window.AbuOreibanApp)window.AbuOreibanApp.postMessage(JSON.stringify(message))}catch(e){}}
function installBanner(){
 if(IN_APP||!ANDROID)return;
 try{if(localStorage.getItem('abuOreibanAppBannerClosed')==='1')return}catch(e){}
 const bar=document.createElement('aside');bar.className='app-banner';bar.setAttribute('aria-label','تطبيق البوابة');
 bar.innerHTML='<img src="/img/icon-192.png" alt="" width="40" height="40"><div><b>تطبيق بوابة أبو عريبان</b><small>أسرع، ويعمل بدون إنترنت، مع إشعارات الردود</small></div><a class="btn" href="'+APP_DOWNLOAD+'" rel="noopener">تحميل</a><button type="button" aria-label="إغلاق">×</button>';
 bar.querySelector('button').addEventListener('click',()=>{bar.remove();try{localStorage.setItem('abuOreibanAppBannerClosed','1')}catch(e){}});
 document.body.prepend(bar);
}

/* ================= Wiring into the portal's life cycle ================= */
let lastToken='';
function onSession(){
 if(!supportSessionToken||supportSessionToken===lastToken)return;
 lastToken=supportSessionToken;
 tellApp({type:'session',token:supportSessionToken,api:API});
 loadSavedRequests();paintPush();loadDevices();resyncPush();
 const want=new URLSearchParams(location.search).get('tab');
 if(want&&['home','data','aid','request','notifications'].includes(want)){
  tab(want);if(want==='notifications')refreshFamilyNotifications();
  history.replaceState(history.state,'',location.pathname);
 }
}
const header=$('portalHeader');
new MutationObserver(()=>{if(!header.classList.contains('hidden'))onSession()}).observe(header,{attributes:true,attributeFilter:['class']});
document.addEventListener('portal:closed',()=>{lastToken='';Vault.clear();tellApp({type:'logout'});setOffline(0);replyDrafts.clear();replyFiles.clear()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&supportSessionToken&&$('tab-data')&&!$('tab-data').classList.contains('hidden'))loadDevices()});
document.querySelector('[data-tab="data"]')?.addEventListener('click',()=>loadDevices());
installBanner();
})();
