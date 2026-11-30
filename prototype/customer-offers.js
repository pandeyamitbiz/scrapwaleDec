/* ================= Customer: Coupons and offers + Ratings received ================= */
Object.assign(S.en,{
 cfT:'Coupons and offers', cfSub:'Offers for your {p} profile', cfCode:'Have a code?', cfCodePh:'Enter code', cfApply:'Save code', cfChecking:'Checking',
 cfBad:'This code is not valid. Check it and try again.', cfExp:'This code has expired.', cfDup:'You already saved this code.', cfSaved:'Code saved. Use it when you request a pickup.',
 cfAutoH:'Applied automatically', cfCodeH:'Enter at checkout', cfNubT:'New user bonus', cfNubB:'₹50 extra on your first pickup. It is added for you, no code needed.', cfNubTag:'Not used yet',
 cfBoost:'Earning boost', cfBoostPaper:'Paper booster', cfBoostPaperB:'₹2 extra per kg on paper this week.', cfBoostMetal:'Metal booster', cfBoostMetalB:'₹3 extra per kg on industrial metal this week.',
 cfExtraT:'₹25 extra', cfExtraB:'₹25 extra on your next pickup.', cfFeeT:'Fee discount', cfValid:'Valid till {d}', cfCopy:'Copy code', cfCopied:'Code copied.', cfUse:'Request pickup',
 cfNoneT:'No offers right now', cfNoneB:'New offers will show up here. You can also enter a code above.', cfErrT:"We couldn't load your offers",
 rrT:'Ratings received', rrSub:'What vendors say about your pickups', rrAvg:'Based on {n} pickups', rrBy:'By point', rrRecent:'Recent feedback', rrP1:'Scrap ready on time', rrP2:'Scrap matched what you said', rrP3:'Easy to reach', rrP4:'Polite and respectful', rrP5:'Safe place for pickup',
 rrNoneT:'No ratings yet', rrNoneB:'After your first completed pickup, vendors can rate you. Your score shows here.', rrErrT:"We couldn't load your ratings", rrStars:'{n} out of 5', acRr:'Ratings received', acRrS:'{a} from {n} pickups', acRrNone:'No ratings yet'
});
Object.assign(S.hi,{
 cfT:'कूपन और ऑफ़र', cfSub:'ऑफ़र · प्रोफ़ाइल: {p}', cfCode:'कोड है?', cfCodePh:'कोड लिखें', cfApply:'कोड सेव करें', cfChecking:'जाँच रहे हैं',
 cfBad:'यह कोड सही नहीं है। जाँचकर फिर कोशिश करें।', cfExp:'यह कोड खत्म हो चुका है।', cfDup:'आपने यह कोड पहले ही सेव कर लिया है।', cfSaved:'कोड सेव हो गया। पिकअप बुक करते समय इस्तेमाल करें।',
 cfAutoH:'अपने-आप लगते हैं', cfCodeH:'चेकआउट पर डालें', cfNubT:'नए ग्राहक का बोनस', cfNubB:'पहले पिकअप पर ₹50 ज़्यादा। यह अपने-आप जुड़ता है, कोड नहीं चाहिए।', cfNubTag:'अभी इस्तेमाल नहीं हुआ',
 cfBoost:'कमाई बढ़ाने वाला', cfBoostPaper:'कागज़ बूस्टर', cfBoostPaperB:'इस हफ़्ते कागज़ पर ₹2 प्रति किलो ज़्यादा।', cfBoostMetal:'धातु बूस्टर', cfBoostMetalB:'इस हफ़्ते इंडस्ट्रियल धातु पर ₹3 प्रति किलो ज़्यादा।',
 cfExtraT:'₹25 ज़्यादा', cfExtraB:'आपके अगले पिकअप पर ₹25 ज़्यादा।', cfFeeT:'शुल्क में छूट', cfValid:'{d} तक मान्य', cfCopy:'कोड कॉपी करें', cfCopied:'कोड कॉपी हो गया।', cfUse:'पिकअप बुक करें',
 cfNoneT:'अभी कोई ऑफ़र नहीं', cfNoneB:'नए ऑफ़र यहाँ दिखेंगे। आप ऊपर कोड भी डाल सकते हैं।', cfErrT:'आपके ऑफ़र लोड नहीं हो सके',
 rrT:'मिली रेटिंग', rrSub:'वेंडर आपके पिकअप के बारे में क्या कहते हैं', rrAvg:'{n} पिकअप के आधार पर', rrBy:'हर बात पर', rrRecent:'हाल की राय', rrP1:'कबाड़ समय पर तैयार', rrP2:'कबाड़ वैसा ही निकला जैसा बताया', rrP3:'संपर्क में आसानी', rrP4:'विनम्र और सम्मानजनक', rrP5:'पिकअप की जगह सुरक्षित',
 rrNoneT:'अभी कोई रेटिंग नहीं', rrNoneB:'आपका पहला पिकअप पूरा होने के बाद वेंडर आपको रेटिंग दे सकते हैं। आपका स्कोर यहाँ दिखेगा।', rrErrT:'आपकी रेटिंग लोड नहीं हो सकी', rrStars:'5 में से {n}', acRr:'मिली रेटिंग', acRrS:'{n} पिकअप से {a}', acRrNone:'अभी कोई रेटिंग नहीं'
});
/* mock API: offers relevant to the active profile. type: bonus | boost | code | fee. auto = applied automatically */
const OFFERS={household:[
 {id:'nub',type:'bonus',auto:true,tk:'cfNubT',bk:'cfNubB'},
 {id:'paper',type:'boost',auto:true,tk:'cfBoostPaper',bk:'cfBoostPaperB',exp:'18 Nov'}
],industry:[
 {id:'metal',type:'boost',auto:true,tk:'cfBoostMetal',bk:'cfBoostMetalB',exp:'18 Nov'}
]};
const CF={phase:'idle',list:'full',code:'',cs:'none'};
const cfItems=()=>{ if(CF.list==='empty')return []; const base=(OFFERS[CH.profile]||[]).filter(o=>!(o.type==='bonus'&&!CH.fresh&&CF.list!=='full-bonus')); return [...(CF.saved||[]).filter(s=>s.prof===CH.profile),...base] };
const cpCount=()=>cfItems().length;
const cfCard=o=>`<div class="card" style="margin-top:var(--space-3)"><div style="display:flex;justify-content:space-between;align-items:center;gap:var(--space-2)"><span class="t-label-lg">${t(o.tk)}</span>${o.type==='bonus'?`<span class="schip" style="background:var(--color-success-subtle);color:var(--color-success)">${ic('check',16)}${t('cfNubTag')}</span>`:o.type==='boost'?`<span class="schip" style="background:var(--color-info-subtle);color:var(--color-info)">${ic('star',16)}${t('cfBoost')}</span>`:''}</div><div class="t-body muted" style="margin-top:var(--space-1)">${t(o.bk)}</div>
 ${o.code?`<div style="display:flex;align-items:center;gap:var(--space-2);margin-top:var(--space-2)"><span class="chip sel" style="letter-spacing:.08em">${ic('tag',16)}${o.code}</span><button class="btn btn-text" style="height:var(--space-8);padding:0" data-act="cfcopy">${t('cfCopy')}</button></div>`:''}
 ${o.exp?`<div class="t-caption muted" style="margin-top:var(--space-2)">${t('cfValid',{d:o.exp})}</div>`:''}</div>`;
