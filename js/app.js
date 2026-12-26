const API='https://moood.eyad2000515.workers.dev';
let verifiedFamily=null;
let supportSessionToken='';
const SUPPORT_SESSION_KEY='abuOreibanSupportSessionV2';
let activeChallengeId='';
let familyRequests=[];
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeServerError(body,status,fallback){if(status>=500)return fallback;const message=typeof body?.error==='string'?body.error:'';return message&&message.length<=240?message:fallback}
async function api(path,body){const headers={'Content-Type':'application/json'};if(supportSessionToken)headers['X-Support-Session']=supportSessionToken;let r;try{r=await fetch(API+path,{method:'POST',headers,body:JSON.stringify(body||{}),cache:'no-store'})}catch(e){throw Error('تعذر الاتصال بالخادم. تحقق من الإنترنت ثم حاول مجددًا.')}let b={};try{b=await r.json()}catch{}if(!r.ok||!b.ok){if(r.status===401&&path!=='/support/logout')sessionExpired();const error=Error(safeServerError(b,r.status,'تعذر الاتصال بالخادم'));error.status=r.status;throw error}return b}
// Stage 3: avoid concurrent announcement requests and unnecessary DOM repaints.
let announcementsLoading=false;
let announcementsRenderedMarkup=null;
const announcementDateLong=new Intl.DateTimeFormat('ar',{year:'numeric',month:'long',day:'numeric'});
const announcementDateShort=new Intl.DateTimeFormat('ar',{year:'numeric',month:'short',day:'numeric'});
async function loadOfficialAnnouncements(){
 if(announcementsLoading||!navigator.onLine)return;
 announcementsLoading=true;
 const box=$('announcementsContent');if(!box)return;
 try{
  const r=await fetch(API+'/announcements',{method:'GET',headers:{'Accept':'application/json'},cache:'no-store'});
  const b=await r.json();if(!r.ok||!b.ok)throw Error(safeServerError(b,r.status,'تعذر تحميل الإعلانات'));
  const items=Array.isArray(b.items)?b.items:[];
  if(!items.length){const html='<div class="announcement-empty"><b>لا توجد إعلانات منشورة حالياً</b>ستظهر هنا التعميمات والتنويهات الرسمية فور اعتمادها ونشرها من إدارة المخيم.</div>';if(html!==announcementsRenderedMarkup){box.innerHTML=html;announcementsRenderedMarkup=html;}return;}
  const html='<div class="announcement-list">'+items.map(a=>{const p=a.priority==='عاجل'?'urgent':a.priority==='مهم'?'important':'normal';const d=Number(a.publishedAt||a.createdAt||0);const date=d&&Number.isFinite(d)&&Number.isFinite(new Date(d).getTime())?announcementDateLong.format(new Date(d)):'إعلان رسمي';return `<article class="announcement-item priority-${p}"><h4>${esc(a.title)}</h4><p${String(a.body||'').length>150||String(a.body||'').split('\n').length>4?' class="is-clamped"':''}>${esc(a.body)}</p>${String(a.body||'').length>150||String(a.body||'').split('\n').length>4?'<button type="button" class="text-btn" data-more aria-expanded="false">قراءة المزيد</button>':''}<div class="announcement-meta"><span class="announcement-tag">${esc(a.category||'تعميم')}</span><span>${esc(date)}</span>${a.expiresAt&&Number.isFinite(new Date(Number(a.expiresAt)).getTime())?'<span>· صالح حتى '+esc(announcementDateShort.format(new Date(Number(a.expiresAt))))+'</span>':''}</div></article>`}).join('')+'</div>';
  if(html!==announcementsRenderedMarkup){box.innerHTML=html;announcementsRenderedMarkup=html;}
 }catch(e){if(announcementsRenderedMarkup===null){box.innerHTML='<div class="announcement-empty"><b>تعذر تحميل الإعلانات حالياً</b>تحقق من الاتصال بالإنترنت، ثم أعد فتح البوابة.</div>';}}finally{announcementsLoading=false;}
}

// صيغ العدد العربية: ١ فرد، ٢ فردان، ٣ أفراد، ١١ فردًا
function countLabel(n,[one,two,few,many]){n=Number(n)||0;const r=n%100;return n===1?one+' واحد':n===2?two:r>=3&&r<=10?n+' '+few:n+' '+many}
const membersLabel=n=>countLabel(n,['فرد','فردان','أفراد','فردًا']);
const dateTimeFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
function dateTimeLabel(value){const d=new Date(Number(value));return Number.isFinite(d.getTime())&&Number(value)?dateTimeFormat.format(d):'—'}
function msg(id,text,kind='err'){const e=$(id);e.textContent=text;e.className='message show '+kind}

function hideMsg(id){$(id).className='message'}
function statusInfo(value){
 const s=String(value||'').trim().replace(/\s+/g,' ');
 if(/مغلق|ملغي|ملغى/.test(s))return {label:s,cls:'closed',panel:'done'};
 if(/مرفوض|رفض/.test(s))return {label:'مرفوض',cls:'rejected',panel:'rejected'};
 if(/تم\s*الحل|محلول|مكتمل|منجز/.test(s))return {label:'تم الحل',cls:'done',panel:'done'};
 if(/تم\s*الرد|تمت\s*الإجابة|تمت\s*الاستجابة/.test(s))return {label:'تم الرد',cls:'replied',panel:'replied'};
 if(/قيد\s*المتابعة|قيد\s*المراجعة|جديد|بانتظار/.test(s)||!s)return {label:'قيد المتابعة',cls:'follow',panel:'follow'};
 return {label:s,cls:'unknown',panel:'follow'};
}
function statusMarkup(value){
 const st=statusInfo(value);
 return `<span class="status-badge status-${st.cls}">${esc(st.label)}</span>`;
}

const TAB_TITLES={home:'الرئيسية',data:'بياناتي',aid:'مساعداتي',request:'إرسال طلب',notifications:'الإشعارات'};
const PAGE_TITLE=document.title;
let restoringTab=false;
// كل قسم خطوة في سجل المتصفح: زر الرجوع يعيد إلى القسم السابق بدل الخروج من البوابة.
function rememberTab(name){
 document.title=TAB_TITLES[name]+' | بوابة الأهالي';
 if(restoringTab||history.state?.tab===name)return;
 history[history.state?.tab?'pushState':'replaceState']({tab:name},'');
}
window.addEventListener('popstate',e=>{
 if(!e.state?.tab||$('portalMain').classList.contains('hidden'))return;
 restoringTab=true;try{window.tab(e.state.tab)}finally{restoringTab=false}
 if(e.state.tab==='notifications'){if(e.state.ticket)showTicket(e.state.ticket);refreshFamilyNotifications()}
});
function tab(name){
 closeSentScene();closeAidSheet();leaveTicket();
 document.body.dataset.tab=name;
 rememberTab(name);
 if(name==='aid')aidLoad();
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===name);b.setAttribute('aria-current',b.dataset.tab===name?'page':'false')});
 ['home','data','aid','request','notifications'].forEach(t=>{const panel=$('tab-'+t),active=t===name;panel.classList.toggle('hidden',!active);if(active){panel.classList.remove('tab-enter');void panel.offsetWidth;panel.classList.add('tab-enter')}});
}
document.querySelectorAll('[data-go-tab]').forEach(button=>button.addEventListener('click',async()=>{const target=button.dataset.goTab;tab(target);if(target==='notifications'){await refreshFamilyNotifications()}$('tab-'+target).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}));
// اختصارات الرئيسية: تفتح نموذج الطلب على النوع المختار مباشرة.
document.querySelectorAll('[data-quick-type]').forEach(b=>b.addEventListener('click',()=>{
 tab('request');document.querySelector(`.req-type[data-type="${b.dataset.quickType}"]`).click();
 if(!document.querySelector('.req-step[data-step="1"]').classList.contains('hidden'))$('reqNext').click(); /* النوع اختير من الرئيسية */
}));

