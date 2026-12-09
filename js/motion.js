/* Phase 2 — Motion system. Wraps the existing tab()/unlockPortal() without changing their logic. */
(function(){
 var root=document.documentElement,TABS=['home','data','aid','request','notifications'];
 var mq=window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
 function motionOK(){return !mq.matches&&!document.body.classList.contains('reduce-motion')}
 function byId(id){return document.getElementById(id)}

 /* ---------- Skeleton markup helper (used by loaders) ---------- */
 window.skeletonMarkup=function(label,count,kind){
  var items='';for(var i=0;i<(count||2);i++){
   items+=kind==='row'
    ?'<div class="sk-item"><div class="sk-row"><span class="sk sk-avatar"></span><span class="sk-lines"><span class="sk sk-title"></span><span class="sk sk-line short"></span></span></div></div>'
    :'<div class="sk-item"><span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span></div>';
  }
  return '<div class="sk-group" aria-hidden="true">'+items+'</div><span class="visually-hidden">'+(label||'جارٍ التحميل…')+'</span>';
 };

 /* ---------- Navigation indicator ---------- */
 var nav=document.querySelector('.nav'),indicator=null;
 if(nav){indicator=document.createElement('span');indicator.className='nav-indicator';indicator.setAttribute('aria-hidden','true');nav.insertBefore(indicator,nav.firstChild)}
 function placeIndicator(instant){
  if(!nav||!indicator)return;
  var active=nav.querySelector('button.active');
  if(!active||!active.offsetWidth){nav.classList.remove('has-indicator');return}
  var mobile=window.matchMedia('(max-width:700px)').matches;
  var w=active.offsetWidth,h=active.offsetHeight,x=active.offsetLeft,y=active.offsetTop;
  if(mobile){var iw=Math.min(56,w-8),ih=32;x=x+(w-iw)/2;y=y+6;w=iw;h=ih}
  if(instant||!motionOK())nav.classList.add('ind-instant');
  nav.style.setProperty('--ind-w',w+'px');nav.style.setProperty('--ind-h',h+'px');
  nav.style.setProperty('--ind-x',x+'px');nav.style.setProperty('--ind-y',y+'px');
  nav.classList.add('has-indicator');
  if(nav.classList.contains('ind-instant'))requestAnimationFrame(function(){requestAnimationFrame(function(){nav.classList.remove('ind-instant')})});
 }
 window.addEventListener('resize',function(){placeIndicator(true)});
 if(window.ResizeObserver&&nav)new ResizeObserver(function(){placeIndicator(true)}).observe(nav);
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){placeIndicator(true)});

 /* ---------- Tab transitions ---------- */
 var bar=document.createElement('div');bar.className='page-bar';bar.setAttribute('aria-hidden','true');document.body.appendChild(bar);
 var entering=false;
 function currentTab(){var b=document.querySelector('.nav button.active');return b?b.dataset.tab:null}
 if(typeof window.tab==='function'){
  var originalTab=window.tab;
  window.tab=tab=function(name){
   var prev=currentTab();
   originalTab(name);
   placeIndicator(prev===null);
   var panel=byId('tab-'+name);
   if(!panel||prev===name||entering||!motionOK())return;
   /* Show the new page from its beginning at once: no visible scrolling (the page sets smooth scrolling). */
   var top=panel.getBoundingClientRect().top;
   if(top<0){root.style.scrollBehavior='auto';window.scrollTo(0,window.scrollY+top-12);requestAnimationFrame(function(){root.style.scrollBehavior=''})}
   panel.classList.remove('tab-enter','page-enter');
   void panel.offsetWidth;panel.classList.add('page-enter');
   clearTimeout(panel._pageTimer);panel._pageTimer=setTimeout(function(){panel.classList.remove('page-enter')},500);
   if(bar){bar.classList.remove('run');void bar.offsetWidth;bar.classList.add('run')}
   var btn=nav&&nav.querySelector('button.active');
   if(btn){btn.classList.remove('nav-pop');void btn.offsetWidth;btn.classList.add('nav-pop');setTimeout(function(){btn.classList.remove('nav-pop')},400)}
  };
 }

 /* ---------- Portal entrance after verification / session restore ---------- */
 if(typeof window.unlockPortal==='function'){
  var originalUnlock=window.unlockPortal;
  window.unlockPortal=unlockPortal=function(){
   var animate=motionOK();
   entering=true;
   try{originalUnlock.apply(this,arguments)}finally{entering=false}
   placeIndicator(true);
   if(!animate)return;
   var home=byId('tab-home');
   if(home)Array.prototype.forEach.call(home.children,function(c,i){c.style.setProperty('--i',Math.min(i,6))});
   root.classList.remove('portal-enter');void root.offsetWidth;root.classList.add('portal-enter');
   setTimeout(function(){root.classList.remove('portal-enter')},1500);
  };
 }

 /* ---------- Animated counters + pending shimmer ---------- */
 var COUNTERS=['homeFamilyCount','homeRequestCount','homePendingCount','homeUnreadCount','aidTotal','aidTypes'];
 COUNTERS.forEach(function(id){
  var el=byId(id);if(!el||!window.MutationObserver)return;
  var last=null,writing=false,raf=0,obs;
  function sync(){
   if(writing)return;
   var text=(el.textContent||'').trim();
   var pending=text===''||text==='—'||text==='-';
   el.classList.toggle('is-pending-count',pending);
   clearTimeout(el._pendingTimer);
   if(pending){el._pendingTimer=setTimeout(function(){el.classList.remove('is-pending-count')},12000);return}
   var m=text.match(/^(\D*)(\d{1,6})(\D*)$/);
   if(!m){last=null;return}
   var to=+m[2],from=last===null?0:last;last=to;
   if(from===to||!motionOK())return;
   cancelAnimationFrame(raf);
   var start=performance.now(),dur=Math.min(900,350+Math.abs(to-from)*40);
   (function step(now){
    var t=Math.min(1,(now-start)/dur),e=1-Math.pow(1-t,3),v=Math.round(from+(to-from)*e);
    writing=true;el.textContent=m[1]+v+m[3];obs.takeRecords();writing=false; /* drop our own frame's mutation */
    if(t<1)raf=requestAnimationFrame(step);
   })(start);
  }
  obs=new MutationObserver(sync);obs.observe(el,{childList:true,characterData:true,subtree:true});
  sync();
 });

 placeIndicator(true);
})();