SC.coffers=(o)=>{
 if(o.set)Object.assign(CF,o.set); if(o.prof)CH.profile=o.prof; if(o.ch)Object.assign(CH,o.ch);
 const bar=`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="cfback" aria-label="${t('bk')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('cfT')}</span></div></div>`;
 if(CF.phase==='loading')return `<div class="screen-body">${bar}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div>${'<div class="sk" style="height:calc(var(--space-16)*1.5);margin-top:var(--space-3)"></div>'.repeat(3)}</div></div>`;
 if(CF.phase==='error')return `<div class="screen-body">${bar}<div class="content">${msg('error','triangle-alert',t('cfErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="cfretry"')}</div></div></div>`;
 const L=cfItems(), A=L.filter(x=>x.auto), C=L.filter(x=>!x.auto), bad=CF.cs==='bad'||CF.cs==='exp'||CF.cs==='dup';
 const field=`<div class="field" style="margin-top:var(--space-3)"><label for="cfcode">${t('cfCode')}</label><div style="display:flex;gap:var(--space-2);align-items:flex-start"><div class="input ${bad?'err':''}" style="flex:1"><span class="prefix" style="border-right:0;padding-right:0">${ic('tag',20)}</span><input id="cfcode" placeholder="${t('cfCodePh')}" autocapitalize="characters" autocomplete="off" value="${CF.code.replace(/"/g,'&quot;')}" ${bad?'aria-invalid="true"':''}></div><button class="btn btn-secondary ${CF.cs==='checking'?'loading':''}" style="width:auto;padding:0 var(--space-4)" data-act="cfapply"><span class="lbl">${t(CF.cs==='checking'?'cfChecking':'cfApply')}</span></button></div>${bad?fmsg(t(CF.cs==='bad'?'cfBad':CF.cs==='exp'?'cfExp':'cfDup')):''}</div>`;
 const sec=(k,arr)=>arr.length?`<div class="t-label muted" style="margin-top:var(--space-5)">${t(k)}</div>${arr.map(cfCard).join('')}`:'';
 const empty=!L.length?`<div class="card empty" style="margin-top:var(--space-4)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('tag',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('cfNoneT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('cfNoneB')}</p></div>`:'';
 return `<div class="screen-body">${bar}<div class="content"><div style="flex:none"><p class="t-body muted">${t('cfSub',{p:t(CH.profile==='industry'?'ind':'hh')})}</p>${field}${sec('cfAutoH',A)}${sec('cfCodeH',C)}${empty}</div></div><div class="footer">${btn(t('cfUse'),'btn-primary','data-act="cfuse"')}</div></div>`;
};
MAP.coffers=['coffers'];
/* mock API: ratings vendors gave this customer (mutual ratings) */
const RATINGS={household:{avg:4.6,n:12,p:[4.8,4.4,4.7,4.9,4.3],rec:[['Sharma Scrap Traders','10 Nov',5,'Scrap was ready and the person was polite.'],['Gupta Recyclers','2 Nov',4,'Easy to find the house.'],['Sharma Scrap Traders','21 Oct',5,'']]},
 industry:{avg:4.4,n:5,p:[4.6,4.2,4.4,4.6,4.2],rec:[['Nova Metals','6 Nov',5,'Loaded and ready. Weight matched.'],['Nova Metals','22 Oct',4,'']]}};