// Resident fund status is fetched from the official Worker, never calculated from local family data.
/* التحية ومشهد السماء بحسب ساعة غزة: نهار، غروب/فجر، ليل. */
function greetByTime(){
 const now=new Date(),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Gaza',hour:'2-digit',hourCycle:'h23'}).format(now));
 $('helloTime').textContent=hour>=4&&hour<12?'صباح الخير':'مساء الخير';
 $('helloDate').textContent=new Intl.DateTimeFormat('ar-u-nu-latn',{timeZone:'Asia/Gaza',weekday:'long',day:'numeric',month:'long'}).format(now);
 $('portalHeader').dataset.sky=hour>=7&&hour<16?'day':(hour>=5&&hour<7)||(hour>=16&&hour<18)?'dusk':'night';
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)greetByTime()});
/* الحلقة: نسبة المدفوع من المطلوب. */
function fundRing(paid,required){const p=Number(required)>0?Math.min(100,Math.round(Number(paid||0)/Number(required)*100)):null;$('fundRing').style.setProperty('--p',p||0);$('fundPercent').textContent=p===null?'—':p+'%'}
function residentFundCurrentMonth(){const d=new Date();const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Gaza',year:'numeric',month:'2-digit'}).formatToParts(d);const year=parts.find(x=>x.type==='year')?.value||'2026',month=parts.find(x=>x.type==='month')?.value||'11';return `${year}-${month}`<'2026-11'?'2026-11':`${year}-${month}`}
let residentFundRequest=0,residentFundSession='';
async function loadResidentFund({silent=false}={}){
 const card=$('residentFund'),badge=$('residentFundStatus'),message=$('residentFundMessage');
 if(!supportSessionToken)return;
 const request=++residentFundRequest,token=supportSessionToken;
 const refresh=$('residentFundRefresh');
 refresh.disabled=true;
 const month=residentFundCurrentMonth();$('residentFundMonth').textContent=new Intl.DateTimeFormat('ar',{timeZone:'Asia/Gaza',month:'long',year:'numeric'}).format(new Date(month+'-15T12:00:00Z'));
 if(badge.dataset.month!==month||residentFundSession!==token){
  badge.dataset.month=month;
  residentFundSession=token;delete card.dataset.loaded;
  /* البطاقة مرسومة من أول لحظة بمكانها، وتمتلئ الأرقام فور وصولها. */
  card.classList.remove('fund-paid','fund-unpaid','fund-partial');card.classList.add('fund-loading');card.hidden=false;
  badge.className='resident-fund-pill';badge.textContent='لحظات…';message.textContent='جارٍ تجهيز حالة المساهمة…';
 }
 if(!silent&&!card.hidden)message.textContent='جارٍ تحديث حالة المساهمة…';
 const connection=new AbortController();
 const timeout=setTimeout(()=>connection.abort(),10000);
 try{
  const r=await fetch(API+'/fund/resident/status?month='+encodeURIComponent(month),{headers:{'X-Support-Session':token},cache:'no-store',signal:connection.signal});
  const data=await r.json();
  if(request!==residentFundRequest||token!==supportSessionToken)return null;
  if(!r.ok||!data.ok||data.month!==month)throw Error(data.error||'تعذر تحديث حالة المساهمة');
  const money=n=>n==null?'—':(Number(n)/100).toFixed(2)+' ₪';
  $('residentFundRequired').textContent=money(data.requiredAgorot);$('residentFundPaid').textContent=money(data.paidAgorot);$('residentFundRemaining').textContent=money(data.remainingAgorot);
  fundRing(data.paidAgorot,data.requiredAgorot);
  const state=data.status;card.dataset.loaded='1';
  card.classList.remove('fund-paid','fund-unpaid','fund-partial');
  if(['paid','unpaid','partial'].includes(state))card.classList.add('fund-'+state);
  badge.className='resident-fund-pill '+state;
  if(data.status==='paid'){badge.textContent='تم السداد';message.textContent='شكراً لأسرتكم الكريمة على مساهمتها في دعم صندوق مخيم أبو عريبان.'}
  else if(data.status==='partial'){badge.textContent='سداد جزئي';message.textContent='تم تسجيل مساهمة جزئية لأسرتكم. يظهر المبلغ المتبقي أعلاه.'}
  else if(state==='unknown'){badge.textContent='بحاجة لمراجعة';message.textContent='يرجى مراجعة الإدارة لتأكيد مكان إقامة الأسرة وتحديد المساهمة.'}
  else{badge.textContent='لم يتم السداد';message.textContent='لم تُسجل مساهمة لهذا الشهر حتى الآن. إذا قمتم بالدفع، يرجى انتظار تأكيد الإدارة.'}
  return data;
 }catch(e){if(request!==residentFundRequest||token!==supportSessionToken)return null;
  if(silent&&card.dataset.loaded)return null; /* تحديث صامت تعثّر: تبقى آخر حالة مؤكدة */
  card.classList.remove('fund-paid','fund-unpaid','fund-partial');badge.className='resident-fund-pill';badge.textContent='تعذر التحقق';message.textContent='تعذر جلب حالة المساهمة حالياً. يرجى المحاولة لاحقاً.';$('residentFundRequired').textContent='—';$('residentFundPaid').textContent='—';$('residentFundRemaining').textContent='—';fundRing()}
 finally{
  clearTimeout(timeout);
  if(request===residentFundRequest&&token===supportSessionToken){
   refresh.disabled=false;card.classList.remove('fund-loading');
  }
 }
}
$('residentFundRefresh').addEventListener('click',async()=>{await loadResidentFund();});

let fundLive=null,fundRetry=null,fundUpdate=null,fundBackoff=2000;
function closeFundLive(){
 clearTimeout(fundRetry);
 clearTimeout(fundUpdate);
 const connection=fundLive;
 fundLive=null;
 connection?.abort();
}
async function connectFundLive(){
 if(fundLive||!supportSessionToken||!verifiedFamily||!navigator.onLine||document.hidden)return;
 clearTimeout(fundRetry);
 const token=supportSessionToken,connection=new AbortController();
 fundLive=connection;
 let ready=false,shouldReconnect=true,heartbeat;
 const keepAlive=()=>{
  clearTimeout(heartbeat);
  heartbeat=setTimeout(()=>connection.abort(),65000);
 };
 heartbeat=setTimeout(()=>connection.abort(),12000);
 try{
  const response=await fetch(API+'/fund/resident/stream',{
   headers:{'X-Support-Session':token},cache:'no-store',signal:connection.signal,
  });
  if(response.status===401){
   shouldReconnect=false;
   await loadResidentFund({silent:true});
   return;
  }
  if(!response.ok||!response.body)throw Error('الاتصال المباشر غير متاح');
  keepAlive();
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='';
  while(fundLive===connection&&token===supportSessionToken){
   const {value,done}=await reader.read();
   if(done)break;
   keepAlive();
   buffer+=decoder.decode(value,{stream:true});
   const lines=buffer.split('\n');
   buffer=lines.pop();
   for(const line of lines){
    if(line==='data: ready'){
     ready=true;
     fundBackoff=2000;
    }
    if(line==='data: ready'||line==='data: changed'){
     clearTimeout(fundUpdate);
     fundUpdate=setTimeout(()=>loadResidentFund({silent:true}),100);
    }
   }
  }
 }catch{
  if(!ready&&fundLive===connection&&residentFundSession!==token)loadResidentFund({silent:true});
 }finally{
  clearTimeout(heartbeat);
  if(fundLive===connection){
   fundLive=null;
   if(shouldReconnect&&token===supportSessionToken&&!document.hidden&&navigator.onLine){
    fundRetry=setTimeout(connectFundLive,fundBackoff);
    fundBackoff=Math.min(fundBackoff*2,300000);
   }
  }
  if(!connection.signal.aborted)connection.abort();
 }
}
document.addEventListener('visibilitychange',()=>document.hidden?closeFundLive():connectFundLive());
window.addEventListener('online',connectFundLive);
window.addEventListener('offline',closeFundLive);

// UI-only contribution phase: no client-side status changes or guessed family matches.
let fundLastStatus=null;
function fundDialog(title,description,icon='◷'){$('fundPaymentTitle').textContent=title;$('fundPaymentDescription').textContent=description;$('fundPaymentIcon').textContent=icon;$('fundPaymentModal').classList.add('open')}
$('fundPaymentClose').addEventListener('click',()=>$('fundPaymentModal').classList.remove('open'));
$('fundPaymentModal').addEventListener('click',e=>{if(e.target===$('fundPaymentModal'))$('fundPaymentModal').classList.remove('open')});
$('fundAssistToggle').addEventListener('click',()=>{const opened=$('fundAssist').classList.toggle('hidden')===false;$('fundAssistToggle').setAttribute('aria-expanded',String(opened));if(opened)$('fundFamilySearch').focus()});
let fundSearchTimer, fundSearchSeq=0;
const fundSelected=new Map();
function fundRenderSelected(){
 const container=$('fundFamilyPicked');container.replaceChildren();
 let total=0;
 for(const [ref,f] of fundSelected){
  total+=f.remainingAgorot;
  const item=document.createElement('div');item.className='fund-picked-item';
  const name=document.createElement('span');name.textContent=f.familyName+' — '+(f.remainingAgorot/100).toFixed(2)+' ₪';
  const remove=document.createElement('button');remove.type='button';remove.textContent='إزالة';
  remove.addEventListener('click',()=>{fundSelected.delete(ref);fundRenderSelected()});
  item.append(name,remove);container.appendChild(item);
 }
 $('fundAssistTotal').textContent=(total/100).toFixed(2)+' ₪';
 $('fundAssistNote').textContent=fundSelected.size
  ?'تم اختيار '+fundSelected.size+' أسرة. هذه قائمة تحضيرية فقط؛ لم يتم إرسال طلب دفع أو إثبات تحويل.'
  :'اختَر الأسر من نتائج البحث. لن تُحتسب أي مساهمة دون تأكيد الإدارة.';
}
async function fundSearchFamilies(query,seq){
 const el=$('fundFamilyResults');el.replaceChildren();
 const msg=document.createElement('p');msg.className='sub';msg.textContent='جارٍ البحث…';el.appendChild(msg);
 try{
  if(!supportSessionToken||!verifiedFamily)throw Error('يلزم تسجيل الدخول أولاً');
  const r=await fetch(API+'/fund/resident/search?q='+encodeURIComponent(query)+'&month='+encodeURIComponent(residentFundCurrentMonth()),{
   headers:{'X-Support-Session':supportSessionToken},cache:'no-store'});
  const data=await r.json();
  if(seq!==fundSearchSeq)return;
  if(!r.ok||!data.ok)throw Error(data.error||'تعذر البحث');
  el.replaceChildren();
  if(!data.results?.length){const p=document.createElement('p');p.className='sub';p.textContent='لم يتم العثور على أسماء مطابقة';el.appendChild(p);return}
  for(const family of data.results){
   const b=document.createElement('button');b.type='button';b.className='fund-result';
   b.textContent=family.familyName+' — '+(family.status==='paid'?'تم السداد':'المتبقي '+(family.remainingAgorot/100).toFixed(2)+' ₪');
   b.disabled=family.status==='paid'||family.remainingAgorot<=0||fundSelected.has(family.familyRef);
   b.addEventListener('click',()=>{
    if(fundSelected.has(family.familyRef))return;
    fundSelected.set(family.familyRef,family);b.disabled=true;fundRenderSelected();
   });
   el.appendChild(b);
  }
 }catch(e){if(seq!==fundSearchSeq)return;el.replaceChildren();const p=document.createElement('p');p.className='sub';p.textContent=e.message||'تعذر البحث';el.appendChild(p)}
}
$('fundFamilySearch').addEventListener('input',()=>{
 clearTimeout(fundSearchTimer);const q=$('fundFamilySearch').value.trim(),seq=++fundSearchSeq;
 const el=$('fundFamilyResults');el.replaceChildren();
 if(q.length<3)return;
 fundSearchTimer=setTimeout(()=>fundSearchFamilies(q,seq),350);
});
// Distribution history is never persisted in localStorage or service-worker caches.
let aidRecords=[];
let aidLoaded=false;
function aidSafeText(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function aidDateLabel(raw){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw||''));return m?`${m[3]}/${m[2]}/${m[1]}`:(String(raw||'')||'تاريخ غير محدد')}
const aidMonthFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{month:'long',year:'numeric',timeZone:'UTC'});
function aidMonthLabel(raw){const m=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(raw||''));return m?aidMonthFormat.format(new Date(raw+'-15T00:00:00Z')):(String(raw||'')||'تاريخ غير محدد')}
/* رموز المساعدات. «~» تعني شكلًا مظللًا. */
const AID_ART={
 parcel:'~M3.5 11.500h17v9h-17z|M3.5 11.5 2 8.500M20.5 11.500l1.5-3M6.5 11.500V7a1.8 1.8 0 0 1 3.6 0v4.500M8.3 5.200V3M12.5 11.500a3.2 3.2 0 0 1 6.4 0M15.7 8.300c0-1.5.6-2.5 1.8-3',
 eggs:'~M3 13h18l-1.5 6.5h-15z|M4.3 13c0-3.2 1-5.8 2.6-5.8s2.6 2.6 2.6 5.8M9.4 13c0-3.8 1-7 2.6-7s2.6 3.2 2.6 7M14.5 13c0-3.2 1-5.8 2.6-5.8s2.6 2.6 2.6 5.8',
 veg:'~M14.5 9.5c2 2 .8 4-1.7 6.2C10 18 5.5 20.5 3.5 20.5c0-2 2.5-6.5 4.8-9.3 2.2-2.5 4.2-3.7 6.2-1.7z|M14.5 9.5c-.5-2.5.5-5 2-6 .8 1.2.9 2.5.5 3.5 1-.4 2.3-.3 3.5.5-1 1.5-3.5 2.5-6 2zM8.8 11.5l1.7 1.7M6.5 15l1.7 1.7',
 chicken:'~M9.5 14.5C7.5 12.5 7.8 9 10 6.5s6-4 8.5-1.5 1 6.3-1.5 8.5-5.5 3-7.5 1z|M9.5 14.5l-3 3a1.8 1.8 0 1 0-2.2 2.2 1.8 1.8 0 1 0 3.2-.7l3.2-3.2',
 fish:'~M3 12c2.5-4 6-5.5 9-5.5 2.5 0 4.5 2 6 4L21 8v8l-3-2.5c-1.5 2-3.5 4-6 4-3 0-6.5-1.5-9-5.5z|M7.5 11h.01M11.5 9c1 2 1 4 0 6',
 meat:'~M12 4.5c5 0 8.5 3 8.5 7 0 5-4 8-8 8-3 0-3.5-2-5.5-3s-3.5-2-3.5-5c0-4 3.5-7 8.5-7z|M16.3 10.5a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0z',
 fruit:'~M12 8c-1.5-1.6-7-1.8-7 4.2C5 17 8 21 10 21c1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-4 5-8.8 0-6-5.5-5.8-7-4.2z|M12 8c0-2.5 1.2-4.2 3.5-5',
 bread:'~M5 10.5c-1.5-1-2-2-2-3 0-2 2-3 4-3h10c2 0 4 1 4 3 0 1-.5 2-2 3V19H5z|M9.5 9v3M14.5 9v3',
 water:'~M12 3c3.5 4 6 7.2 6 10.8a6 6 0 0 1-12 0C6 10.2 8.5 7 12 3z|M9 14.5a3 3 0 0 0 2.5 2.7',
 milk:'~M7 10l2-4h6l2 4v11H7z|M9 6V3h6v3M7 10h10M10 15h4',
 oil:'~M8 11c0-2 2-2.5 2-5h4c0 2.5 2 3 2 5v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z|M10 3h4v3h-4zM8 13.5h8v4H8z',
 sack:'~M8 7c-3 3-4 6-4 9 0 3.5 2 5 4 5h8c2 0 4-1.5 4-5 0-3-1-6-4-9z|M8 7 6.5 3.5h11L16 7zM9.5 14.5h5',
 can:'~M5.5 5.5C5.5 4.1 8.4 3 12 3s6.5 1.1 6.5 2.5S15.6 8 12 8 5.5 6.9 5.5 5.5z|M5.5 5.5v13c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-13M5.5 11c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5M5.5 16c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5',
 meal:'~M3 12h18c0 3.5-2.5 6.5-6 7.5V21H9v-1.5c-3.5-1-6-4-6-7.5z|M9 8.5c-1-1.5 1-2.5 0-4M14 8.5c-1-1.5 1-2.5 0-4',
 tent:'~M12 5 2.5 20h19z|M12 5l-1.5-2.5M12 5l1.5-2.5M12 11l-4 9M12 11l4 9',
 tarp:'~M6.5 5h11L21.5 12.500h-19z|M5 12.500V20M19 12.500V20M12 5v7.500M2.5 12.5 1.5 16M21.5 12.500l1 3.500M3 20h4M17 20h4',
 blanket:'~M4.5 3.500h15v14h-15z|M4.5 7h15M4.5 14h15M12 8.700l2 1.8-2 1.8-2-1.800zM6 17.500v3M9 17.500v3M12 17.500v3M15 17.500v3M18 17.500v3',
 mattress:'~M3 13.5 8 8.5h13v5.5l-4 4.5H3z|M3 13.5h14l4-5M17 13.5v5M6.5 16h.01M10 16h.01M13.5 16h.01',
 jacket:'~M9 3.5 4.5 6l-2 9 3 1L7 11v10h10V11l1.5 5 3-1-2-9L15 3.5l-3 3z|M12 6.5V21M9 15.5h.8M14.2 15.5h.8',
 shirt:'~M8.5 3 3 6l1.8 4.2L7 9.5V21h10V9.5l2.2.7L21 6l-5.5-3a3.5 3.5 0 0 1-7 0z',
 prayer:'~M12 2.5c-3.3 0-5 2.5-5 5.5 0 5-3.5 8-4 13h18c-.5-5-4-8-4-13 0-3-1.7-5.5-5-5.5z|M14.6 8c0 1.8-1.2 3.2-2.6 3.2S9.4 9.8 9.4 8s1.2-3 2.6-3 2.6 1.2 2.6 3zM8.5 15c1.5 1.3 5.5 1.3 7 0',
 shoes:'~M3 8c1.5 1 3.5 1 5 0l5 4.5c2 1.5 8 1 8 4.5v1.5H3z|M3 15.5h18M10.5 10.5 9 12M12.6 12.3l-1.5 1.5',
 cash:'~M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z|M14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0zM6.5 9.5v5M17.5 9.5v5',
 voucher:'~M3 7h18v3.2a1.8 1.8 0 0 0 0 3.6V17H3v-3.2a1.8 1.8 0 0 0 0-3.6z|M14.5 7v1.5M14.5 11v2M14.5 15.5V17M6.5 12h4.5',
 bag:'~M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z|M9.5 4.6V3.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.1M9 21v-5h6v5M10 10h4',
 book:'~M12 6c-2-1.5-5-2-8.5-2v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4C17 4 14 4.5 12 6z|M12 6v14',
 pills:'~M5 13.3 13.3 5a4 4 0 0 1 5.7 5.7L10.7 19A4 4 0 0 1 5 13.3z|M9.2 9.2l5.6 5.6',
 soap:'~M7 11h10v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z|M10 11V8h4v3M12 8V4.5H7.5V6M12 4.5h2.5M12 14c1.3 1.5 1.3 3 0 3.2-1.3-.2-1.3-1.7 0-3.2z',
 baby:'~M3 6.5h18v4c-3.5 0-6 2.5-6 6.5v1.5H9V17c0-4-2.5-6.5-6-6.5z|M3 8.5h3M18 8.5h3',
 pot:'~M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z|M2.5 13H5M19 13h2.5M4 10h16M10.5 6.5h3V10h-3z',
 lamp:'~M9 17c0-2.5-3-3.5-3-7.5a6 6 0 0 1 12 0c0 4-3 5-3 7.5z|M9.5 20h5M12 17v-4.5',
 fire:'~M12 3c1 4 6 5.5 6 11a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5 .5 1.5 1 2 2 2.5C10.5 8 10.5 5.5 12 3z',
 gift:'~M4 11h16v9.5H4z|M3 7.5h18V11H3zM12 7.5v13M12 7.5C10 3 5.5 4 7.5 7.5M12 7.5c2-4.5 6.5-3.5 4.5 0'
};
const AID_KINDS=[['food','غذاء','fruit'],['shelter','مأوى','tent'],['clothes','ملابس وأغطية','shirt'],['cash','نقد وقسائم','cash'],['school','مدرسة','bag'],['care','صحة ونظافة','soap'],['other','أخرى','gift']];
/* [الرمز، الصنف، الكلمات]. تُقارن بعد توحيد الحروف (أ/إ/آ=ا، ة=ه، ى=ي)، وأول سطر مطابق يفوز،
   لذلك الأخص قبل الأعم. لإضافة نوع جديد يكفي سطر هنا. */
