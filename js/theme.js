/* Theme switcher: light / dark, remembered on this device only */
(function(){
 var KEY='abuOreibanTheme',root=document.documentElement,meta=document.querySelector('meta[name="theme-color"]');
 function apply(t,save){
  root.setAttribute('data-theme',t);
  if(meta)meta.setAttribute('content',t==='dark'?'#0a1622':'#0b2440');
  document.querySelectorAll('[data-theme-toggle]').forEach(function(b){
   var d=t==='dark';b.setAttribute('aria-pressed',String(d));
   b.setAttribute('aria-label',d?'تفعيل الوضع النهاري':'تفعيل الوضع الليلي');b.title=d?'الوضع النهاري':'الوضع الليلي';
  });
  if(save){try{localStorage.setItem(KEY,t)}catch(e){}}
 }
 apply(root.getAttribute('data-theme')==='dark'?'dark':'light',false);
 document.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('[data-theme-toggle]');if(!b)return;
  root.classList.add('theme-switching');
  apply(root.getAttribute('data-theme')==='dark'?'light':'dark',true);
  setTimeout(function(){root.classList.remove('theme-switching')},400);
 });
 if(window.matchMedia){var mq=matchMedia('(prefers-color-scheme: dark)');var on=function(ev){var saved;try{saved=localStorage.getItem(KEY)}catch(e){}if(!saved)apply(ev.matches?'dark':'light',false)};mq.addEventListener?mq.addEventListener('change',on):mq.addListener&&mq.addListener(on);}
})();
