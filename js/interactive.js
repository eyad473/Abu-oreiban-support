/* Phase 3 — Interactive interface. Builds on the existing functions without changing their behaviour. */
(function(){
 var root=document.documentElement;
 function byId(id){return document.getElementById(id)}
 function motionOK(){return !(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)&&!document.body.classList.contains('reduce-motion')}
 function safe(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
 function chain(name,after){var orig=window[name];if(typeof orig!=='function')return;window[name]=function(){var r=orig.apply(this,arguments);try{after.apply(this,arguments)}catch(e){}return r}}

 /* ---------- Non-blocking confirm dialog ---------- */
 window.uiConfirm=function(message,opts){
  opts=opts||{};
  return new Promise(function(resolve){
   var prev=document.activeElement,wrap=document.createElement('div');
   wrap.className='ui-dialog';wrap.setAttribute('role','alertdialog');wrap.setAttribute('aria-modal','true');
   wrap.innerHTML='<div class="ui-dialog-box"><p id="uiDialogMsg"></p><div class="actions"><button type="button" class="btn" data-ok></button><button type="button" class="btn secondary" data-cancel></button></div></div>';
   wrap.setAttribute('aria-labelledby','uiDialogMsg');
   wrap.querySelector('p').textContent=message;
   wrap.querySelector('[data-ok]').textContent=opts.ok||'موافق';
   wrap.querySelector('[data-cancel]').textContent=opts.cancel||'إلغاء';
   function close(v){wrap.classList.remove('open');document.removeEventListener('keydown',onKey,true);setTimeout(function(){wrap.remove();if(prev&&prev.focus)prev.focus()},motionOK()?220:0);resolve(v)}
   function onKey(e){if(e.key==='Escape'){e.preventDefault();close(false)}if(e.key==='Tab'){var f=wrap.querySelectorAll('button'),a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
   wrap.addEventListener('click',function(e){if(e.target===wrap)close(false);if(e.target.closest('[data-ok]'))close(true);if(e.target.closest('[data-cancel]'))close(false)});
   document.addEventListener('keydown',onKey,true);
   document.body.appendChild(wrap);requestAnimationFrame(function(){wrap.classList.add('open');wrap.querySelector('[data-cancel]').focus()});
  });
 };

 /* ---------- Request status track (used inside each request card) ---------- */
 window.requestStepper=function(status){
  var info=typeof statusInfo==='function'?statusInfo(status):{cls:'follow'};
  var steps=['تم الإرسال','قيد المتابعة','تم الرد','مكتمل'],cur=1,cls='',last='مكتمل';
  if(info.cls==='replied')cur=2;
  else if(info.cls==='closed'){cur=3;last=info.label;cls=' is-final'}
  else if(info.cls==='done'){cur=3;cls=' is-final'}
  else if(info.cls==='rejected'){cur=3;last='مرفوض';cls=' is-final is-rejected'}
  steps[3]=last;
  return '<ol class="req-track'+cls+'" aria-label="مراحل الطلب: '+safe(steps[cur])+'">'+steps.map(function(s,i){
   return '<li class="'+(i<cur?'done':i===cur?'current':'')+'"'+(i===cur?' aria-current="step"':'')+'><span class="dot"></span>'+safe(s)+'</li>'}).join('')+'</ol>';
 };
 /* Unread badge pops when the number grows */
 var lastBadge=0;
 chain('renderNotifications',function(){
  var b=byId('navBellCount');if(!b)return;var n=+b.textContent||0;
  if(n>lastBadge&&motionOK()){b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop')}
  lastBadge=n;
 });

 /* ---------- Request form: three steps, validation and local draft ---------- */
 var form=byId('requestForm');
 if(form){
  var step=1,MAX=3,DRAFT_KEY='abuOreibanRequestDraft',DRAFT_TTL=7*864e5;
  var steps=form.querySelectorAll('.req-step'),marks=form.querySelectorAll('.req-progress li');
  var back=byId('reqBack'),next=byId('reqNext'),submit=byId('submitBtn'),typeSel=byId('requestType');
  var tiles=form.querySelectorAll('.req-type');
  var NAMES=['نوع الطلب','التفاصيل','المرفقات والمراجعة'];

  /* عناوين جاهزة ونص مساعد لكل نوع، حتى يصل الطلب واضحًا بأقل كتابة. */
  var GUIDE={
   'استفسار':{ideas:['موعد التوزيع القادم','المساهمة الشهرية','الأوراق المطلوبة'],hint:'اكتب سؤالك، واذكر الخدمة أو التاريخ إن وجد'},
   'شكوى':{ideas:['مشكلة في المياه','النظافة والصرف الصحي','لم أستلم المساعدة'],hint:'ماذا حدث؟ ومتى؟ وأين المكان بالتحديد؟'},
   'اقتراح':{ideas:['تنظيم التوزيع','نشاط للأطفال','نظافة المخيم'],hint:'اشرح فكرتك وكيف تفيد أهالي المخيم'},
   'طلب تحديث بيانات':{ideas:['إضافة مولود جديد','تغيير رقم الجوال','تصحيح تاريخ ميلاد','تحديث الحالة الصحية'],hint:'اشرح الخطأ في البيانات وأي تفاصيل تساعد الإدارة على التحقق'},
   'طلب مساعدة':{ideas:['خيمة أو شادر','علاج أو دواء','أغطية وملابس','حليب أو حفاضات'],hint:'ما الذي تحتاجه الأسرة؟ ولمن؟ وهل الحالة عاجلة؟'},
   'طلب آخر':{ideas:[],hint:'اشرح طلبك بوضوح، واذكر المعلومات التي تساعد الإدارة على متابعته'}
  };
  function syncTiles(){
   tiles.forEach(function(t){var on=t.dataset.type===typeSel.value;t.setAttribute('aria-checked',String(on));t.tabIndex=on?0:-1;
    if(on){form.dataset.kind=t.dataset.kind;byId('reqChosen').innerHTML=t.querySelector('.row-ico').outerHTML+'<b>'+safe(t.dataset.type)+'</b><span>تغيير</span>'}});
   var g=GUIDE[typeSel.value];if(!g)return;
   byId('message').placeholder=g.hint;
   byId('reqIdeas').innerHTML=g.ideas.map(function(i){return '<button type="button" data-idea="'+safe(i)+'">'+safe(i)+'</button>'}).join('');
  }
  byId('reqIdeas').addEventListener('click',function(e){var b=e.target.closest('[data-idea]');if(!b)return;var s=byId('subject');s.value=b.dataset.idea;s.dispatchEvent(new Event('input',{bubbles:true}));check('subject',true);byId('message').focus()});
  function grow(){var m=byId('message');m.style.height='auto';m.style.height=Math.min(m.scrollHeight+3,360)+'px'}
  byId('message').addEventListener('input',grow);
  chain('renderNotifications',function(){
   var n=(typeof familyRequests!=='undefined'?familyRequests:[]).filter(function(r){return ['follow','replied'].indexOf(statusInfo(r.status).cls)>=0}).length,note=byId('reqOpenNote');
   note.hidden=!n;note.querySelector('span').textContent=n===1?'لديك طلب مفتوح، تابعه من هنا':n===2?'لديك طلبان مفتوحان، تابعهما من هنا':'لديك '+n+(n>10?' طلبًا مفتوحًا':' طلبات مفتوحة')+'، تابعها من هنا';
  });
  byId('reqOpenNote').addEventListener('click',function(){document.querySelector('.nav [data-tab="notifications"]').click()});
  marks.forEach(function(m){m.addEventListener('click',function(){if(+m.dataset.step<step)setStep(+m.dataset.step,true)})});
  function setStep(n,focus){
   n=Math.max(1,Math.min(MAX,n));var dir=n>step?'req-step-in':'req-step-back';var changed=n!==step;step=n;
   steps.forEach(function(s){var on=+s.dataset.step===n;s.classList.toggle('hidden',!on);s.classList.remove('req-step-in','req-step-back');if(on&&changed&&motionOK()){void s.offsetWidth;s.classList.add(dir)}});
   marks.forEach(function(m){var k=+m.dataset.step;m.classList.toggle('is-current',k===n);m.classList.toggle('is-done',k<n);if(k===n)m.setAttribute('aria-current','step');else m.removeAttribute('aria-current')});
   form.style.setProperty('--req-progress',(n/MAX*100)+'%');
   back.classList.toggle('hidden',n===1);next.classList.toggle('hidden',n===MAX);submit.classList.toggle('hidden',n!==MAX);
   byId('reqStepStatus').textContent='الخطوة '+n+' من '+MAX+': '+NAMES[n-1];
   if(n===MAX)renderReview();if(n===2)grow();
   if(focus){var cur=form.querySelector('.req-step[data-step="'+n+'"]');var f=n===1?form.querySelector('.req-type[aria-checked="true"]')||tiles[0]:cur.querySelector('input,textarea');if(f)f.focus({preventScroll:true});
    var top=form.getBoundingClientRect().top;if(top<0)window.scrollTo({top:window.scrollY+top-90,behavior:motionOK()?'smooth':'auto'})}
  }
  var RULES={
   subject:function(v){return !v?'اكتب عنواناً مختصراً للطلب.':v.length<3?'العنوان قصير جداً.':''},
   message:function(v){return !v?'اكتب تفاصيل الطلب حتى تتمكن الإدارة من متابعته.':v.length<5?'اكتب تفاصيل أكثر قليلًا.':''},
   requestedChanges:function(v){return typeSel.value==='طلب تحديث بيانات'&&!v?'اكتب البيان الحالي والبيان الصحيح المطلوب.':''}
  };
  function check(id,show){
   var el=byId(id),field=el.closest('.field'),err=RULES[id](el.value.trim()),box=byId(id+'Error');
   if(show){box.textContent=err;field.classList.toggle('is-invalid',!!err);field.classList.toggle('is-valid',!err&&!!el.value.trim());el.setAttribute('aria-invalid',String(!!err))}
   return !err;
  }
  function validateStep(n){
   if(n===1)return !!typeSel.value;
   if(n===2){var ids=['subject','message','requestedChanges'],firstBad=null;
    ids.forEach(function(id){if(!check(id,true)&&!firstBad)firstBad=id});
    if(firstBad){byId(firstBad).focus();return false}
    return true}
   return true;
  }
  ['subject','message','requestedChanges'].forEach(function(id){
   var el=byId(id),touched=false;
   el.addEventListener('blur',function(){if(el.value.trim()){touched=true;check(id,true)}});
   el.addEventListener('input',function(){if(touched||el.closest('.field').classList.contains('is-invalid'))check(id,true);saveDraftSoon()});
  });
  function renderReview(){
   var files=byId('requestFiles'),fileCount=(typeof selectedRequestFiles!=='undefined'&&selectedRequestFiles?selectedRequestFiles.length:(files&&files.files?files.files.length:0));
   var msg=byId('message').value.trim(),chg=byId('requestedChanges').value.trim();
   var rows=[['نوع الطلب',typeSel.value],['العنوان',byId('subject').value.trim()],['التفاصيل',msg.length>220?msg.slice(0,220)+'…':msg]];
   if(typeSel.value==='طلب تحديث بيانات'&&chg)rows.push(['البيانات المطلوب تحديثها',chg]);
   rows.push(['المرفقات',fileCount?fileCount+' ملف':'لا توجد مرفقات']);
   byId('requestReview').innerHTML='<h4>راجع طلبك قبل الإرسال</h4><dl>'+rows.map(function(r){return '<div><dt>'+safe(r[0])+'</dt><dd>'+safe(r[1]||'—')+'</dd></div>'}).join('')+'</dl><button type="button" class="req-edit" data-req-goto="2">تعديل التفاصيل</button>';
  }
  form.addEventListener('click',function(e){var g=e.target.closest('[data-req-goto]');if(g)setStep(+g.dataset.reqGoto,true)});
  var fileInput=byId('requestFiles');if(fileInput)fileInput.addEventListener('change',function(){setTimeout(function(){if(step===MAX)renderReview()},0)});
  var fileList=byId('requestFileList');if(fileList&&window.MutationObserver)new MutationObserver(function(){if(step===MAX)renderReview()}).observe(fileList,{childList:true});

  tiles.forEach(function(t,i){
   t.addEventListener('click',function(){typeSel.value=t.dataset.type;typeSel.dispatchEvent(new Event('change'));syncTiles();saveDraftSoon();next.classList.remove('nudge');void next.offsetWidth;next.classList.add('nudge')}); /* الاختيار لا ينقل الصفحة؛ الانتقال بزر «التالي» فقط */
   t.addEventListener('keydown',function(e){var k=e.key,d=k==='ArrowDown'||k==='ArrowLeft'?1:k==='ArrowUp'||k==='ArrowRight'?-1:0;if(!d)return;e.preventDefault();var n=tiles[(i+d+tiles.length)%tiles.length];typeSel.value=n.dataset.type;typeSel.dispatchEvent(new Event('change'));syncTiles();n.focus()});
  });
  typeSel.addEventListener('change',function(){syncTiles();if(byId('requestedChanges').closest('.field').classList.contains('is-invalid'))check('requestedChanges',true)});
  next.addEventListener('click',function(){if(validateStep(step))setStep(step+1,true)});
  back.addEventListener('click',function(){setStep(step-1,true)});
  /* Runs before the original submit handler: never let an incomplete form through, and Enter moves forward. */
  document.addEventListener('submit',function(e){
   if(e.target!==form)return;
   if(step<MAX){e.preventDefault();e.stopImmediatePropagation();if(validateStep(step))setStep(step+1,true);return}
   if(!validateStep(2)){e.preventDefault();e.stopImmediatePropagation();setStep(2,true)}
  },true);
  form.addEventListener('reset',function(){
   if(!window.__keepRequestDraft)clearDraft();
   setTimeout(function(){['subject','message','requestedChanges'].forEach(function(id){var f=byId(id).closest('.field');f.classList.remove('is-invalid','is-valid');byId(id+'Error').textContent='';byId(id).removeAttribute('aria-invalid')});syncTiles();setStep(1,false)},0);
  });

  /* Draft: kept on this device only, tied to the verified family, cleared on send/logout, expires after 7 days. */
  var draftTimer=0;
  function familyKey(){try{return String((verifiedFamily&&(verifiedFamily.familyId||verifiedFamily.fields&&verifiedFamily.fields['رقم هوية الأسرة']))||'')}catch(e){return ''}}
  function saveDraftSoon(){clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,500)}
  function saveDraft(){
   var fk=familyKey();if(!fk)return;
   var d={f:fk,t:Date.now(),type:typeSel.value,subject:byId('subject').value,message:byId('message').value,changes:byId('requestedChanges').value};
   try{if(!d.subject.trim()&&!d.message.trim()&&!d.changes.trim())localStorage.removeItem(DRAFT_KEY);else localStorage.setItem(DRAFT_KEY,JSON.stringify(d))}catch(e){}
  }
  function clearDraft(){clearTimeout(draftTimer);try{localStorage.removeItem(DRAFT_KEY)}catch(e){}byId('requestDraftNote').classList.add('hidden')}
  function restoreDraft(){
   var d;try{d=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null')}catch(e){d=null}
   if(!d)return;
   if(d.f!==familyKey()||Date.now()-d.t>DRAFT_TTL){clearDraft();return}
   if(byId('subject').value.trim()||byId('message').value.trim())return;
   if(d.type)typeSel.value=d.type;typeSel.dispatchEvent(new Event('change'));
   byId('subject').value=d.subject||'';byId('message').value=d.message||'';byId('requestedChanges').value=d.changes||'';
   byId('message').dispatchEvent(new Event('input'));
   syncTiles();byId('requestDraftNote').classList.remove('hidden');
  }
  byId('discardRequestDraft').addEventListener('click',function(){clearDraft();form.reset();toast&&toast('تم حذف المسودة','ok')});
  var logout=byId('logoutBtn');if(logout)logout.addEventListener('click',clearDraft,true);

  chain('unlockPortal',function(){setTimeout(restoreDraft,0)});
  chain('tab',function(name){
   if(name!=='request')return;
   if(form.dataset.correctionPrepared==='yes'&&step===1){syncTiles();setStep(2,false)}
  });
  syncTiles();setStep(1,false);
 }

 /* ---------- Family card: tilt, glare and flip ---------- */
 var flip=byId('familyCardFlip'),flipBtn=byId('familyCardFlipBtn');
 if(flip){
  var inner=flip.querySelector('.card-flip-inner');
  function setFlipped(on){
   flip.classList.toggle('is-flipped',on);flipBtn.setAttribute('aria-pressed',String(on));
   flip.querySelector('.card-front').setAttribute('aria-hidden',String(on));flip.querySelector('.card-back').setAttribute('aria-hidden',String(!on));
   flipBtn.querySelector('span').textContent=on?'عرض الوجه الأمامي':'اقلب البطاقة';
  }
  flip.addEventListener('click',function(){setFlipped(!flip.classList.contains('is-flipped'))});
  flipBtn.addEventListener('click',function(){setFlipped(!flip.classList.contains('is-flipped'))});
  flip.addEventListener('pointermove',function(e){
   if(e.pointerType==='touch'||!motionOK())return;
   var r=flip.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
   flip.classList.add('is-tilting');
   flip.style.setProperty('--tilt-x',((0.5-y)*10).toFixed(2)+'deg');flip.style.setProperty('--tilt-y',((x-0.5)*12).toFixed(2)+'deg');
   flip.style.setProperty('--glare-x',(x*100).toFixed(1)+'%');flip.style.setProperty('--glare-y',(y*100).toFixed(1)+'%');flip.style.setProperty('--glare','1');
  });
  flip.addEventListener('pointerleave',function(){flip.classList.remove('is-tilting');['--tilt-x','--tilt-y','--glare'].forEach(function(p){flip.style.removeProperty(p)})});
  function fillBack(){
   var f=window.verifiedFamily||(typeof verifiedFamily!=='undefined'?verifiedFamily:null);if(!f)return;
   var fields=f.fields||{},fv=typeof firstValue==='function'?firstValue:function(o,k){return o&&o[k[0]]||''};
   byId('cardBackGovernorate').textContent=fv(fields,['المحافظة الأصلية'])||'—';
   byId('cardBackOriginal').textContent=fv(fields,['حالة السكن الأصلي','حالة المسكن الأصلي','حالة السكن الأصلية'])||'—';
   byId('cardBackCurrent').textContent=fv(fields,['نوع السكن الحالي'])||'—';
   byId('cardBackCount').textContent=byId('digitalFamilyCount').textContent||'—';
  }
  chain('renderFamily',function(){setTimeout(fillBack,0)});
  /* PNG download always uses the front face */
  chain('logout',function(){setFlipped(false)});
 }

 /* ---------- Home: latest aid summary (loaded once, quietly, after the portal opens) ---------- */
 function updateAidSummary(){
  var t=byId('homeLatestAidText');if(!t)return;
  var recs=typeof aidRecords!=='undefined'?aidRecords:[],loaded=typeof aidLoaded!=='undefined'&&aidLoaded;
  if(!loaded){t.textContent='افتح السجل لعرض آخر مساعدة مستلمة.';return}
  if(!recs.length){t.textContent='لا توجد عمليات استلام مسجلة لأسرتك حتى الآن.';return}
  var latest=recs.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))})[0];
  var date=typeof aidDateLabel==='function'?aidDateLabel(latest.date):latest.date;
  var qty=latest.quantity==null?'':' — '+latest.quantity+' '+(latest.unit||'');
  t.textContent=(latest.type||'مساعدة')+qty+' · '+date;
 }
 chain('aidRender',updateAidSummary);
 chain('unlockPortal',function(){
  updateAidSummary();
  var go=function(){if(typeof aidLoaded!=='undefined'&&!aidLoaded&&navigator.onLine&&typeof aidLoad==='function')aidLoad().then(updateAidSummary,updateAidSummary)};
  (window.requestIdleCallback||function(f){setTimeout(f,1500)})(go,{timeout:4000});
 });

 /* ---------- Aid type chips (mirror the type <select>) ---------- */
 var typeFilter=byId('aidTypeFilter'),chips=byId('aidTypeChips');
 if(typeFilter&&chips){
  function buildChips(){
   var opts=[].slice.call(typeFilter.options);
   chips.hidden=opts.length<3;
   chips.innerHTML=opts.map(function(o){return '<button type="button" data-v="'+safe(o.value)+'" aria-pressed="'+(o.value===typeFilter.value)+'">'+safe(o.value?o.textContent:'الكل')+'</button>'}).join('');
  }
  chips.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;typeFilter.value=b.dataset.v;typeFilter.dispatchEvent(new Event('change'));});
  typeFilter.addEventListener('change',function(){chips.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.v===typeFilter.value))})});
  if(window.MutationObserver)new MutationObserver(buildChips).observe(typeFilter,{childList:true});
 }

 /* ---------- Pull to refresh (notifications tab, touch screens) ---------- */
 var panel=byId('tab-notifications'),refresh=byId('refreshNotifications');
 if(panel&&refresh&&'ontouchstart' in window){
  var ptr=document.createElement('div');ptr.className='ptr';ptr.setAttribute('aria-hidden','true');
  ptr.innerHTML='<svg class="pi" viewBox="0 0 24 24" focusable="false"><path d="M12 4v13"/><path d="m6.5 11.5 5.5 5.5 5.5-5.5"/></svg><span>اسحب للتحديث</span>';
  panel.insertBefore(ptr,panel.firstChild);
  var y0=null,dist=0,busy=false,TH=70;
  panel.addEventListener('touchstart',function(e){if(busy||window.scrollY>panel.offsetTop-10||panel.classList.contains('hidden'))return y0=null;y0=e.touches[0].clientY;dist=0},{passive:true});
  panel.addEventListener('touchmove',function(e){
   if(y0===null)return;dist=e.touches[0].clientY-y0;if(dist<=0){ptr.style.height='0';return}
   var h=Math.min(60,dist*0.5);ptr.style.transition='none';ptr.style.height=h+'px';
   var ready=dist>TH;ptr.classList.toggle('ready',ready);ptr.querySelector('span').textContent=ready?'أفلت للتحديث':'اسحب للتحديث';
  },{passive:true});
  panel.addEventListener('touchend',function(){
   if(y0===null)return;y0=null;ptr.style.transition='';
   if(dist>TH&&!refresh.disabled){busy=true;ptr.classList.remove('ready');ptr.classList.add('loading');ptr.style.height='44px';ptr.querySelector('span').textContent='جارٍ التحديث…';
    refresh.click();var done=function(){busy=false;ptr.classList.remove('loading');ptr.style.height='0'};
    var wait=setInterval(function(){if(!refresh.disabled){clearInterval(wait);setTimeout(done,250)}},150);setTimeout(function(){clearInterval(wait);done()},12000);
   }else ptr.style.height='0';
  });
 }
})();