const AID_RULES=[
 ['voucher','cash',/قسيم|قسايم|قسائم|كوبون/],['cash','cash',/نقد|مالي|كاش|مبلغ/],
 ['baby','care',/حفاض|حفاظ|بامبرز|فوط اطفال/],['soap','care',/صحي|نظاف|صابون|شامبو|معقم|منظف|كلور|مناديل|فرشاه/],['pills','care',/دواء|ادويه|علاج|طبي|اسعاف|فيتامين/],
 ['tarp','shelter',/شادر|شوادر|نايلون|مشمع/],['tent','shelter',/ماوي|خيم|ايواء|كرفان/],
 ['pot','other',/طنجر|طناجر|اواني|مطبخ|صحون/],['lamp','other',/لمب|اضاءه|كشاف|بطاري|شاحن|طاقه/],['fire','other',/غاز|حطب|مدفا|مدافئ|فحم|موقد/],
 ['bag','school',/مدرسي|دراسي|حقيب|شنط/],['book','school',/قرطاس|دفتر|دفاتر|كتب|اقلام/],
 ['mattress','clothes',/فرشه|فرشات|فراش|مرتبه|مراتب|حصير/],['blanket','clothes',/غطا|اغطيه|بطاني|حرامات|لحاف|مخد|وساد/],['prayer','clothes',/منديل|صلاه|حجاب/],
 ['shoes','clothes',/حذاء|احذيه|بوط|جزم|شبشب|صندل|جوارب/],['jacket','clothes',/طقم|ترنق|ترنج|ترينج|جاكيت|معطف|شتوي|بيجام/],['shirt','clothes',/ملابس|كسوه|قميص|بنطال|بلوز|كنزه/],
 ['parcel','food',/طرد.*غذا|سله|تموين|متنوع/],['meal','food',/وجب|طعام|تكيه|طبيخ|افطار|سحور/],['eggs','food',/بيض/],['veg','food',/خضار|خضرو|بندور|بطاطا|خيار|بصل/],
 ['fish','food',/سمك|اسماك/],['chicken','food',/دجاج|جناح|فروج/],['meat','food',/لحم|لحوم|اضاحي|اضحيه/],['fruit','food',/فواكه|فاكهه|تفاح|برتقال|موز|تمور|تمر( |$)/],
 ['bread','food',/خبز|مخبوز|كعك|معجنات/],['water','food',/مياه|(^| )(ال)?ماء( |$)|مويه/],['milk','food',/حليب|لبن|جبن/],['oil','food',/زيت/],['can','food',/معلب|فول|حمص|تونا|تونه/],
 ['sack','food',/ارز|(^| )رز( |$)|طحين|دقيق|سكر|عدس|شعيريه|معكرون/],['parcel','food',/غذا/]
];
const aidNorm=v=>String(v||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي');
const AID_NAMES={parcel:'طرد غذائي',eggs:'بيض',veg:'خضار',fruit:'فواكه',chicken:'دجاج',meat:'لحوم',fish:'سمك',bread:'خبز',water:'مياه',milk:'حليب وأجبان',oil:'زيت',sack:'طحين وأرز',can:'معلبات',meal:'وجبة',tarp:'شادر',tent:'خيمة',blanket:'غطاء',mattress:'فرشات',jacket:'طقم شتوي',shirt:'ملابس',prayer:'منديل صلاة',shoes:'أحذية',cash:'نقدي',voucher:'قسيمة',bag:'حقيبة',book:'قرطاسية',pills:'أدوية',soap:'نظافة',baby:'حفاضات',pot:'أدوات مطبخ',lamp:'إضاءة',fire:'غاز وتدفئة',gift:'هدية'};
/* رمز اختارته الأسرة بنفسها لاسم مساعدة. يُحفظ على هذا الجهاز ويسبق التعرّف التلقائي. */
const AID_ICONS_KEY='abuOreibanAidIcons';
let aidChosen={};try{aidChosen=JSON.parse(localStorage.getItem(AID_ICONS_KEY)||'{}')||{}}catch(e){aidChosen={}}
const aidArtKind=art=>(AID_RULES.find(r=>r[0]===art)||['','other'])[1];
const aidKey=x=>aidNorm(x.type).trim();
function chooseAidIcon(x,art){if(art)aidChosen[aidKey(x)]=art;else delete aidChosen[aidKey(x)];try{localStorage.setItem(AID_ICONS_KEY,JSON.stringify(aidChosen))}catch(e){}aidHero();aidRender()}
/* اختيار الأسرة، ثم الاسم، ثم الوحدة، ثم المحتويات. */
function aidKindOf(x){const own=aidChosen[aidKey(x)];if(own&&Object.hasOwn(AID_ART,own))return [aidArtKind(own),'',own];return aidGuess(x)}
function aidGuess(x){for(const v of [x.type,x.unit,x.details]){const t=aidNorm(v),r=t&&AID_RULES.find(k=>k[2].test(t));if(r)return [r[1],'',r[0]]}return ['other','','gift']}
const aidArt=n=>`<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-art="${n}">${AID_ART[n].split('|').map(d=>d[0]==='~'?`<path class="pi-tint" d="${d.slice(1)}"/>`:`<path d="${d}"/>`).join('')}</svg>`;
const aidIcon=n=>`<svg class="pi" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
let aidKind='',aidMonth='';
const aidTimes=n=>n===1?'عملية استلام واحدة':n===2?'عمليتا استلام':n<=10?n+' عمليات استلام':n+' عملية استلام';
const aidDayFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const aidShortMonth=new Intl.DateTimeFormat('ar-u-nu-latn',{month:'long',timeZone:'UTC'});
const aidAgo=new Intl.RelativeTimeFormat('ar-u-nu-latn',{numeric:'auto'});
const aidTime=raw=>/^\d{4}-\d{2}-\d{2}$/.test(raw||'')?Date.parse(raw+'T00:00:00Z'):NaN;
function aidWhen(raw){const t=aidTime(raw);if(Number.isNaN(t))return aidDateLabel(raw);
 const n=new Date(),days=Math.round((t-Date.UTC(n.getFullYear(),n.getMonth(),n.getDate()))/864e5);
 return aidDayFormat.format(t)+(days>0?'':' · '+(days>-45?aidAgo.format(days,'day'):aidAgo.format(Math.trunc(days/30.4),'month')))}
/* المبلغ النقدي مسجّل في خانة الكمية والوحدة «ظرف»، فيُعرض مبلغًا بالشيكل. */
function aidQty(x){if(x.quantity===null||x.quantity===undefined||x.quantity==='')return '';if(/نقد/.test(x.type||'')&&/ظرف/.test(x.unit||'')&&Number(x.quantity)>=10)return x.quantity+' ₪';return `${x.quantity} ${x.unit||''}`.trim()}
function aidFor(x){const n=String(x.beneficiaryName||'').trim();return n&&String(x.beneficiaryType||'').trim()!=='عائلة'&&n!==String(verifiedFamily?.name||'').trim()?n:''}
/* «كيلو أرز + زجاجة زيت فقط لا غير» تصير بنودًا منفصلة. */
const aidContents=x=>String(x.details||'').replace(/فقط لا غير/g,'').split(/\s*[+\n]\s*/).map(v=>v.trim()).filter(Boolean);
function aidHero(){
 const box=$('aidHero'),dated=aidRecords.filter(x=>!Number.isNaN(aidTime(x.date)));box.hidden=!aidRecords.length;if(!aidRecords.length)return;
 const x=dated.reduce((a,b)=>b.date>a.date?b:a,dated[0]||aidRecords[0]),k=aidKindOf(x),counts={};dated.forEach(r=>{const m=r.date.slice(0,7);counts[m]=(counts[m]||0)+1});
 const keys=Object.keys(counts).sort(),n=new Date(),months=[];let y=n.getFullYear(),m=n.getMonth()+1;
 const last=keys.at(-1);if(last&&last>`${y}-${String(m).padStart(2,'0')}`){y=+last.slice(0,4);m=+last.slice(5)}
 for(let i=0;i<6;i++){const key=`${y}-${String(m).padStart(2,'0')}`;if(keys.length&&key<keys[0]&&months.length>=4)break;months.unshift(key);if(!--m){m=12;y--}}
 const max=Math.max(1,...months.map(v=>counts[v]||0)),old=keys.length&&keys[0]<months[0];
 box.innerHTML=`<button type="button" class="aid-last" data-aid="${aidRecords.indexOf(x)}" data-kind="${k[0]}"><span class="row-ico">${aidArt(k[2])}</span><span class="aid-last-text"><small>آخر استلام</small><b>${aidSafeText(x.type||'مساعدة')}</b><small>${aidSafeText(aidWhen(x.date))}</small></span>${aidIcon('back')}</button>`+
 (dated.length?`<div class="aid-chart"><p><b>${aidRecords.length}</b> ${aidTimes(aidRecords.length).replace(/^\d+ /,'')}<small>${old?'الرسم لآخر 6 أشهر':'اضغط على شهر لعرضه'}</small></p><div class="aid-bars" role="group" aria-label="عمليات الاستلام حسب الشهر">${months.map((v,i)=>`<button type="button" data-month="${v}" aria-pressed="false" aria-label="${aidSafeText(aidMonthLabel(v))}: ${counts[v]?aidTimes(counts[v]):'لا يوجد استلام'}"${counts[v]?'':' disabled'}><b>${counts[v]||0}</b><i style="--h:${((counts[v]||0)/max).toFixed(3)};--i:${i}"></i><span>${aidSafeText(aidShortMonth.format(new Date(v+'-15T00:00:00Z')))}</span></button>`).join('')}</div></div>`:'');
}
function aidRender(){
 const query=$('aidSearch').value.trim().toLocaleLowerCase('ar'),total=aidRecords.length,per={};
 aidRecords.forEach(x=>{const k=aidKindOf(x)[0];per[k]=(per[k]||0)+1});if(aidKind&&!per[aidKind])aidKind='';if(aidMonth&&!aidRecords.some(x=>String(x.date||'').startsWith(aidMonth)))aidMonth='';
 const kinds=AID_KINDS.filter(k=>per[k[0]]).sort((a,b)=>per[b[0]]-per[a[0]]);
 $('aidKinds').hidden=kinds.length<2;
 const key=JSON.stringify(per);if($('aidKinds').dataset.key!==key){$('aidKinds').dataset.key=key;$('aidKinds').innerHTML=`<button type="button" data-v="">الكل<small>${total}</small></button>`+kinds.map(k=>`<button type="button" data-v="${k[0]}" data-kind="${k[0]}">${aidArt(k[2])}${k[1]}<small>${per[k[0]]}</small></button>`).join('')}
 $('aidKinds').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===aidKind)));
 $('aidHero').querySelectorAll('[data-month]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.month===aidMonth)));$('aidHero').classList.toggle('is-filtered',Boolean(aidMonth));
 const rows=aidRecords.filter(x=>(!aidKind||aidKindOf(x)[0]===aidKind)&&(!aidMonth||String(x.date||'').startsWith(aidMonth))&&(!query||[x.type,x.reference,x.quantity,x.unit,x.details,x.beneficiaryName].some(v=>String(v??'').toLocaleLowerCase('ar').includes(query))));
 const filtered=Boolean(aidKind||aidMonth||query),list=$('aidList');$('aidReset').hidden=!filtered;
 $('aidResultCount').textContent=filtered?`عرض ${rows.length} من ${total}`+(aidMonth?' · '+aidMonthLabel(aidMonth):''):'';
 if(!rows.length){list.className='aid-state';list.innerHTML=total?'<b>لا توجد نتيجة مطابقة</b>جرّب كلمة أخرى أو اضغط «عرض الكل».':`<span class="aid-empty">${aidIcon('gift')}</span><b>لا توجد مساعدات مسجّلة بعد</b>عند تسجيل أي استلام لأسرتك سيظهر هنا بتفاصيله.`;return}
 const inMonth={};rows.forEach(x=>{const m=String(x.date||'').slice(0,7);inMonth[m]=(inMonth[m]||0)+1});
 let last=null;list.className='';list.innerHTML=rows.map((x,i)=>{
  const m=String(x.date||'').slice(0,7),k=aidKindOf(x),qty=aidQty(x),who=aidFor(x);let head='';
  if(m!==last){last=m;head=`<h3 class="aid-month"><span>${aidSafeText(aidMonthLabel(m))}</span><small>${inMonth[m]}</small></h3>`}
  return head+`<button type="button" class="aid-entry" data-aid="${aidRecords.indexOf(x)}" data-kind="${k[0]}" style="--i:${Math.min(i,8)}"><span class="row-ico">${aidArt(k[2])}</span><span class="aid-entry-info"><b>${aidSafeText(x.type||'مساعدة')}</b><small>${aidSafeText(aidWhen(x.date))}</small>${who?`<small class="aid-who">${aidIcon('people')}${aidSafeText(who)}</small>`:''}</span>${qty?`<span class="aid-qty">${aidSafeText(qty)}</span>`:''}</button>`;
 }).join('');
}
/* يفتح نموذج الطلب معبّأً، ولا يمسح مسودة موجودة. */
function startRequest(type,subject,line){
 const s=$('subject'),t=$('message'),fresh=!s.value.trim()&&!t.value.trim();
 tab('request');if(fresh)(document.querySelector(`.req-type[data-type="${CSS.escape(type)}"]`)||document.querySelector('.req-type[data-type="طلب آخر"]')).click();
 if(!s.value.trim())s.value=subject.slice(0,160);if(!t.value.includes(line.trim()))t.value=t.value.trim()?t.value.trimEnd()+'\n'+line:line;
 [s,t].forEach(e=>e.dispatchEvent(new Event('input',{bubbles:true})));if(!document.querySelector('.req-step[data-step="1"]').classList.contains('hidden'))$('reqNext').click();t.focus();
}
/* بطاقة الاستلام: كل ما هو مسجّل عن هذه المساعدة. */
function openAidReceipt(x){
 const k=aidKindOf(x),items=aidContents(x),qty=aidQty(x),who=aidFor(x),ref=String(x.reference||'').trim(),sheet=$('aidSheet');
 sheet.innerHTML=`<div class="aid-receipt" data-kind="${k[0]}"><header><button type="button" class="icon-btn" id="aidSheetClose" aria-label="إغلاق">${aidIcon('close')}</button><button type="button" class="aid-icon-edit" id="aidIconEdit" aria-expanded="false" aria-controls="aidIcons"><span class="row-ico">${aidArt(k[2])}</span><small>${aidIcon('edit')}${k[2]==='gift'?'اختر رمزًا مناسبًا':'تغيير الرمز'}</small></button><h2 id="aidSheetTitle">${aidSafeText(x.type||'مساعدة')}</h2><p>${aidSafeText(aidWhen(x.date))}</p><span class="aid-stamp">${aidIcon('check')}تم الاستلام</span></header>
 <div class="aid-icons" id="aidIcons" hidden><p>يُحفظ اختيارك على هذا الهاتف، لكل المساعدات بهذا الاسم.</p><div>${Object.keys(AID_ART).map(n=>`<button type="button" data-art-pick="${n}" data-kind="${aidArtKind(n)}" aria-pressed="${n===k[2]}"><span class="row-ico">${aidArt(n)}</span>${AID_NAMES[n]}</button>`).join('')}</div>${aidChosen[aidKey(x)]?'<button type="button" class="text-btn" data-art-pick="">الرجوع إلى الرمز التلقائي</button>':''}</div>
 <div class="aid-receipt-body">${items.length?`<h3>المحتويات</h3><ul>${items.map((v,i)=>`<li style="--i:${i}">${aidIcon('check')}<span>${aidSafeText(v)}</span></li>`).join('')}</ul>`:''}<dl>${qty?`<div><dt>${/₪$/.test(qty)?'المبلغ':'الكمية'}</dt><dd>${aidSafeText(qty)}</dd></div>`:''}<div><dt>التاريخ</dt><dd dir="ltr">${aidSafeText(aidDateLabel(x.date))}</dd></div>${who?`<div><dt>المستفيد</dt><dd>${aidSafeText(who)}</dd></div>`:''}${ref?`<div><dt>الرقم المرجعي</dt><dd><span dir="ltr">${aidSafeText(ref)}</span><button type="button" class="text-btn" id="aidCopy">نسخ</button></dd></div>`:''}</dl><button type="button" class="btn secondary" id="aidAsk">${aidIcon('question')}لدي ملاحظة على هذا الاستلام</button></div></div>`;
 $('aidSheetClose').onclick=()=>sheet.close();
 $('aidIconEdit').onclick=()=>{const p=$('aidIcons');p.hidden=!p.hidden;$('aidIconEdit').setAttribute('aria-expanded',String(!p.hidden))};
 $('aidIcons').onclick=e=>{const b=e.target.closest('[data-art-pick]');if(!b)return;chooseAidIcon(x,b.dataset.artPick);openAidReceipt(x);$('aidIconEdit').focus();toast('تم حفظ الرمز')};
 if(ref)$('aidCopy').onclick=async()=>{try{await navigator.clipboard.writeText(ref);$('aidCopy').textContent='تم النسخ'}catch(e){$('aidCopy').textContent='تعذر النسخ'}};
 $('aidAsk').onclick=()=>{sheet.close();startRequest('استفسار',`ملاحظة على استلام ${x.type||'مساعدة'}`,`بخصوص استلام «${x.type||'مساعدة'}» بتاريخ ${aidDateLabel(x.date)}${ref?`، الرقم المرجعي ${ref}`:''}:\n`)};
 if(!sheet.open)sheet.showModal();sheet.scrollTop=0;
}
function closeAidSheet(){if($('aidSheet').open)$('aidSheet').close()}
async function aidLoad(force=false){
 if(!supportSessionToken||!verifiedFamily)return;
 if(aidLoaded&&!force){aidHero();aidRender();return}
 $('aidList').className='aid-state is-loading';$('aidList').innerHTML=window.skeletonMarkup?skeletonMarkup('جارٍ تحميل سجل المساعدات الرسمي…',3,'row'):'جارٍ تحميل سجل المساعدات الرسمي…';$('aidRefresh').disabled=true;
 try{
  const result=await api('/support/distributions',{});
  aidRecords=Array.isArray(result.items)?result.items:[];aidLoaded=true;
  $('aidUpdated').textContent='آخر تحديث: '+(result.updatedAt&&!Number.isNaN(new Date(result.updatedAt).getTime())?dateTimeLabel(new Date(result.updatedAt).getTime()):'غير متاح');aidHero();aidRender();
 }catch(e){$('aidList').className='aid-state error';$('aidList').innerHTML='<b>تعذر تحميل سجل المساعدات</b>'+aidSafeText(e.message)+'<button type="button" class="btn secondary" data-aid-retry>إعادة المحاولة</button>'}
 finally{$('aidRefresh').disabled=false}
}
$('aidRefresh').addEventListener('click',()=>aidLoad(true));$('aidSearch').addEventListener('input',()=>aidRender());
$('aidKinds').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;aidKind=aidKind===b.dataset.v?'':b.dataset.v;aidRender()});
$('aidReset').addEventListener('click',()=>{aidKind=aidMonth='';$('aidSearch').value='';aidRender()});
$('tab-aid').addEventListener('click',e=>{const b=e.target.closest('[data-aid],[data-month],[data-aid-retry]');if(!b)return;
 if(b.dataset.month){aidMonth=aidMonth===b.dataset.month?'':b.dataset.month;aidRender()}else if(b.dataset.aid)openAidReceipt(aidRecords[b.dataset.aid]);else aidLoad(true)});
$('aidSheet').addEventListener('click',e=>{if(e.target===$('aidSheet'))closeAidSheet()});

function unlockPortal(){aidRecords=[];aidLoaded=false;aidKind=aidMonth='';$('aidSearch').value='';$('aidHero').innerHTML=''; $('portalGate').classList.add('hidden'); $('portalHeader').classList.remove('hidden'); $('portalMain').classList.remove('hidden'); tab('home'); if(navigator.onLine&&!document.hidden)connectFundLive();else loadResidentFund(); window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}); }
let toastTimer;
function toast(text,kind=''){const el=$('portalToast');if(!el)return;el.textContent=text;el.className='show '+kind;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',2600)}
function updateConnection(){const el=$('connectionChip');if(!el)return;const online=navigator.onLine;el.textContent=online?'متصل':'بدون إنترنت';el.classList.toggle('offline',!online);const d=$('dashboardConnection');if(d)d.textContent=online?'متصل':'غير متصل'}
window.addEventListener('online',()=>{updateConnection();toast('عاد الاتصال بالإنترنت','ok');addPortalNotice('عاد الاتصال بالإنترنت','يمكنك الآن استخدام الخدمات التي تتطلب الاتصال بالخادم.')});window.addEventListener('offline',()=>{updateConnection();toast('انقطع الاتصال؛ بعض الخدمات تحتاج إلى الإنترنت','err');addPortalNotice('انقطع الاتصال بالإنترنت','يمكنك الاطلاع على الواجهة، لكن إرسال الطلبات والتحقق يحتاجان إلى اتصال.')});
updateConnection();
const portalNotices=[];
let familyNotificationSnapshot=new Map();
let notificationsInitialized=false;
const readNotifications=new Set();
function notificationStorageKey(){const family=String(verifiedFamily?.familyId||$('familyId')?.value||'family').trim();return 'abuOreibanReadNotifications:'+family}
let firstVisit=false;
function loadReadNotifications(){try{const saved=localStorage.getItem(notificationStorageKey());firstVisit=saved===null;const a=JSON.parse(saved||'[]');readNotifications.clear();if(Array.isArray(a))a.forEach(x=>readNotifications.add(String(x)))}catch(e){readNotifications.clear()}}
function requestNoticeKey(x){return 'request:'+String(x.ticketNo||'')+':'+String(x.updatedAt||x.createdAt||'')+':'+String(x.status||'')+':'+String(x.staffReply||'')}
function isRequestNotice(x){return !!String(x.staffReply||'').trim()||Number(x.updatedAt)>Number(x.createdAt)||!['جديد','قيد المتابعة'].includes(String(x.status||''))}
function persistReadNotifications(){try{localStorage.setItem(notificationStorageKey(),JSON.stringify([...readNotifications].slice(-500)))}catch(e){}}
function markVisibleNotificationsRead(){familyRequests.filter(isRequestNotice).forEach(x=>readNotifications.add(requestNoticeKey(x)));persistReadNotifications();renderNotifications()}
$('markAllNoticesRead').addEventListener('click',()=>{markVisibleNotificationsRead();toast('تم تحديد التحديثات كمقروءة','ok')});
// لا يعاد رسم القائمة إذا لم يتغير شيء، وإذا تغيّر أثناء كتابة رد يبقى المؤشر ولوحة المفاتيح كما هما.
let lastListMarkup='';
function setListMarkup(list,html){
 if(html===lastListMarkup&&list.childElementCount)return;
 const active=document.activeElement,typing=active&&active.tagName==='TEXTAREA'&&list.contains(active)?{id:active.id,start:active.selectionStart,end:active.selectionEnd,scroll:active.scrollTop}:null;
 lastListMarkup=html;list.innerHTML=html;
 const box=typing&&document.getElementById(typing.id);
 if(box){box.focus({preventScroll:true});box.setSelectionRange(typing.start,typing.end);box.scrollTop=typing.scroll}
}
/* ---------- الإشعارات: قائمة بحسب الأيام، ثم صفحة لكل طلب ---------- */
const NOTE_KINDS=[[/استفسار/,'ask','question'],[/شكوى/,'complain','alert'],[/اقتراح/,'idea','bulb'],[/بيانات/,'update','edit'],[/مساعدة/,'help','heart']];
const noteKind=type=>NOTE_KINDS.find(k=>k[0].test(String(type||'')))||[0,'other','dots'];
const noteIcon=n=>`<svg class="pi" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
const noteClockFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{hour:'numeric',minute:'2-digit'}),noteDayFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{day:'numeric',month:'long'}),noteMonthFormat=new Intl.DateTimeFormat('ar-u-nu-latn',{month:'long',year:'numeric'});
const noteClock=t=>noteClockFormat.format(new Date(Number(t)));
const noteDaysAgo=t=>{const day=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate(),12);return Math.round((day(new Date())-day(new Date(Number(t))))/864e5)};
const noteDay=t=>{if(!Number(t))return '';const n=noteDaysAgo(t);return n<=0?'اليوم':n===1?'أمس':noteDayFormat.format(new Date(Number(t)))};
const noteGroup=t=>{if(!Number(t))return 'بدون تاريخ';const n=noteDaysAgo(t);return n<=0?'اليوم':n===1?'أمس':n<7?'آخر سبعة أيام':noteMonthFormat.format(new Date(Number(t)))};
const isUnread=x=>isRequestNotice(x)&&!readNotifications.has(requestNoticeKey(x));
/* آخر كلام في الطلب: رد الإدارة أو رد الأسرة. */
function lastWord(x){
 const all=(Array.isArray(x.messages)?x.messages:[]).slice();
 if(String(x.staffReply||'').trim()&&!all.some(m=>m.author==='staff'))all.push({author:'staff',body:x.staffReply,createdAt:x.repliedAt||x.updatedAt});
 return all.sort((p,q)=>Number(q.createdAt)-Number(p.createdAt))[0];
}
function requestRow(x,time){
 const ticket=String(x.ticketNo||''),k=noteKind(x.requestType),last=lastWord(x),done=isCompletedRequest(x.status);
 const find=[x.subject,ticket,x.requestType,statusInfo(x.status).label,x.message,x.staffReply,...(x.messages||[]).map(m=>m.body)].join(' ').toLocaleLowerCase('ar');
 return `<article class="request-card" data-kind="${k[1]}" data-notice-unread="${isUnread(x)}" data-request-state="${done?'completed':'pending'}" data-find="${esc(find)}"><span class="row-ico">${noteIcon(k[2])}</span><div class="note-body"><div class="note-line"><button type="button" class="note-open" data-open-ticket="${esc(ticket)}" aria-expanded="false">${esc(x.subject||x.requestType||'طلب')}</button><time>${esc(noteDaysAgo(time)<=1?noteClock(time):noteDay(time))}</time></div><p class="note-last">${last?`<b>${last.author==='staff'?'الإدارة:':'أنت:'}</b> ${esc(last.body)}`:esc(done?x.message||'':'بانتظار رد الإدارة')}</p><div class="note-foot">${statusMarkup(x.status)}<span>رقم <span dir="ltr">${esc(ticket)}</span></span></div>${window.requestStepper?requestStepper(x.status):''}</div></article>`;
}
function requestPage(x){
 const ticket=String(x.ticketNo||''),k=noteKind(x.requestType);
 return `<article class="request-card is-open" data-kind="${k[1]}" data-notice-unread="false"><header class="note-head"><button type="button" class="icon-btn" data-open-ticket="${esc(ticket)}" aria-expanded="true" aria-label="رجوع إلى القائمة">${noteIcon('back')}</button><span class="row-ico">${noteIcon(k[2])}</span><div><h2>${esc(x.subject||x.requestType||'طلب')}</h2><small>${esc(x.requestType||'')}${x.confidential?' · سرّي':''}</small></div>${statusMarkup(x.status)}</header>
 <div class="note-info">${window.requestStepper?requestStepper(x.status):''}<dl><div><dt>رقم الطلب</dt><dd><button type="button" data-copy-ticket="${esc(ticket)}" aria-label="نسخ رقم الطلب ${esc(ticket)}"><span dir="ltr">${esc(ticket)}</span>${noteIcon('clipboard')}</button></dd></div><div><dt>أُرسل</dt><dd>${esc(dateTimeLabel(x.createdAt))}</dd></div><div><dt>آخر تحديث</dt><dd>${esc(dateTimeLabel(x.updatedAt||x.createdAt))}</dd></div></dl></div>
 <div class="request-detail">${window.requestDetailExtras?requestDetailExtras(x):`<p>${esc(x.message||'')}</p><p>${esc(x.staffReply||'')}</p>`}</div></article>`;
}
let openTicket='',listScroll=0;
const jump=y=>window.scrollTo({top:y,behavior:'instant'});
function showTicket(ticket){
 openTicket=String(ticket);renderNotifications();
 const card=document.querySelector('.request-card.is-open');if(!card)return;
 jump(window.scrollY+card.getBoundingClientRect().top-(parseFloat(getComputedStyle(card.querySelector('.note-head')).top)||0));
 const last=[...card.querySelectorAll('.thread-msg')].pop();
 if(last&&last.getBoundingClientRect().bottom>innerHeight-140)jump(window.scrollY+Math.min(last.getBoundingClientRect().top-110,last.getBoundingClientRect().bottom-innerHeight+150));
 card.classList.add('note-in');card.querySelector('[data-open-ticket]').focus({preventScroll:true});
}
/* العودة إلى القائمة، من الزر أو زر الرجوع في الجوال أو الشريط السفلي. */
function leaveTicket(){
 if(!openTicket)return;const was=openTicket;openTicket='';
 if(!restoringTab&&history.state?.ticket)history.replaceState({tab:'notifications'},'');
 renderNotifications();
 requestAnimationFrame(()=>{if(openTicket||document.body.dataset.tab!=='notifications')return;jump(listScroll);[...document.querySelectorAll('.note-open')].find(b=>b.dataset.openTicket===was)?.focus({preventScroll:true})});
}
function renderNotifications(){
 const list=$('notificationList'),bell=$('bellCount'),nav=$('navBellCount');if(!list)return;
 const reading=openTicket&&familyRequests.find(x=>String(x.ticketNo||'')===openTicket);
 if(reading&&isUnread(reading)&&!document.hidden){readNotifications.add(requestNoticeKey(reading));persistReadNotifications()}
 document.body.classList.toggle('note-reading',!!reading);
 const n=portalNotices.filter(x=>!readNotifications.has(x.id)).length+familyRequests.filter(x=>isRequestNotice(x)&&!readNotifications.has(requestNoticeKey(x))).length;
 [bell,nav].forEach(el=>{if(!el)return;el.textContent=n;el.classList.toggle('hidden',!n)});
 const notices=portalNotices.map(x=>`<article class="notice-item" data-find="${esc(x.title+' '+x.body)}"><b>${esc(x.title)}</b><p>${esc(x.body)}</p><small>${esc(x.when||'')}</small></article>`).join('');
 const sortedRequests=[...familyRequests].sort((a,b)=>{
  const mode=$('requestSort')?.value||'updated';
  const field=mode==='updated'?'updatedAt':'createdAt';
  const aTime=Number(a[field]||a.createdAt||0),bTime=Number(b[field]||b.createdAt||0);
  return mode==='oldest'?aTime-bTime:bTime-aTime;
 });
 const field=($('requestSort').value==='updated')?'updatedAt':'createdAt',groups=new Map();
 for(const x of sortedRequests){const t=Number(x[field]||x.createdAt||0),g=noteGroup(t);groups.set(g,(groups.get(g)||'')+requestRow(x,t))}
 const requests=[...groups].map(([name,rows])=>`<section class="note-group"><h3 class="aid-month">${esc(name)}</h3>${rows}</section>`).join('');
 const empty=notificationsInitialized||!supportSessionToken||!window.skeletonMarkup?`<div class="notification-empty"><span class="aid-empty">${noteIcon('bell')}</span><b>لا توجد طلبات حتى الآن</b><p>أرسل أول طلب، وستتابع حالته وردود الإدارة من هنا.</p><button type="button" class="btn" data-note-new>${noteIcon('send')}إرسال طلب</button></div>`:skeletonMarkup('جارٍ تحميل طلباتك…',3,'row');
 setListMarkup(list,reading?requestPage(reading):(requests||empty)+(notices?`<section class="note-group"><h3 class="aid-month">تنبيهات الجهاز</h3>${notices}</section>`:''));
 [['noteAll',familyRequests.length],['noteUnread',n],['notePending',familyRequests.filter(x=>!isCompletedRequest(x.status)).length],['noteDone',familyRequests.filter(x=>isCompletedRequest(x.status)).length]].forEach(([id,v])=>{$(id).textContent=notificationsInitialized?v:'—'});
 $('markAllNoticesRead').hidden=!n;$('tab-notifications').classList.toggle('has-news',n>0);
 applyNotificationFilters();
 const ready=notificationsInitialized;
 const requestCount=$('homeRequestCount');if(requestCount)requestCount.textContent=ready?String(familyRequests.length):'—';
 const pendingCount=$('homePendingCount');if(pendingCount)pendingCount.textContent=ready?String(familyRequests.filter(x=>!isCompletedRequest(x.status)).length):'—';
 const unreadCount=$('homeUnreadCount');if(unreadCount)unreadCount.textContent=ready?String(n):'—';
 const homeState=$('homeDataState');if(homeState)homeState.textContent=!navigator.onLine?'أنت بدون إنترنت، وقد لا تكون المعلومات محدثة.':!ready?'جارٍ تحميل آخر التحديثات…':n?countLabel(n,['تحديث','تحديثان','تحديثات','تحديثًا'])+' بانتظار اطلاعك.':'لا جديد على طلباتك الآن.';
 $('homeLatestUpdate').dataset.kind=!navigator.onLine||!ready?'other':n?'idea':'help';$('homeLatestUpdate').classList.toggle('has-news',ready&&n>0);
 const requestStatus=$('homeRequestStatus');if(requestStatus){const pending=familyRequests.filter(x=>!isCompletedRequest(x.status)).length;requestStatus.textContent=!ready?'بانتظار تحميل الطلبات':familyRequests.length?(pending?pending+' قيد المتابعة':'لا توجد طلبات قيد المتابعة'):'لا توجد طلبات مسجلة';}
 const latest=$('homeLatestText');if(latest){const updated=[...familyRequests].sort((a,b)=>Number(b.updatedAt||b.createdAt||0)-Number(a.updatedAt||a.createdAt||0))[0];latest.textContent=!ready?'سيظهر آخر تحديث بعد تحميل طلباتك.':updated?(String(updated.staffReply||'').trim()?'ورد رد من الإدارة على طلبك رقم '+(updated.ticketNo||''):'حالة طلبك رقم '+(updated.ticketNo||'')+': '+statusInfo(updated.status).label):'لا توجد طلبات مسجلة حالياً.';}
}
// Stage 6: client-side filters only; no additional server calls or data changes.
function isCompletedRequest(status){return /تم\s*الحل|محلول|مكتمل|منجز|مرفوض|رفض|مغلق|ملغي/.test(String(status||''))}
$('requestSort').addEventListener('change',renderNotifications);
$('homeRefreshRequests').addEventListener('click',async()=>{const button=$('homeRefreshRequests');if(!navigator.onLine){toast('لا يمكن تحديث الملخص دون اتصال بالإنترنت','err');return;}if(!supportSessionToken){toast('يرجى التحقق من الهوية أولاً','err');return;}button.disabled=true;button.classList.add('is-busy');try{await refreshFamilyNotifications();renderNotifications();toast('تم تحديث الملخص')}finally{button.disabled=false;button.classList.remove('is-busy')}});
let activeNotificationFilter='all';
function applyNotificationFilters(){
 const list=$('notificationList');if(!list)return;
 const term=String($('notificationSearch')?.value||'').trim().toLocaleLowerCase('ar');
 const f=activeNotificationFilter;let visible=0;
 list.querySelectorAll('.notice-item,.request-card:not(.is-open)').forEach(card=>{
  const show=(f==='all'||f===card.dataset.requestState||(f==='unread'&&card.dataset.noticeUnread==='true'))&&(!term||card.dataset.find.includes(term));
  card.classList.toggle('hidden',!show);if(show)visible++;
 });
 list.querySelectorAll('.note-group').forEach(g=>g.classList.toggle('hidden',!g.querySelector('article:not(.hidden)')));
 $('notificationFilteredEmpty')?.remove();
 if(!visible&&list.querySelector('.note-group'))list.insertAdjacentHTML('beforeend',`<div class="notification-empty" id="notificationFilteredEmpty"><span class="aid-empty">${noteIcon(f==='unread'&&!term?'check':'search')}</span><b>${term?'لا توجد نتائج لهذا البحث':f==='unread'?'اطلعت على كل جديد':f==='pending'?'لا توجد طلبات مفتوحة':'لا توجد طلبات هنا'}</b><button type="button" class="btn secondary" data-note-all>عرض كل الطلبات</button></div>`);
 const summary=$('requestTrackingSummary');if(summary){const total=familyRequests.length;const pending=familyRequests.filter(x=>!isCompletedRequest(x.status)).length;const shown=openTicket?total:list.querySelectorAll('.request-card:not(.hidden)').length;summary.textContent=!notificationsInitialized?'':!total?'لم ترسل أي طلب بعد.':`${countLabel(total,['طلب','طلبان','طلبات','طلبًا'])}، منها ${pending} مفتوحة${shown<total?`، يظهر ${shown}`:''}`;}
}
function setNoticeFilter(value){activeNotificationFilter=value;document.querySelectorAll('[data-notice-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.noticeFilter===value)));applyNotificationFilters()}
document.querySelectorAll('[data-notice-filter]').forEach(b=>b.addEventListener('click',()=>setNoticeFilter(b.dataset.noticeFilter)));
$('notificationSearch').addEventListener('input',applyNotificationFilters);
$('notificationList').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.openTicket!==undefined){
  if(openTicket){if(history.state?.ticket)history.back();else leaveTicket();return}
  listScroll=window.scrollY;history.pushState({tab:'notifications',ticket:d.openTicket},'');showTicket(d.openTicket);
 }else if(d.copyTicket){try{await navigator.clipboard.writeText(d.copyTicket);toast('تم نسخ رقم الطلب','ok')}catch(err){toast('تعذر النسخ','err')}}
 else if(d.noteNew!==undefined)tab('request');
 else if(d.noteAll!==undefined){$('notificationSearch').value='';setNoticeFilter('all')}
 else if(d.followUp){const x=familyRequests.find(r=>String(r.ticketNo)===d.followUp);if(x)startRequest(x.requestType,`متابعة للطلب رقم ${d.followUp}`,`بخصوص طلبي السابق رقم ${d.followUp} «${x.subject||x.requestType}»:\n`)}
});
function addPortalNotice(title,body,when='الآن'){const id='local:'+Date.now()+':'+portalNotices.length;readNotifications.add(id);portalNotices.unshift({id,title,body,when});renderNotifications()}
async function openNotifications(){tab('notifications');await refreshFamilyNotifications();$('tab-notifications').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}
$('openNotifications').addEventListener('click',openNotifications);$('refreshNotifications').addEventListener('click',async()=>{const b=$('refreshNotifications');if(!navigator.onLine){toast('لا يوجد اتصال بالإنترنت','err');return}b.disabled=true;b.classList.add('is-busy');try{await refreshFamilyNotifications()}finally{b.disabled=false;b.classList.remove('is-busy')}});$('refreshAnnouncements').addEventListener('click',()=>{if(!navigator.onLine){toast('تحديث الإعلانات يحتاج اتصالاً بالإنترنت','err');return;}loadOfficialAnnouncements();toast('جارٍ التحقق من الإعلانات','ok')});
let familyNotificationsBusy=false;
let familyNotificationsLastFetch=0;
async function refreshFamilyNotifications(){
 if(!supportSessionToken||!navigator.onLine||familyNotificationsBusy)return;
 familyNotificationsBusy=true;
 try{
  const r=await fetch(API+'/support/notifications',{method:'GET',headers:{'X-Support-Session':supportSessionToken},cache:'no-store'});
  let b={};try{b=await r.json()}catch{}
  if(!r.ok||!b.ok)throw Object.assign(Error(safeServerError(b,r.status,'تعذر جلب طلباتك')),{status:r.status});
  const items=Array.isArray(b.items)?b.items:[];
  const current=new Map();
  const freshUpdates=[];
  for(const x of items){
   const key=String(x.ticketNo||'');
   // Only the administration's side counts as news (a family's own reply is not announced back to it).
   const snap=[x.status||'',x.staffReply||'',(x.messages||[]).filter(m=>m.author==='staff').length].join('|');
   current.set(key,snap);
   const previous=familyNotificationSnapshot.get(key);
   // لا نعرض تنبيهاً عند أول تحميل؛ فقط عند رصد تغيير جديد بعد تهيئة القائمة.
   if(notificationsInitialized&&previous!==undefined&&previous!==snap){
    if(window.__ownReplyTickets&&window.__ownReplyTickets.delete(key)&&!String(x.staffReply||'').trim().length)continue;
    freshUpdates.push(x);
   }
  }
  familyNotificationSnapshot=current;
  familyRequests=items;
  notificationsInitialized=true;
  /* أول دخول من هذا الجهاز: ما مضى عليه أكثر من ثلاثة أيام ليس خبرًا جديدًا. */
  if(firstVisit){firstVisit=false;items.filter(x=>Number(x.updatedAt||x.createdAt)<Date.now()-3*864e5).forEach(x=>readNotifications.add(requestNoticeKey(x)));persistReadNotifications()}
  $('noteLive').textContent='يتحدّث تلقائيًا · '+noteClock(Date.now());
  renderNotifications();
  if(freshUpdates.length){
   const latest=freshUpdates[0];
   const hasReply=!!String(latest.staffReply||'').trim();
   toast(hasReply?'ورد رد جديد من إدارة المخيم على طلبك':'تم تحديث حالة أحد طلباتك','ok');
  }
 }catch(e){
  if(e.status===401)sessionExpired();
 }finally{
  familyNotificationsBusy=false;
  familyNotificationsLastFetch=Date.now();
 }
}
// مزامنة ذكية حسب نشاط المستخدم: لا توجد طلبات دورية أثناء الخمول أو إخفاء التبويب.
const FAMILY_SYNC_INTERVAL=20000;
const FAMILY_SYNC_IDLE_AFTER=60000;
let familySyncPollTimer=null;
let familySyncIdleTimer=null;
let familySyncActive=false;
function stopFamilySyncTimers(){
 if(familySyncPollTimer){clearTimeout(familySyncPollTimer);familySyncPollTimer=null;}
 if(familySyncIdleTimer){clearTimeout(familySyncIdleTimer);familySyncIdleTimer=null;}
 familySyncActive=false;
 window.familyNotificationTimer=null;
}
function scheduleFamilySyncPoll(){
 if(familySyncPollTimer){clearTimeout(familySyncPollTimer);familySyncPollTimer=null;}
 if(!supportSessionToken||!familySyncActive||document.visibilityState!=='visible')return;
 familySyncPollTimer=setTimeout(async()=>{
  familySyncPollTimer=null;
  if(!supportSessionToken||!familySyncActive||document.visibilityState!=='visible')return;
  await refreshFamilyNotifications();
  scheduleFamilySyncPoll();
 },FAMILY_SYNC_INTERVAL);
 window.familyNotificationTimer=familySyncPollTimer;
}
function armFamilySyncIdleTimer(){
 if(familySyncIdleTimer)clearTimeout(familySyncIdleTimer);
 familySyncIdleTimer=setTimeout(()=>{
  familySyncIdleTimer=null;
  familySyncActive=false;
  if(familySyncPollTimer){clearTimeout(familySyncPollTimer);familySyncPollTimer=null;}
  window.familyNotificationTimer=null;
 },FAMILY_SYNC_IDLE_AFTER);
}
let lastFamilyActivityTimerRefresh=0;
function noteFamilyUserActivity(){
 if(!supportSessionToken||document.visibilityState!=='visible')return;
 const now=Date.now();
 if(familySyncActive&&now-lastFamilyActivityTimerRefresh<1000)return;
 lastFamilyActivityTimerRefresh=now;
 const wasIdle=!familySyncActive;
 familySyncActive=true;
 armFamilySyncIdleTimer();
 if(wasIdle){
  refreshFamilyNotifications();
  scheduleFamilySyncPoll();
 }
}
function startFamilyNotificationLiveUpdates(){
 stopFamilySyncTimers();
 if(!supportSessionToken||document.visibilityState!=='visible')return;
 familySyncActive=true;
 armFamilySyncIdleTimer();
 refreshFamilyNotifications();
 scheduleFamilySyncPoll();
}
['pointerdown','keydown','touchstart','scroll','click','input'].forEach(eventName=>{
 document.addEventListener(eventName,noteFamilyUserActivity,{passive:true});
});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden'){
  stopFamilySyncTimers();
  return;
 }
 if(supportSessionToken){
  const wasIdle=!familySyncActive;
  familySyncActive=true;armFamilySyncIdleTimer();
  if(wasIdle||Date.now()-familyNotificationsLastFetch>1200)refreshFamilyNotifications();
  scheduleFamilySyncPoll();
 }
});
window.addEventListener('focus',()=>{
 if(supportSessionToken&&document.visibilityState==='visible'){
  const wasIdle=!familySyncActive;
  familySyncActive=true;armFamilySyncIdleTimer();
  if(wasIdle||Date.now()-familyNotificationsLastFetch>1200)refreshFamilyNotifications();
  scheduleFamilySyncPoll();
 }
});
window.addEventListener('pageshow',()=>{
 if(supportSessionToken&&document.visibilityState==='visible'){
  const wasIdle=!familySyncActive;
  familySyncActive=true;armFamilySyncIdleTimer();
  if(wasIdle||Date.now()-familyNotificationsLastFetch>1200)refreshFamilyNotifications();
  scheduleFamilySyncPoll();
 }
});
window.addEventListener('online',()=>{
 if(supportSessionToken)refreshFamilyNotifications();
});
// Small, temporary touch feedback; no external animation library is loaded.
document.addEventListener('click',e=>{const b=e.target.closest('.btn');if(b&&!b.disabled&&!b.classList.contains('is-loading')){b.classList.add('tap-feedback');setTimeout(()=>b.classList.remove('tap-feedback'),180)}});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',async()=>{tab(b.dataset.tab);if(b.dataset.tab==='notifications'){await refreshFamilyNotifications()}}));
const hiddenFamilyFields=/(اسم رب الأسرة|رقم الجوال|الجوال|الهاتف|داخل.?خارج|داخل المخيم|خارج المخيم|حالة الإقامة|مكان الإقامة|عنوان|العنوان|اكتمال بيانات الأسرة|حالة اكتمال|اكتمال البيانات)/i;
// تُقارن بعد توحيد الهمزات في cleanFieldKey، لذلك تُكتب هنا بلا همزات.
const hiddenMemberFields=/(رقم\s*جوال\s*بديل|جوال\s*بديل|هاتف\s*بديل|رقم\s*الجوال|الجوال|الهاتف|رقم\s*هاتف|المحافظة\s*الاصلية|حالة\s*السكن\s*الاصلية|حالة\s*السكن\s*الاصلي|حالة\s*المسكن\s*الاصلي|نوع\s*السكن\s*الحالي|رقم\s*هوية\s*الاسرة|اسم\s*رب\s*الاسرة|داخل\s*المخيم|خارج\s*المخيم|داخل.?خارج|العنوان|عنوان|اكتمال\s*بيانات\s*الاسرة|حالة\s*اكتمال|اكتمال\s*البيانات)/i;
const housingFields=/المحافظة الاصلية|السكن|المسكن/;
const personalFields=/(اسم الفرد|صلة القرابة|الجنس|الحالة الاجتماعية|تاريخ الميلاد|سنة الميلاد|العمر|رقم هوية الفرد|رقم الهوية|يتيم|منفصل|ملاحظات الفرد)/;
const healthGroups=[
 {id:'chronic',label:'مرض مزمن',icon:'<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z"/></svg>',tone:'chronic'},
 {id:'disability',label:'إعاقة',icon:'<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="4.8" r="1.6"/><path d="M5.5 8.5 12 10l6.5-1.5"/><path d="M12 10v4.5l-3 5.5M12 14.5l3 5.5"/></svg>',tone:'disability'},
 {id:'pregnancy',label:'حامل',icon:'<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4"/><path d="M10.6 7.8h.1M13.4 7.8h.1"/><path d="M10.8 10a1.6 1.6 0 0 0 2.4 0"/><path d="M6.5 20a5.5 5.5 0 0 1 11 0"/></svg>',tone:'pregnancy'},
 {id:'breastfeeding',label:'مرضعة',icon:'<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19.5S4 15 4 9.4A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 8 1.8C20 15 12 19.5 12 19.5z"/></svg>',tone:'breastfeeding'},
 {id:'injury',label:'إصابة',icon:'<svg class="pi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2.8" y="8.3" width="18.4" height="7.4" rx="3.7" transform="rotate(-45 12 12)"/><path d="M10.6 10.6h.1M13.4 10.6h.1M10.6 13.4h.1M13.4 13.4h.1"/></svg>',tone:'injury'}
];
function normalizeHealthText(v){return String(v??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670]/g,'').replace(/ـ/g,'').replace(/[أإآٱ]/g,'ا').replace(/[ى]/g,'ي').replace(/[؟?]/g,'').replace(/[ًٌٍَُِّْ]/g,'').replace(/\s+/g,' ').trim().toLowerCase();}
function cleanFieldKey(v){return normalizeHealthText(v);}
function isYes(v){if(v===true||v===1)return true;const x=normalizeHealthText(v);return /^(نعم|اجل|يوجد|موجود|مصاب|يعاني|حامل|مرضعة|yes|y|1|true)($|\s|[-،,:：.])/i.test(x);}
function isNo(v){if(v===false||v===0)return true;const x=normalizeHealthText(v);return /^(لا|كلا|لا يوجد|لايوجد|غير موجود|غير مصاب|غير معاق|لا يعاني|ليس لديه|ليس لها|no|n|0|false|لا ينطبق)($|\s|[-،,:：.])/i.test(x);}
/* كل حقل صحي يُنسب إلى حالة واحدة من اسمه، ثم يُحدَّد: سؤال نعم/لا، أم تفصيل (نوع، سبب، …). */
const healthSubjects=[['chronic',/مرض(?!ع)|امراض|مزمن/],['disability',/اعاق|معاق|عجز/],['pregnancy',/حامل|(^|\s|ال)حمل/],['breastfeeding',/مرضع|رضاع|رضيع|ترضع/],['injury',/اصاب|مصاب|جريح|(^|\s|ال)جرح/]];
const healthDetailWords=/تفاصيل|سبب|نوع|اسم|درجة|نسبة|طبيعة|وصف|شرح|مكان|شهر|اشهر|مدة|عمر|تاريخ|ما هو|ملاحظ/;
function healthGroupId(key){const k=cleanFieldKey(key);return healthSubjects.find(([,re])=>re.test(k))?.[0]||''}
function isHealthField(key){return !!healthGroupId(key)}
function healthItemsFor(person){
 const entries=Object.entries(person||{}).filter(([,v])=>String(v??'').trim()!=='');
 return healthGroups.flatMap(group=>{
  const own=entries.filter(([k])=>healthGroupId(k)===group.id),isDetail=([k])=>healthDetailWords.test(cleanFieldKey(k));
  /* السجل يحمل أحيانًا السؤال نفسه مرتين (؟ و ?)؛ الصيغة العربية هي المعتمدة في Moood. */
  const flags=own.filter(x=>!isDetail(x)),flag=flags.find(([k])=>k.includes('؟'))||flags[0];
  if(!flag||!isYes(flag[1]))return [];
  const seen=new Set(),details=own.filter(isDetail).filter(([,v])=>!isNo(v)&&!isYes(v)).map(([k,v])=>[/سبب/.test(k)?'السبب':/نوع|اسم/.test(k)?'النوع':'التفاصيل',String(v).trim()]).filter(([,v])=>!seen.has(v)&&seen.add(v));
  return [{group,details}];
 });
}
function healthMarkup(items){
 if(!items.length)return '';
 return `<div class="health-tags">${items.map(({group,details})=>`<div class="health-tag health-${group.tone}"><span class="health-symbol">${group.icon}</span><div><b>${group.label}</b>${details.map(([k,v])=>`<span class="health-detail"><small>${k}:</small> ${esc(v)}</span>`).join('')}</div></div>`).join('')}</div>`;
}
function memberFieldVisible(key,value,entries){
 const k=cleanFieldKey(key),v=String(value??'').trim();
 if(hiddenMemberFields.test(k)||housingFields.test(k)||!v||isNo(v)||isHealthField(k))return false;
 return true;
}
function showFields(obj,mode='family'){
 const entries=Object.entries(obj||{}).filter(([k,v])=>String(v??'').trim()!=='');
 return entries.filter(([k,v])=>{if(hiddenFamilyFields.test(k))return false;if(mode==='member')return memberFieldVisible(k,v,entries);return true;}).map(([k,v])=>`<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
}
function firstValue(obj,keys){for(const k of keys){const v=obj?.[k];if(v!==undefined&&v!==null&&String(v).trim()!=='')return String(v).trim()}return ''}
function supportRelationRank(rel){if(/رب.?الأسرة/.test(rel))return 0;if(/زوجة|الزوجة/.test(rel))return 1;return 2}
function derivedAge(birth){const raw=String(birth||'').trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));let y=0,m=1,d=1;let a=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);if(a){y=+a[1];m=+a[2];d=+a[3]}else{a=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);if(a){d=+a[1];m=+a[2];y=+a[3]}else{a=raw.match(/^(19\d{2}|20\d{2})$/);if(a){y=+a[1];const n=new Date();return Math.max(0,n.getFullYear()-y)+' سنة تقريباً'}}}if(!y||y<1900||y>new Date().getFullYear()||m<1||m>12||d<1||d>31)return '';const now=new Date();let age=now.getFullYear()-y;if(now.getMonth()+1<m||(now.getMonth()+1===m&&now.getDate()<d))age--;return age>=0?age+' سنة':''}
// بيانات التصحيح تُحفظ مؤقتاً في الذاكرة فقط؛ لا تعديل مباشر للسجل أو تخزين محلي.
let correctionChoices=[];
function resetCorrectionEditor(){
 correctionChoices=[];
 const selector=$('correctionField');if(selector)selector.replaceChildren(new Option('اختر بياناً من سجلك',''));
 if($('correctionCurrent'))$('correctionCurrent').value='';
 if($('correctionProposed'))$('correctionProposed').value='';
 if($('correctionFeedback'))$('correctionFeedback').textContent='';
 if($('familyCorrectionPanel'))$('familyCorrectionPanel').classList.add('hidden');
}
function buildCorrectionChoices(f){
 resetCorrectionEditor();if(!f)return;
 const choices=[];
 const add=(owner,key,value)=>{
  if(value===null||value===undefined||typeof value==='object')return;
  const val=String(value).trim();if(!val||isHealthField(key)||/^(?:العمر|العمر التقريبي)$/.test(key))return;
  if(choices.length>=150)return;
  choices.push({label:owner+' — '+key,current:val});
 };
 const fields=f.fields||{};
 Object.entries(fields).forEach(([key,value])=>add('الأسرة',key,value));
 (f.members||[]).forEach((member,index)=>{
  const person=firstValue(member,['اسم الفرد','الاسم','اسم رب الأسرة'])||'فرد '+(index+1);
  Object.entries(member||{}).forEach(([key,value])=>{
   if(/^(?:اسم الفرد|الاسم|اسم رب الأسرة)$/.test(key)||housingFields.test(cleanFieldKey(key)))return;
   add(person,key,value);
  });
 });
 correctionChoices=choices;
 const select=$('correctionField');
 choices.forEach((choice,i)=>select.add(new Option(choice.label,String(i))));
 $('familyCorrectionPanel').classList.toggle('hidden',choices.length===0);
 $('correctionFeedback').textContent=choices.length?'اختر البيان المطلوب مراجعته.':'لا توجد بيانات متاحة لاختيارها.';
}
$('correctionField').addEventListener('change',()=>{
 const idx=$('correctionField').value;
 $('correctionCurrent').value=idx===''?'':(correctionChoices[Number(idx)]?.current||'');
 $('correctionProposed').value='';$('correctionFeedback').textContent='';
});
$('prepareCorrection').addEventListener('click',async()=>{
 if(!verifiedFamily){$('correctionFeedback').textContent='يرجى التحقق من الهوية أولاً.';return;}
 const idx=$('correctionField').value,choice=idx===''?null:correctionChoices[Number(idx)];
 const proposed=$('correctionProposed').value.trim();
 if(!choice){$('correctionFeedback').textContent='اختر البيان الذي تريد تصحيحه.';return;}
 if(!proposed){$('correctionFeedback').textContent='اكتب القيمة الصحيحة المقترحة.';$('correctionProposed').focus();return;}
 if(proposed===choice.current){$('correctionFeedback').textContent='القيمة المقترحة مطابقة للقيمة المسجلة؛ يرجى مراجعتها.';return;}
 const changes=`البيان: ${choice.label}\nالقيمة الحالية: ${choice.current}\nالقيمة المقترحة: ${proposed}`;
 if(changes.length>2000){$('correctionFeedback').textContent='النص طويل جداً. يرجى اختصار القيمة المقترحة.';return;}
 const existing=$('subject').value.trim()||'طلب تصحيح بيانات الأسرة';
 if($('requestForm').dataset.correctionPrepared==='yes' && $('requestedChanges').value.trim() && $('requestedChanges').value.trim()!==changes){
  if(!(await (window.uiConfirm?uiConfirm('يوجد طلب تصحيح مُجهّز سابقاً. هل تريد استبداله بالبيان الجديد؟',{ok:'استبدال',cancel:'إبقاء الطلب السابق'}):Promise.resolve(confirm('يوجد طلب تصحيح مُجهّز سابقاً. هل تريد استبداله بالبيان الجديد؟')))))return;
 }
 $('requestType').value='طلب تحديث بيانات';$('requestType').dispatchEvent(new Event('change'));
 $('subject').value=existing;
 $('requestedChanges').value=changes;
 if(!$('message').value.trim()){$('message').value='أرجو مراجعة البيان الموضح في طلب التحديث واعتماد القيمة الصحيحة بعد التحقق من المستندات.';$('message').dispatchEvent(new Event('input'));}
 $('requestForm').dataset.correctionPrepared='yes';
 $('correctionFeedback').textContent='تم تجهيز النموذج. راجع البيانات والمرفقات ثم اضغط إرسال الطلب بنفسك.';
 tab('request');$('tab-request').scrollIntoView({behavior:'auto',block:'start'});
 $('requestedChanges').focus();
});
function renderFamily(f){
 const familyName=f.name||f.fields?.['اسم رب الأسرة']||'رب الأسرة';
 buildCorrectionChoices(f);
 const fields=f.fields||{};
 const orderedFamily=[['المحافظة الأصلية',firstValue(fields,['المحافظة الأصلية'])],['حالة السكن الأصلي',firstValue(fields,['حالة السكن الأصلي','حالة المسكن الأصلي','حالة السكن الأصلية'])],['نوع السكن الحالي',firstValue(fields,['نوع السكن الحالي'])]];
 const housingDetails=orderedFamily.filter(x=>x[1]).map(([k,v])=>`<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
 const familyExtra=Object.entries(fields).filter(([k,v])=>String(v??'').trim()!==''&&!hiddenFamilyFields.test(k)&&!personalFields.test(k)&&!isHealthField(k)&&!/(المحافظة الأصلية|حالة السكن الأصلية|حالة المسكن الأصلي|حالة السكن الأصلي|نوع السكن الحالي)/.test(k));
 const familyDetails=familyExtra.map(([k,v])=>`<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
 const familyId=firstValue(fields,['رقم هوية الأسرة'])||String(f.familyId||$('familyId').value.trim());
 const phone=firstValue(fields,['رقم الجوال'])||firstValue(f.members?.[0],['رقم الجوال']);
 $('portalGreeting').textContent=familyName;greetByTime();$('homeFamilyCount').textContent=String(Number(f.count||f.members?.length||0));
 cardPrivateFields={id:String(familyId||''),phone:String(phone||'')};$('digitalFamilyName').textContent=familyName;$('digitalFamilyId').textContent=String(familyId||'—');$('digitalFamilyCount').textContent=membersLabel(f.count||f.members?.length);$('digitalFamilyPhone').textContent=String(phone||'—');
 $('familyResult').className='result show';
 const chevron='<svg class="pi" aria-hidden="true" focusable="false"><use href="#i-down"/></svg>';
 const members=`<section class="panel members"><div class="panel-head"><h2>أفراد الأسرة</h2><span class="pill">${esc(membersLabel(f.count||f.members?.length))}</span></div>${[...(f.members||[])].sort((a,b)=>{const rank=x=>{const r=supportRelationRank(firstValue(x,['صلة القرابة']));return r};return rank(a)-rank(b)}).map((m,i)=>{
  const rel=firstValue(m,['صلة القرابة']);
  const personName=firstValue(m,['اسم الفرد','الاسم','اسم رب الأسرة'])||(rel==='رب الأسرة'?familyName:'فرد الأسرة');
  const personId=firstValue(m,['رقم هوية الفرد','رقم الهوية','رقم هوية الأسرة']);
  const birth=firstValue(m,['تاريخ الميلاد','تاريخ الميلاد الكامل','سنة الميلاد']);
  const age=firstValue(m,['العمر','العمر التقريبي'])||derivedAge(birth);
  const fixed=[['رقم الهوية',personId],['تاريخ الميلاد',birth],['العمر',age]];
  const fixedHtml=fixed.filter(x=>x[1]).map(([k,v])=>`<div><small>${k}</small><b>${esc(v)}</b></div>`).join('');
  const entries=Object.entries(m||{}).filter(([k,v])=>String(v??'').trim()!==''&&!/(اسم الفرد|الاسم|اسم رب الأسرة|صلة القرابة|رقم هوية الفرد|رقم الهوية|رقم هوية الأسرة|تاريخ الميلاد|سنة الميلاد|العمر|العمر التقريبي)/.test(k));
  const other=entries.filter(([k,v])=>memberFieldVisible(k,v,Object.entries(m||{}))).map(([k,v])=>`<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('');
  const initials=personName.trim().slice(0,1)||'؟';
  const health=healthItemsFor(m);
  return `<details class="member-card"${i===0?' open':''}><summary><span class="member-avatar" aria-hidden="true">${esc(initials)}</span><span class="member-title"><b>${esc(personName)}</b><small>${esc([rel,age].filter(Boolean).join('، '))}</small></span>${health.length?`<span class="member-health">${health.map(({group})=>`<span class="health-dot health-${group.tone}" title="${group.label}">${group.icon}<span class="visually-hidden">${group.label}</span></span>`).join('')}</span>`:''}<span class="member-no" aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${chevron}</summary><div class="kv">${fixedHtml||'<div class="member-empty">لا تتوفر بيانات الهوية أو الميلاد</div>'}${other}</div>${healthMarkup(health)}</details>`;
 }).join('')}</section>`;
 $('familyResult').innerHTML=`<div class="family-banner"><div><b>${esc(familyName)}</b><small>رب الأسرة</small></div><span class="pill">تم التحقق</span></div>${members}${familyWhatsappMarkup()}<section class="panel"><h2>معلومات السكن والأسرة</h2><div class="kv housing-details">${housingDetails||'<div class="member-empty">لا تتوفر معلومات السكن في السجل حالياً</div>'}</div>${familyDetails?`<h3>بيانات الأسرة الإضافية</h3><div class="kv">${familyDetails}</div>`:''}</section>`;
}
function maskCardValue(value){const digits=String(value??'').trim();if(!digits)return '—';if(digits.length<=4)return '••••';return '•'.repeat(Math.min(8,digits.length-4))+' '+digits.slice(-4)}
let cardPrivateFields={id:'',phone:''};
function cardPrivateValues(){return {id:String(cardPrivateFields.id||'—'),phone:String(cardPrivateFields.phone||'—')}}

async function downloadDigitalCard(){
 if(!verifiedFamily){toast('أكمل التحقق أولاً','err');return}
 const btn=$('downloadFamilyCard');btn.disabled=true;btn.classList.add('is-loading');
 try{
  const fontName='IBM Plex Sans Arabic';
  if(document.fonts){await Promise.allSettled([document.fonts.load('700 42px "'+fontName+'"','بطاقة الأسرة الرقمية'),document.fonts.load('600 34px "'+fontName+'"','مخيم أبو عريبان')]);await document.fonts.ready;}
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('تعذر تجهيز الصورة');
  const gradient=ctx.createLinearGradient(0,0,1080,1080);gradient.addColorStop(0,'#102b46');gradient.addColorStop(.65,'#14546c');gradient.addColorStop(1,'#168b86');ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1080);
  ctx.strokeStyle='rgba(255,255,255,.14)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(70,100,245,0,Math.PI*2);ctx.stroke();
  ctx.textAlign='right';ctx.textBaseline='alphabetic';ctx.direction='rtl';
  const font=(weight,size)=>`${weight} ${size}px "${fontName}", Tahoma, Arial, sans-serif`;
  const text=(value,y,size,weight,color)=>{ctx.font=font(weight,size);ctx.fillStyle=color;ctx.fillText(String(value||'—'),990,y,900)};
  text('مخيم أبو عريبان',110,36,700,'#f2d89a');
  text('البوابة الإلكترونية للأهالي',158,25,500,'#d8e8ee');
  text('بطاقة الأسرة الرقمية',280,51,700,'#ffffff');
  const familyName=$('digitalFamilyName').textContent||'—';
  ctx.font=font(700,44);ctx.fillStyle='#fff';
  const nameWords=familyName.split(/\s+/);let lines=[],line='';
  for(const word of nameWords){const candidate=line?line+' '+word:word;if(ctx.measureText(candidate).width>895&&line){lines.push(line);line=word}else line=candidate}if(line)lines.push(line);
  lines.slice(0,3).forEach((line,i)=>text(line,365+i*65,44,700,'#ffffff'));
  const details=cardPrivateValues();
  const firstY=Math.max(505,365+lines.slice(0,3).length*65+55);
  const fields=[['رقم الهوية',details.id],['عدد أفراد الأسرة',$('digitalFamilyCount').textContent],['رقم الجوال',details.phone]];
  fields.forEach(([label,value],i)=>{const y=firstY+i*130;text(label,y,25,500,'#c9dce5');text(value,y+48,36,700,'#ffffff')});
  ctx.strokeStyle='rgba(255,255,255,.3)';ctx.beginPath();ctx.moveTo(90,972);ctx.lineTo(990,972);ctx.stroke();
  text('بطاقة تعريفية داخل البوابة وليست وثيقة رسمية لإثبات الهوية',1023,22,500,'#d7e8ef');
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('تعذر إنشاء الصورة')),'image/png'));
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='بطاقة-أسرة-أبو-عريبان.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  toast('تم تنزيل البطاقة مع عرض بيانات الهوية والجوال كاملة','ok');
 }catch(e){toast(e.message||'تعذر تنزيل البطاقة','err')}finally{btn.disabled=false;btn.classList.remove('is-loading')}
}
$('downloadFamilyCard').addEventListener('click',downloadDigitalCard);
function normalizeWhatsapp(country,local){let n=String(local||'').replace(/[^0-9]/g,'');if(n.startsWith('00'))n=n.slice(2);if(n.startsWith('0'))n=n.slice(1);return country+n;}
function familyWhatsappMarkup(){const n=verifiedFamily?.whatsappNumber||verifiedFamily?.whatsapp||verifiedFamily?.contactWhatsapp||'';if(!n)return '';const digits=String(n).replace(/[^0-9]/g,'');return `<div class="panel family-whatsapp"><div><small>واتساب الأسرة</small><b dir="ltr">+${esc(digits)}</b></div><button type="button" class="text-btn" data-edit-whatsapp>تغيير الرقم</button></div>`;}
async function ensureWhatsappContact(){if(!verifiedFamily)return;const existing=verifiedFamily.whatsappNumber||verifiedFamily.whatsapp||verifiedFamily.contactWhatsapp||'';if(existing){$('whatsappContactOverlay').classList.remove('open');return;}$('cancelWhatsappContact').hidden=true;$('whatsappContactOverlay').classList.add('open');$('whatsappLocal').focus();}
$('familyResult').addEventListener('click',e=>{if(!e.target.closest('[data-edit-whatsapp]'))return;hideMsg('whatsappContactMsg');$('whatsappLocal').value='';$('cancelWhatsappContact').hidden=false;$('whatsappContactOverlay').classList.add('open');$('whatsappLocal').focus()});
$('cancelWhatsappContact').addEventListener('click',()=>$('whatsappContactOverlay').classList.remove('open'));
$('whatsappContactForm').addEventListener('submit',async e=>{e.preventDefault();const country=$('whatsappCountry').value;const local=$('whatsappLocal').value.trim();const number=normalizeWhatsapp(country,local);const digits=number.replace(/\D/g,'');if(digits.length<9||digits.length>15){msg('whatsappContactMsg','يرجى إدخال رقم صحيح مع رمز الدولة.');return;}const btn=$('saveWhatsappContact');btn.disabled=true;btn.classList.add('is-loading');hideMsg('whatsappContactMsg');try{const saved=await api('/support/contact',{whatsappNumber:number});verifiedFamily.whatsappNumber=saved.whatsappNumber||number;$('whatsappContactOverlay').classList.remove('open');renderFamily(verifiedFamily);toast('تم حفظ رقم الواتساب للأسرة','ok');}catch(err){msg('whatsappContactMsg',err.message||'تعذر حفظ الرقم. حاول مرة أخرى.');}finally{btn.disabled=false;btn.classList.remove('is-loading');}});

/* مشهد الترحيب: الخيمة تُرسم ثم تضيء، ونجمة لكل فرد من الأسرة. لمس الشاشة يدخل مباشرة. */
function drawFamilyStars(count){
 const n=Math.max(1,Math.min(12,count||1)),pts=Array.from({length:n},(_,i)=>{const a=Math.PI*(n===1?.5:.9-.8*i/(n-1)),r=i%2?104:122;return [160+r*1.12*Math.cos(a),150-r*Math.sin(a)]});
 $('sceneStars').innerHTML=`<polyline pathLength="1" points="${pts.map(p=>p.map(v=>v.toFixed(1)).join()).join(' ')}"/>`+pts.map(([x,y],i)=>`<g style="--d:${(1.15+i*.9/n).toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path class="star" d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2z"/></g>`).join('');
}
function showVerificationSuccess(name){
 const overlay=$('verifyOverlay'),count=Number(verifiedFamily?.count||verifiedFamily?.members?.length||0);
 $('welcomeName').textContent=name||'أهلاً بك';$('portalGreeting').textContent=name||'أهلاً وسهلاً بك';
 $('welcomeCount').textContent=count>1?'نجمة لكل فرد من أسرتك: '+membersLabel(count):'جارٍ فتح بوابة أسرتك…';
 drawFamilyStars(count);overlay.classList.remove('leaving');overlay.classList.add('show');$('verifyEnter').focus({preventScroll:true});
 return new Promise(resolve=>{
  let done=false;
  const enter=()=>{if(done)return;done=true;clearTimeout(timer);overlay.removeEventListener('click',enter);resolve();
   requestAnimationFrame(()=>requestAnimationFrame(()=>{overlay.classList.add('leaving');setTimeout(()=>overlay.classList.remove('show','leaving'),620)}))};
  const timer=setTimeout(enter,3600);overlay.addEventListener('click',enter);
 });
}
/* مساعدة الدخول: عند أي خطأ تظهر بطاقة الدعم الفني برسالة واتساب جاهزة فيها تفاصيل المشكلة.
   إجابات أسئلة التحقق لا تُضاف إلى الرسالة أبداً. */
const LOGIN_SUPPORT_WHATSAPP='972567392571';
const LOGIN_STAGES={id:'إدخال رقم الهوية',verify:'الإجابة عن أسئلة التحقق',load:'تحميل بيانات الأسرة بعد نجاح التحقق'};
let loginWrong={id:'',count:0};
function gateStep(n){$('gateStep').textContent=`الخطوة ${n} من 2`;$('portalGate').dataset.step=n;$('gateTitle').textContent=n===1?'أهلًا بك في بوابة الأهالي':'أسئلة التحقق';$('gateLead').textContent=n===1?'أدخل رقم الهوية، ثم أجب عن أسئلة قصيرة عن أسرتك.':'أجب كما هو مسجل في بيانات أسرتك، حتى نتأكد من هويتك.';paintGate()}
/* لكل نوع سؤال خانة تناسبه. النوع يصل من الخادم، وإن غاب يُعرف من نص السؤال. */
const QUESTION_KINDS={
 year:{icon:'calendar',hint:'السنة كاملة من 4 أرقام، مثل 1986.',size:4,error:'اكتب سنة الميلاد كاملة من 4 أرقام.',ok:v=>/^(19|20)\d{2}$/.test(v)&&+v<=new Date().getFullYear()},
 last4:{icon:'device',hint:'آخر 4 أرقام فقط، بالترتيب من اليسار.',size:4,error:'اكتب آخر 4 أرقام من رقم الجوال.',ok:v=>/^\d{4}$/.test(v)},
 count:{icon:'people',hint:'كل المسجلين، ومعهم رب الأسرة.',size:0,error:'اختر عدد أفراد الأسرة.',ok:v=>+v>=1}
};
function questionKind(q){return QUESTION_KINDS[q.kind]?q.kind:/سنة ميلاد/.test(q.label)?'year':/أربعة أرقام/.test(q.label)?'last4':/عدد أفراد/.test(q.label)?'count':''}
function questionMarkup(q){
 const kind=questionKind(q),k=QUESTION_KINDS[kind],key=esc(q.key);
 const input=`<input id="${key}" data-answer-key="${key}" data-kind="${kind}" dir="ltr" inputmode="numeric" autocomplete="off" required maxlength="12" aria-describedby="${key}-hint" placeholder="${k?'':'أدخل الإجابة'}">`;
 const body=!k?input:k.size?`<div class="digits">${input}${'<span aria-hidden="true"></span>'.repeat(k.size)}</div>`:`<div class="stepper"><button type="button" data-count="1" aria-label="زيادة العدد">+</button>${input}<button type="button" data-count="-1" aria-label="إنقاص العدد">−</button></div>`;
 return `<div class="field full question"><div class="question-head"><i aria-hidden="true"><svg class="pi" focusable="false"><use href="#i-${k?.icon||'question'}"/></svg></i><label for="${key}">${esc(q.label)}</label></div>${body}<small class="sub" id="${key}-hint">${k?.hint||'اكتبها كما هي مسجلة في الكشف.'}</small><small class="field-error" role="alert"></small></div>`;
}
const answerInputs=()=>[...document.querySelectorAll('[data-answer-key]')];
const answerReady=el=>{const v=el.value.trim(),k=QUESTION_KINDS[el.dataset.kind];return k?k.ok(v):!!v};
function cleanAnswer(el,v){
 const kind=el.dataset.kind,d=v.replace(/\D/g,'');
 if(kind==='year')return d.length>4?(v.match(/(19|20)\d{2}/)?.[0]||d.slice(0,4)):d; /* تاريخ كامل ملصوق: نأخذ السنة */
 if(kind==='last4')return d.length>4?d.slice(el.value.length>5?-4:0).slice(0,4):d; /* رقم كامل ملصوق: نأخذ آخره */
 return kind==='count'?d.replace(/^0+/,'').slice(0,2):v;
}
/* فحص شكل الإجابة هنا قبل الإرسال، حتى لا تضيع محاولة بسبب رقم ناقص. */
function answersComplete(){
 const bad=answerInputs().filter(el=>{const ok=answerReady(el),f=el.closest('.field');f.classList.toggle('is-invalid',!ok);f.querySelector('.field-error').textContent=ok?'':QUESTION_KINDS[el.dataset.kind]?.error||'اكتب الإجابة.';return !ok});
 bad[0]?.focus();return !bad.length;
}
$('challengeQuestions').addEventListener('click',e=>{const b=e.target.closest('[data-count]');if(!b)return;const el=b.parentElement.querySelector('input');el.value=Math.max(1,Math.min(40,(+el.value||0)+Number(b.dataset.count)));el.dispatchEvent(new Event('input',{bubbles:true}))});
/* مشهد الدخول: نجمة تضيء مع كل رقم من الهوية (9 أرقام)، وتضيء الخيمة مع كل إجابة. */
const latinDigits=v=>v.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function paintGate(){
 const gate=$('portalGate'),two=gate.dataset.step==='2',n=Math.min(9,$('familyId').value.replace(/\D/g,'').length),answers=answerInputs(),done=answers.filter(answerReady).length;
 [...$('gateStars').children].forEach((s,i)=>s.classList.toggle('on',two||i<n));
 $('idCount').textContent=n===9?'✓':n?n+'/9':'';gate.classList.toggle('id-ready',two||n===9);
 answers.forEach(a=>{a.closest('.field').classList.toggle('filled',answerReady(a));a.parentElement.querySelectorAll('.digits span').forEach((s,i)=>{s.textContent=a.value[i]||'';s.classList.toggle('next',i===Math.min(a.value.length,3))})});
 $('challengeForm').classList.toggle('ready',answers.length>0&&done===answers.length);
 gate.style.setProperty('--lit',two?.3+.7*done/(answers.length||1):n/9*.15);
}
$('portalGate').addEventListener('input',e=>{
 const el=e.target;if(!el.matches('#familyId,[data-answer-key]'))return;
 const clean=el.id==='familyId'?latinDigits(el.value).replace(/\s+/g,''):cleanAnswer(el,latinDigits(el.value));
 if(clean!==el.value){const at=el.selectionStart-(el.value.length-clean.length);el.value=clean;try{el.setSelectionRange(at,at)}catch(_){}}
 const field=el.closest('.is-invalid');if(field){field.classList.remove('is-invalid');const note=field.querySelector('.field-error');if(note)note.textContent=''}
 paintGate();
 /* بعد اكتمال الخانات الأربع ننتقل وحدنا إلى السؤال التالي غير المجاب. */
 if(el.parentElement.className==='digits'&&el.value.length===4&&answerReady(el)&&e.isTrusted){const next=answerInputs().find(a=>!answerReady(a));next?next.focus():$('verifyBtn').focus()}
});
function backToIdStep(){activeChallengeId='';$('challengeForm').classList.add('hidden');$('challengeQuestions').innerHTML='';$('lookupForm').classList.remove('hidden');gateStep(1)}
function hideLoginHelp(){$('loginHelp').hidden=true;document.querySelectorAll('.gate-card .is-invalid').forEach(f=>f.classList.remove('is-invalid'))}
function loginFailed(err,stage){
 const id=$('familyId').value.trim();
 // خطأ بلا رمز حالة = الطلب لم يصل إلى الخادم (انقطاع الشبكة)، ونص المتصفح يكون بالإنجليزية
 const text=err.status?err.message:'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم حاول مجددًا.';
 if(loginWrong.id!==id)loginWrong={id,count:0};
 if(stage==='verify'&&err.status===403)loginWrong.count++;
 const lines=['السلام عليكم ورحمة الله وبركاته،','أواجه مشكلة في الدخول إلى بوابة أهالي مخيم أبو عريبان، وأرجو مساعدتي.','','*تفاصيل المشكلة*',
  '▪️ رقم هوية رب الأسرة: '+id,'▪️ توقفت عند: '+LOGIN_STAGES[stage],'▪️ الخطأ الظاهر: '+text];
 if(loginWrong.count)lines.push('▪️ عدد المحاولات غير الصحيحة: '+loginWrong.count);
 if(stage==='verify'){const asked=[...document.querySelectorAll('#challengeQuestions label')].map(l=>'   - '+l.textContent.trim());if(asked.length)lines.push('▪️ الأسئلة التي ظهرت لي:',...asked)}
 lines.push('▪️ الوقت: '+new Intl.DateTimeFormat('ar-EG-u-nu-latn',{timeZone:'Asia/Gaza',dateStyle:'medium',timeStyle:'short'}).format(new Date()));
 const message=lines.join('\n');
 msg('lookupMsg',text);
 const card=document.querySelector('.gate-card');card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');
 if(err.status===403||err.status===404)(stage==='id'?[$('familyId')]:[...document.querySelectorAll('[data-answer-key]')]).forEach(el=>el.closest('.field').classList.add('is-invalid'));
 $('loginHelpLink').href='https://wa.me/'+LOGIN_SUPPORT_WHATSAPP+'?text='+encodeURIComponent(message);
 $('loginHelp').hidden=false;
}
$('lookupForm').addEventListener('submit',async e=>{e.preventDefault();hideLoginHelp();$('lookupBtn').disabled=true;$('lookupBtn').classList.add('is-loading');hideMsg('lookupMsg');$('familyResult').className='result';$('challengeForm').classList.add('hidden');verifiedFamily=null;supportSessionToken='';try{const b=await api('/support/challenge',{familyId:$('familyId').value.trim()});activeChallengeId=b.challengeId;$('lookupForm').classList.add('hidden');$('challengeQuestions').innerHTML=(b.questions||[]).map(questionMarkup).join('');$('challengeForm').classList.remove('hidden');gateStep(2);$('challengeQuestions').querySelector('input')?.focus();}catch(err){$('lookupForm').classList.remove('hidden');loginFailed(err,'id')}finally{$('lookupBtn').disabled=false;$('lookupBtn').classList.remove('is-loading')}});
$('challengeForm').addEventListener('submit',async e=>{e.preventDefault();hideLoginHelp();if(!answersComplete())return;let stage='verify';$('verifyBtn').disabled=true;$('verifyBtn').classList.add('is-loading');hideMsg('lookupMsg');try{const answers={};document.querySelectorAll('[data-answer-key]').forEach(el=>answers[el.dataset.answerKey]=el.value.trim());const v=await api('/support/verify',{challengeId:activeChallengeId,answers});stage='load';supportSessionToken=v.sessionToken;localStorage.setItem(SUPPORT_SESSION_KEY,supportSessionToken);const b=await api('/support/lookup',{});verifiedFamily={...b.family,familyId:$('familyId').value.trim(),phone:b.family.fields?.['رقم الجوال']||b.family.members?.[0]?.['رقم الجوال']||''};loadReadNotifications();loadResidentFund({silent:true});renderFamily(b.family);$('challengeForm').classList.add('hidden');$('requestType').dispatchEvent(new Event('change'));await showVerificationSuccess(b.family.name||b.family.fields?.['اسم رب الأسرة']);unlockPortal();await ensureWhatsappContact();familyNotificationSnapshot=new Map();notificationsInitialized=false;portalNotices.length=0;familyRequests=[];renderNotifications();startFamilyNotificationLiveUpdates();}catch(err){supportSessionToken='';verifiedFamily=null;resetCorrectionEditor();try{localStorage.removeItem(SUPPORT_SESSION_KEY)}catch(e){}loginFailed(err,stage);
 // انتهت الأسئلة أو توقفت المحاولة: لا فائدة من إعادة الإجابة عليها، نعود لرقم الهوية ونبقي الخطأ ظاهرًا.
 if(stage==='verify'&&([410,429].includes(err.status)||/انتهت هذه المحاولة|إيقاف التحقق/.test(err.message)))backToIdStep();}finally{$('verifyBtn').disabled=false;$('verifyBtn').classList.remove('is-loading')}});
$('restartBtn').addEventListener('click',()=>{hideLoginHelp();activeChallengeId='';supportSessionToken='';verifiedFamily=null;resetCorrectionEditor();backToIdStep();hideMsg('lookupMsg');$('familyResult').className='result'});
async function logoutPortal(){
 const token=supportSessionToken;
 try{if(token)await api('/support/logout',{});}catch(e){}
 closePortal();
 toast('تم تسجيل الخروج','ok');
}
function sessionExpired(){
 if(!supportSessionToken||$('portalMain').classList.contains('hidden'))return;
 window.__keepRequestDraft=true; // المسودة تبقى للأسرة نفسها بعد دخولها من جديد
 try{closePortal()}finally{setTimeout(()=>{window.__keepRequestDraft=false},50)}
 msg('lookupMsg','انتهت جلسة الدخول. أدخل رقم الهوية للمتابعة، ومسودة طلبك محفوظة.','info');
}
function closePortal(){
 closeSentScene();closeAidSheet();openTicket='';setNoticeFilter('all');
 if($('accessPanel').open)$('accessPanel').close();
 document.title=PAGE_TITLE;history.replaceState(null,'');
 localStorage.removeItem(SUPPORT_SESSION_KEY);supportSessionToken='';verifiedFamily=null;residentFundRequest++;$('residentFund').hidden=true;closeFundLive();resetCorrectionEditor();activeChallengeId='';familyRequests=[];portalNotices.length=0;familyNotificationSnapshot.clear();notificationsInitialized=false;renderNotifications();
 stopFamilySyncTimers();
 $('portalMain').classList.add('hidden');$('portalHeader').classList.add('hidden');$('portalGate').classList.remove('hidden');
 hideLoginHelp();$('familyId').value='';$('lookupForm').reset();$('lookupForm').classList.remove('hidden');$('challengeForm').classList.add('hidden');$('challengeQuestions').innerHTML='';$('familyResult').className='result';$('ticketResult').className='result';$('requestForm').reset();delete $('requestForm').dataset.correctionPrepared;if(typeof selectedRequestFiles!=='undefined'){selectedRequestFiles=[];renderRequestFiles();$('messageCount').textContent='0 / 2500 حرف';$('requestedChanges').required=false}$('requestType').dispatchEvent(new Event('change'));hideMsg('lookupMsg');hideMsg('submitMsg');
 gateStep(1);document.dispatchEvent(new Event('portal:closed'));window.scrollTo({top:0,behavior:'auto'});
}
$('logoutBtn').addEventListener('click',logoutPortal);
/* أزرار الرئيسية التي تشغّل زرًا موجودًا في مكان آخر */
document.querySelectorAll('[data-proxy]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.proxy).click()));
$('requestType').addEventListener('change',()=>{const updating=$('requestType').value==='طلب تحديث بيانات';$('changesWrap').classList.toggle('hidden',!updating);$('requestedChanges').required=updating;$('message').placeholder=updating?'اشرح الخطأ في البيانات وأي تفاصيل تساعد الإدارة على التحقق.':'اشرح طلبك بوضوح، واذكر المعلومات التي تساعد الإدارة على متابعته';});
const requestFileInput=$('requestFiles');let selectedRequestFiles=[];
const allowedRequestTypes=new Set(['image/jpeg','image/png','image/webp','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
function requestFileSize(n){return n<1024*1024?`${Math.round(n/1024)} كيلوبايت`:`${(n/1024/1024).toFixed(1)} ميجابايت`}
function renderRequestFiles(){const box=$('requestFileList');box.querySelectorAll('img').forEach(img=>{if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src)});box.innerHTML=selectedRequestFiles.map((f,i)=>`<div class="request-file-item">${f.type.startsWith('image/')?`<img class="request-file-preview" src="${URL.createObjectURL(f)}" alt="معاينة ${esc(f.name)}">`:''}<div><b>${esc(f.name)}</b><small>${requestFileSize(f.size)}</small></div><button type="button" data-remove-request-file="${i}">حذف</button></div>`).join('')}
const MAX_FILE_BYTES=512*1024;
// صور الجوال أكبر من حد الخادم، فنصغّرها على الجهاز بدل رفضها.
async function fitFile(file){
 if(file.size<=MAX_FILE_BYTES||!/^image\//.test(file.type))return file;
 let bitmap;try{bitmap=await createImageBitmap(file)}catch(e){return file}
 try{
  for(const [side,quality] of [[1800,.82],[1600,.7],[1280,.65],[1024,.6],[800,.5]]){
   const k=Math.min(1,side/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*k));canvas.height=Math.max(1,Math.round(bitmap.height*k));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',quality));
   if(blob&&blob.size<=MAX_FILE_BYTES)return new File([blob],file.name.replace(/\.[^.]*$/,'')+'.jpg',{type:'image/jpeg'});
  }
 }finally{bitmap.close()}
 return file;
}
requestFileInput.addEventListener('change',async()=>{const incoming=Array.from(requestFileInput.files||[]);requestFileInput.value='';hideMsg('submitMsg');for(const original of incoming){const f=await fitFile(original);if(selectedRequestFiles.length>=3){msg('submitMsg','الحد الأقصى ثلاثة ملفات.','err');break}if(!allowedRequestTypes.has(f.type)){msg('submitMsg',`نوع الملف غير مسموح: ${f.name}`);continue}if(f.size>MAX_FILE_BYTES){msg('submitMsg',`حجم الملف أكبر من 512 كيلوبايت: ${f.name}`);continue}if(selectedRequestFiles.some(x=>x.name===f.name&&x.size===f.size)){continue}selectedRequestFiles.push(f)}renderRequestFiles()});
$('requestFileList').addEventListener('click',e=>{const b=e.target.closest('[data-remove-request-file]');if(!b)return;selectedRequestFiles.splice(Number(b.dataset.removeRequestFile),1);renderRequestFiles()});
$('message').addEventListener('input',()=>$('messageCount').textContent=`${$('message').value.length} / 2500 حرف`);
function fileAsRequestPayload(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const value=String(reader.result||'');resolve({name:file.name,type:file.type,size:file.size,data:value.split(',')[1]||''})};reader.onerror=()=>reject(new Error(`تعذرت قراءة الملف: ${file.name}`));reader.readAsDataURL(file)})}

let requestSubmissionInProgress=false;
/* صوت النجاح: نغمة جرس قصيرة تُولَّد في المتصفح بلا ملف، ومواعيدها على ساعة الصوت نفسها فتطابق المشهد.
   يُفتح الصوت لحظة الضغط على «إرسال» لأن المتصفحات تمنعه خارج لمسة المستخدم. */
const SENT_SOUND_KEY='abuOreibanSentSound',LANDING=1.95;
let sentAudio=null;
const soundOn=()=>{try{return localStorage.getItem(SENT_SOUND_KEY)!=='off'}catch(e){return true}};
const calmMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('reduce-motion');
function openSentAudio(){if(!soundOn())return;try{sentAudio=sentAudio||new (window.AudioContext||window.webkitAudioContext)();sentAudio.resume()}catch(e){sentAudio=null}}
function playSent(){
 if(!sentAudio||sentAudio.state!=='running'||!soundOn())return;
 const c=sentAudio,calm=calmMotion(),t0=c.currentTime+.02,land=t0+(calm?0:LANDING),out=c.createGain();out.gain.value=1.2;out.connect(c.destination);
 if(!calm){ /* هواء الطيران: يعلو مع اللفة ثم يخفت عند الخيمة */
  const n=c.createBufferSource(),b=c.createBuffer(1,c.sampleRate*2,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const f=c.createBiquadFilter(),g=c.createGain();f.type='bandpass';f.Q.value=1.4;f.frequency.setValueAtTime(350,t0+.3);f.frequency.exponentialRampToValueAtTime(1500,t0+1.15);f.frequency.exponentialRampToValueAtTime(420,land);
  g.gain.setValueAtTime(.0001,t0+.3);g.gain.exponentialRampToValueAtTime(.16,t0+1.1);g.gain.exponentialRampToValueAtTime(.0001,land);n.buffer=b;n.connect(f).connect(g).connect(out);n.start(t0+.3);n.stop(land);
 }
 /* نغمتان مع هبوط الطائرة، والثالثة مع اكتمال علامة الصح */
 [[659.3,.05,.26,.9],[987.8,.17,.3,1.1],[1318.5,.5,.34,1.7]].forEach(([hz,at,vol,len])=>[[1,1],[2,.28],[3.01,.09]].forEach(([k,a])=>{
  const o=c.createOscillator(),g=c.createGain(),t=land+at;o.frequency.value=hz*k;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol*a,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+len/k);o.connect(g).connect(out);o.start(t);o.stop(t+len/k+.05)}));
}
$('soundToggle').setAttribute('aria-pressed',String(soundOn()));
$('soundToggle').addEventListener('click',()=>{const on=!soundOn();try{localStorage.setItem(SENT_SOUND_KEY,on?'on':'off')}catch(e){}$('soundToggle').setAttribute('aria-pressed',String(on))});
/* نجوم على مسار الطائرة، تظهر كل واحدة لحظة مرورها */
function drawSentSparks(){
 const path=document.querySelector('.sent-trail'),total=path.getTotalLength();
 $('sentSparks').innerHTML=Array.from({length:12},(_,i)=>{const f=(i+1)/13,p=path.getPointAtLength(total*f),side=i%2?7:-7,when=.3+1.65*Math.acos(1-2*f)/Math.PI;
  return `<g transform="translate(${(p.x+side).toFixed(1)} ${(p.y+side).toFixed(1)}) scale(${i%3?.5:.8})"><path style="--d:${when.toFixed(2)}s" d="M0-7 1.8-1.8 7 0 1.8 1.8 0 7-1.8 1.8-7 0-1.8-1.8z"/></g>`}).join('');
}
/* مشهد الإرسال: طائرة ورقية تنتظر رد الخادم، ثم تصل إلى خيمة الإدارة فتضيء وتظهر بطاقة الطلب. */
function closeSentScene(){const o=$('sentOverlay');if(!o.classList.contains('show'))return;o.classList.remove('show','sent');$('ticketResult').className='result';$('ticketResult').innerHTML=''}
function openSentScene(){
 const o=$('sentOverlay'),started=Date.now(),token=supportSessionToken;
 const info={type:$('requestType').value,subject:$('subject').value.trim()};
 $('sentTitle').textContent='جارٍ إرسال طلبك…';$('ticketResult').className='result';$('ticketResult').innerHTML='';
 openSentAudio();o.classList.remove('sent');o.classList.add('show');drawSentSparks();o.focus({preventScroll:true});
 return {close:closeSentScene,async sent(b){
  await new Promise(r=>setTimeout(r,Math.max(0,650-(Date.now()-started))));
  if(token!==supportSessionToken)return;
  $('sentBurst').innerHTML=Array.from({length:18},(_,i)=>`<i style="--a:${i*20}deg;--r:${i%2?74:104}px;--h:${['#ffe3a3','#7fe0b4','#8fc7ff','#f2a65a'][i%4]}"></i>`).join('');
  $('sentTitle').textContent='وصل طلبك إلى إدارة المخيم';
  const files=Number(b.attachmentCount||0);
  $('ticketResult').className='result show';
  $('ticketResult').innerHTML=`<div class="sent-ticket"><small>رقم الطلب</small><div class="sent-no"><strong class="ticket" dir="ltr" aria-label="${esc(b.ticketNo)}">${[...String(b.ticketNo)].map((d,i)=>`<span style="--i:${i}">${esc(d)}</span>`).join('')}</strong><button type="button" class="icon-btn" id="copyTicket" aria-label="نسخ رقم الطلب"><svg class="pi" aria-hidden="true" focusable="false"><use href="#i-clipboard"/></svg></button></div><div class="sent-about"><b>${esc(info.subject)}</b><small>${esc([info.type,files?(files===1?'مرفق واحد':files===2?'مرفقان':files+' مرفقات'):''].filter(Boolean).join('، '))}</small></div>${window.requestStepper?requestStepper(b.status||'قيد المتابعة'):statusMarkup(b.status||'قيد المتابعة')}</div><p class="sent-note">الرقم محفوظ في الإشعارات، وسيصلك الرد هناك.</p><div class="sent-actions"><button type="button" class="btn" id="sentFollow">متابعة الطلب</button><button type="button" class="btn" id="sentDone">تم</button></div>`;
  $('sentDone').onclick=closeSentScene;
  $('sentFollow').onclick=async()=>{closeSentScene();document.querySelector('.nav [data-tab="notifications"]').click();
   for(let i=0;i<20;i++){const open=[...document.querySelectorAll('[data-open-ticket]')].find(x=>x.dataset.openTicket===String(b.ticketNo));if(open){if(!openTicket)open.click();return}await new Promise(r=>setTimeout(r,200))}};
  o.classList.add('show','sent');$('sentFollow').focus({preventScroll:true});playSent();setTimeout(()=>{try{navigator.vibrate?.([25,95,35])}catch(e){}},calmMotion()?0:LANDING*1000+50);
 }};
}
document.addEventListener('keydown',e=>{const o=$('sentOverlay');if(!o.classList.contains('sent'))return;
 if(e.key==='Escape')closeSentScene();
 if(e.key==='Tab'){const f=[...o.querySelectorAll('button')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}});
$('requestForm').addEventListener('submit',async e=>{e.preventDefault();if(requestSubmissionInProgress)return;if(!verifiedFamily){msg('submitMsg','تحقق من بيانات الأسرة أولاً من تبويب «بياناتي».');return} if(!navigator.onLine){msg('submitMsg','لا يوجد اتصال بالإنترنت. احتفظ بالبيانات المكتوبة وأعد الإرسال بعد عودة الاتصال.');return} requestSubmissionInProgress=true;$('submitBtn').disabled=true;$('submitBtn').classList.add('is-loading');$('submitBtn').setAttribute('aria-busy','true');hideMsg('submitMsg');const scene=openSentScene();try{const attachments=await Promise.all(selectedRequestFiles.map(fileAsRequestPayload));if(!navigator.onLine)throw new Error('انقطع الاتصال قبل إرسال الطلب. بيانات النموذج ما زالت محفوظة.');const b=await api('/support/submit',{sessionToken:supportSessionToken,requestType:$('requestType').value,subject:$('subject').value.trim(),message:$('message').value.trim(),requestedChanges:$('requestedChanges').value.trim(),confidential:window.requestIsConfidential?requestIsConfidential():false,attachments});await scene.sent(b);$('copyTicket').onclick=async()=>{try{if(!navigator.clipboard?.writeText)throw Error('unsupported');await navigator.clipboard.writeText(String(b.ticketNo));toast('تم نسخ رقم الطلب','ok')}catch(e){toast('تعذر النسخ تلقائياً؛ يمكنك تحديد رقم الطلب ونسخه','err')}};addPortalNotice('تم استلام طلبك',`رقم الطلب: ${b.ticketNo} — الحالة: ${b.status||'قيد المتابعة'}`);selectedRequestFiles=[];renderRequestFiles();$('requestForm').reset();delete $('requestForm').dataset.correctionPrepared;$('messageCount').textContent='0 / 2500 حرف';$('requestType').dispatchEvent(new Event('change'));try{await refreshFamilyNotifications()}catch(refreshError){toast('تم إرسال الطلب، لكن تعذر تحديث الإشعارات حالياً','err')}}catch(err){scene.close();msg('submitMsg',err.message);$('submitMsg').scrollIntoView({block:'center'})}finally{requestSubmissionInProgress=false;$('submitBtn').disabled=false;$('submitBtn').classList.remove('is-loading');$('submitBtn').removeAttribute('aria-busy')}});


// Display controls are session-only; no storage of personal information.
$('toggleAccess').addEventListener('click',()=>$('accessPanel').showModal());
$('closeAccess').addEventListener('click',()=>$('accessPanel').close());
$('accessPanel').addEventListener('click',e=>{if(e.target===$('accessPanel'))$('accessPanel').close()});
$('openAccount').addEventListener('click',()=>{$('accessPanel').close();document.querySelector('.nav [data-tab="data"]').click();$('accountCard').scrollIntoView({block:'start'})});
let fontLevel=0;function setFont(){document.documentElement.style.fontSize={'-2':'80%','-1':'85%',1:'100%',2:'112.5%'}[fontLevel]||''}
$('fontLarger').addEventListener('click',()=>{fontLevel=Math.min(2,fontLevel+1);setFont()});$('fontSmaller').addEventListener('click',()=>{fontLevel=Math.max(-2,fontLevel-1);setFont()});$('fontReset').addEventListener('click',()=>{fontLevel=0;setFont()});
$('contrastToggle').addEventListener('click',e=>{document.body.classList.toggle('high-contrast');e.currentTarget.setAttribute('aria-pressed',String(document.body.classList.contains('high-contrast')))});
$('motionToggle').addEventListener('click',e=>{document.body.classList.toggle('reduce-motion');e.currentTarget.setAttribute('aria-pressed',String(document.body.classList.contains('reduce-motion')))});
$('announcementsContent').addEventListener('click',e=>{const b=e.target.closest('[data-more]');if(!b)return;const open=b.previousElementSibling.classList.toggle('is-clamped')===false;b.textContent=open?'عرض أقل':'قراءة المزيد';b.setAttribute('aria-expanded',String(open))});
function readAnnouncements(){const text=[...document.querySelectorAll('#announcementsContent :is(h4,p)')].map(x=>x.textContent.trim()).join('. ')||'لا توجد إعلانات منشورة حالياً';if(!('speechSynthesis'in window)||!('SpeechSynthesisUtterance'in window)){toast('ميزة القراءة الصوتية غير مدعومة في هذا المتصفح','err');return}window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='ar';utterance.rate=.9;window.speechSynthesis.speak(utterance)}
$('readAnnouncements').addEventListener('click',readAnnouncements);
function finishSessionCheck(){document.documentElement.classList.remove('session-checking');$('sessionBoot')?.setAttribute('hidden','');}
function showSessionRetry(){ $('sessionBootTitle').textContent='تعذر الاتصال بالخادم';$('sessionBootText').textContent='احتفظنا بجلسة الدخول. تحقق من اتصال الإنترنت ثم أعد المحاولة.';$('sessionBootSpinner').style.display='none';$('sessionBootRetry').style.display='inline-block'; }
async function restoreSupportSession(){
 let saved='';try{saved=localStorage.getItem(SUPPORT_SESSION_KEY)||''}catch(e){}
 if(!saved){finishSessionCheck();return false;}
 supportSessionToken=saved;loadResidentFund({silent:true});
 try{
  const b=await api('/support/lookup',{});
  verifiedFamily={...b.family,familyId:b.family.fields?.['رقم هوية الأسرة']||'',phone:b.family.fields?.['رقم الجوال']||b.family.members?.[0]?.['رقم الجوال']||''};loadReadNotifications();
  renderFamily(b.family);$('portalGreeting').textContent=b.family.name||'أهلاً وسهلاً بك';
  $('challengeForm').classList.add('hidden');unlockPortal();await ensureWhatsappContact();
  familyNotificationSnapshot=new Map();notificationsInitialized=false;familyRequests=[];portalNotices.length=0;renderNotifications();
  finishSessionCheck();
  startFamilyNotificationLiveUpdates();
  return true;
 }catch(e){
  verifiedFamily=null;
  // Keep the stored token when the failure is a network/server outage. Only clear it when the server explicitly rejects it.
  if(e instanceof TypeError || !navigator.onLine || !e.status || e.status>=500){showSessionRetry();return false;}
  supportSessionToken='';try{localStorage.removeItem(SUPPORT_SESSION_KEY)}catch(err){}
  finishSessionCheck();msg('lookupMsg','انتهت جلسة الدخول. أدخل رقم الهوية للمتابعة.','info');return false;
 }
}
$('sessionBootRetry').addEventListener('click',async()=>{$('sessionBootRetry').style.display='none';$('sessionBootSpinner').style.display='block';$('sessionBootTitle').textContent='جارٍ فتح بوابتك';$('sessionBootText').textContent='لحظات ونجهّز بيانات أسرتك.';await restoreSupportSession()});
loadOfficialAnnouncements();window.addEventListener('online',()=>{loadOfficialAnnouncements();if(document.documentElement.classList.contains('session-checking'))$('sessionBootRetry').click()});window.setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)loadOfficialAnnouncements()},60000);
restoreSupportSession();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