const RR={phase:'idle',list:'full'};
const rrStar=(n,s=16)=>ic('star',s).replace('<svg','<svg fill="currentColor" style="color:var(--color-primary)"');
SC.cratings=(o)=>{
 if(o.set)Object.assign(RR,o.set); if(o.prof)CH.profile=o.prof;
 const bar=`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rrback" aria-label="${t('bk')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('rrT')}</span></div></div>`;
 if(RR.phase==='loading')return `<div class="screen-body">${bar}<div class="content" aria-busy="true"><div class="sk" style="height:calc(var(--space-16)*1.5)"></div><div class="sk" style="height:calc(var(--space-16)*3);margin-top:var(--space-3)"></div></div></div>`;
 if(RR.phase==='error')return `<div class="screen-body">${bar}<div class="content">${msg('error','triangle-alert',t('rrErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="rrretry"')}</div></div></div>`;
 const D=RR.list==='empty'?null:RATINGS[CH.profile];
 if(!D)return `<div class="screen-body">${bar}<div class="content"><div class="card empty" style="margin-top:var(--space-4)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('star',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rrNoneT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('rrNoneB')}</p></div></div></div>`;
 return `<div class="screen-body">${bar}<div class="content"><div style="flex:none"><p class="t-body muted">${t('rrSub')}</p>
  <div class="card" style="margin-top:var(--space-3);text-align:center"><div class="t-display" style="display:flex;align-items:center;justify-content:center;gap:var(--space-2)">${rrStar(0,32)}${D.avg}</div><div class="t-body muted">${t('rrAvg',{n:D.n})}</div></div>
  <div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('rrBy')}</div>${D.p.map((v,i)=>`<div style="padding:var(--space-2) 0"><div class="sumrow" style="padding:0"><span class="t-body">${t('rrP'+(i+1))}</span><span class="t-label">${v}</span></div><div class="prog" style="margin:var(--space-1) 0 0" role="img" aria-label="${t('rrStars',{n:v})}"><span style="width:${v*20}%"></span></div></div>`).join('')}</div>
  <div class="t-label muted" style="margin-top:var(--space-5)">${t('rrRecent')}</div>${D.rec.map(r=>`<div class="card" style="margin-top:var(--space-3)"><div style="display:flex;justify-content:space-between;align-items:center"><span class="t-label">${r[0]}</span><span class="t-caption muted">${r[1]}</span></div><div style="display:flex;gap:2px;margin-top:var(--space-1)" role="img" aria-label="${t('rrStars',{n:r[2]})}">${[1,2,3,4,5].map(n=>n<=r[2]?rrStar(n):ic('star',16)).join('')}</div>${r[3]?`<div class="t-body" style="margin-top:var(--space-2)">${r[3]}</div>`:''}</div>`).join('')}</div></div></div>`;
};
MAP.cratings=['cratings'];
const CFJ=(ex,ch={})=>({set:{phase:'idle',list:'full',code:'',cs:'none',...ex},prof:'household',ch:{fresh:true,...ch},hold:true});
GROUPS.push(['Customer: Coupons and ratings',[
 ['coffers','Coupons: loading',CFJ({phase:'loading'})],
 ['coffers','Coupons: new user, with offers',CFJ({})],
 ['coffers','Coupons: bonus used',CFJ({},{fresh:false})],
 ['coffers','Coupons: Industry',{...CFJ({}),prof:'industry'}],
 ['coffers','Coupons: none (empty)',CFJ({list:'empty'})],
 ['coffers','Coupons: code invalid',CFJ({cs:'bad',code:'HELLO'})],
 ['coffers','Coupons: code expired',CFJ({cs:'exp',code:'OLD10'})],
 ['coffers','Coupons: error',CFJ({phase:'error'})],
 ['cratings','Ratings: Household',{set:{phase:'idle',list:'full'},prof:'household',hold:true}],
 ['cratings','Ratings: Industry',{set:{phase:'idle',list:'full'},prof:'industry',hold:true}],
 ['cratings','Ratings: none yet (empty)',{set:{phase:'idle',list:'empty'},prof:'household',hold:true}],
 ['cratings','Ratings: loading',{set:{phase:'loading'},prof:'household',hold:true}],
 ['cratings','Ratings: error',{set:{phase:'error'},prof:'household',hold:true}]
]]);
const afterF=after;
after=function(name,o){ afterF(name,o);
 if(name==='coffers'&&CF.phase==='loading'&&!o.hold) later(()=>{CF.phase='idle';go('coffers',{hold:true})},900);
 if(name==='cratings'&&RR.phase==='loading'&&!o.hold) later(()=>{RR.phase='idle';go('cratings',{hold:true})},900) };
/* Account: richer coupons screen, plus a Ratings received row */
const cacctO=SC.cacct;
SC.cacct=(o)=>{ let h=cacctO(o); if(AC.view!=='main'||AC.phase!=='idle')return h;
 const D=RR.list==='empty'?null:RATINGS[CH.profile];
 h=h.replace(/(<button class="row"[^>]*data-act="accp">[\s\S]*?<\/button>)/,`$1${acRow('star',t('acRr'),D?t('acRrS',{a:D.avg,n:D.n}):t('acRrNone'),'acrr')}`);
 return h.replace(/\d+( available| उपलब्ध)/,m=>m); };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='cacct'&&act==='accp'){ e.stopImmediatePropagation(); CF.phase='loading'; CF.code=''; CF.cs='none'; CF.list='full'; go('coffers',{}) }
 if(cur==='cacct'&&act==='acrr'){ e.stopImmediatePropagation(); RR.phase='loading'; RR.list='full'; go('cratings',{}) }
},true);
document.addEventListener('input',e=>{ if(cur==='coffers'&&e.target.id==='cfcode'){ CF.code=e.target.value; if(CF.cs==='bad'||CF.cs==='exp'||CF.cs==='dup')CF.cs='none' } });
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='coffers'){
  const re=()=>{ const c=document.querySelector('#phone .content'), y=c?c.scrollTop:0; go('coffers',{hold:true}); const n=document.querySelector('#phone .content'); if(n)n.scrollTop=y };
  if(act==='cfback')go('cacct',{set:{phase:'idle',view:'main'},hold:true});
  if(act==='cfretry'){CF.phase='loading';go('coffers',{})}
  if(act==='cfcopy')toast(t('cfCopied'));
  if(act==='cfuse')rpStart('chome');
  if(act==='cfapply'){ const v=(document.getElementById('cfcode').value||'').trim().toUpperCase(); CF.code=v; if(!v){CF.cs='bad';re();return}
   if((CF.saved||[]).some(s=>s.code===v&&s.prof===CH.profile)){CF.cs='dup';re();return}
   CF.cs='checking'; re();
   setTimeout(()=>{ if(cur!=='coffers')return; if(v==='EXTRA25'&&CH.profile==='household'){ CF.saved=[...(CF.saved||[]),{id:'c'+v,prof:CH.profile,type:'code',auto:false,code:v,tk:'cfExtraT',bk:'cfExtraB',exp:'30 Nov'}]; CF.cs='none'; CF.code=''; re(); toast(t('cfSaved')) } else { CF.cs=v==='OLD10'?'exp':'bad'; re() } },800) }
 }
 if(cur==='cratings'){
  if(act==='rrback')go('cacct',{set:{phase:'idle',view:'main'},hold:true});
  if(act==='rrretry'){RR.phase='loading';go('cratings',{})}
 }
});
