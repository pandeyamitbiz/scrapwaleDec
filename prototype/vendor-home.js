
/* ================= Vendor Home ================= */
Object.assign(S.en,{
 greet:'Hello, {n}', bell:'Notifications',
 hOn:"You're online", hOff:"You're offline", hOnS:'Getting requests within 5 km', hOffS:'You will not get pickup requests', hPlan:'Monthly plan · renews 12 Dec',
 sTrialT:'Free trial ends in 12 days', sTrialB:'Choose a plan to keep getting requests.', sTrialA:'Choose plan',
 sGraceT:'Your plan has ended', sGraceB:'You can still get requests for 3 more days. Renew to stay online.', sGraceA:'Renew',
 sExpT:'Your plan has ended', sExpB:'Renew to go online and get pickup requests.',
 goOn:'Go online', renewBtn:'Renew plan', renewT:'Plans are in the Account flow.',
 eOffT:'Go online to get requests', eOffB:'Customers within 5 km of {s} can ask you for pickups once you are online.',
 eWaitT:'Waiting for requests', eWaitB:"We'll alert you the moment a customer within 5 km asks for a pickup.",
 eExp:'That request ran out of time and went to the next vendor.', eExpT:'Request expired',
 oNew:'New pickup request', oResp:'Respond in', oEst:'Est. ₹420', oNote:'Final price is set after weighing.', oDist:'1.2 km away', oArea:'Lajpat Nagar, New Delhi',
 oPriv:'Full address shows after you accept.', oItems:'Paper ~12 kg, Iron ~8 kg', accept:'Accept pickup', decline:'Decline', declined:"Declined. We'll offer it to the next vendor.",
 aTitle:'Active pickup', aChip:'Accepted', aName:'Priya Sharma', aAddr:'14/2, Lajpat Nagar II, New Delhi 110024', aInfo:'Full address and number are visible now that you accepted.',
 aStart:'Start trip', aCall:'Call customer', aNext:'Trip and tracking are the next flow.', calling:'Calling Priya…',
 tToday:'Today', tP:'Pickups', tB:'Bought', tR:'Rating',
 tHome:'Home', tRates:'Rates', tOrders:'Orders', tAcct:'Account', tabSoon:'This tab is built in the next step.', hErrT:"We couldn't load Home"
});
Object.assign(S.hi,{
 greet:'नमस्ते, {n}', bell:'नोटिफ़िकेशन',
 hOn:'आप ऑनलाइन हैं', hOff:'आप ऑफ़लाइन हैं', hOnS:'5 किमी के भीतर रिक्वेस्ट मिल रही हैं', hOffS:'आपको पिकअप रिक्वेस्ट नहीं मिलेंगी', hPlan:'मासिक प्लान · 12 दिसंबर को रिन्यू',
 sTrialT:'फ़्री ट्रायल 12 दिन में खत्म होगा', sTrialB:'रिक्वेस्ट पाते रहने के लिए प्लान चुनें।', sTrialA:'प्लान चुनें',
 sGraceT:'आपका प्लान खत्म हो गया', sGraceB:'आप 3 दिन और रिक्वेस्ट पा सकते हैं। ऑनलाइन रहने के लिए रिन्यू करें।', sGraceA:'रिन्यू करें',
 sExpT:'आपका प्लान खत्म हो गया', sExpB:'ऑनलाइन होने और पिकअप रिक्वेस्ट पाने के लिए रिन्यू करें।',
 goOn:'ऑनलाइन हों', renewBtn:'प्लान रिन्यू करें', renewT:'प्लान अकाउंट फ़्लो में हैं।',
 eOffT:'रिक्वेस्ट पाने के लिए ऑनलाइन हों', eOffB:'ऑनलाइन होते ही {s} से 5 किमी के भीतर के ग्राहक आपसे पिकअप माँग सकते हैं।',
 eWaitT:'रिक्वेस्ट का इंतज़ार', eWaitB:'5 किमी के भीतर कोई ग्राहक पिकअप माँगेगा, तो हम तुरंत बताएँगे।',
 eExp:'उस रिक्वेस्ट का समय खत्म हो गया और वह अगले वेंडर के पास चली गई।', eExpT:'रिक्वेस्ट का समय खत्म',
 oNew:'नया पिकअप रिक्वेस्ट', oResp:'जवाब दें', oEst:'अनुमानित ₹420', oNote:'अंतिम कीमत तौल के बाद तय होगी।', oDist:'1.2 किमी दूर', oArea:'लाजपत नगर, नई दिल्ली',
 oPriv:'पूरा पता स्वीकार करने के बाद दिखेगा।', oItems:'कागज़ ~12 किलो, लोहा ~8 किलो', accept:'पिकअप स्वीकार करें', decline:'मना करें', declined:'मना किया। हम इसे अगले वेंडर को देंगे।',
 aTitle:'चालू पिकअप', aChip:'स्वीकार किया', aName:'प्रिया शर्मा', aAddr:'14/2, लाजपत नगर II, नई दिल्ली 110024', aInfo:'आपने स्वीकार किया है, इसलिए पूरा पता और नंबर अब दिख रहे हैं।',
 aStart:'यात्रा शुरू करें', aCall:'ग्राहक को कॉल करें', aNext:'यात्रा और ट्रैकिंग अगला फ़्लो है।', calling:'प्रिया को कॉल हो रहा है…',
 tToday:'आज', tP:'पिकअप', tB:'खरीदा', tR:'रेटिंग',
 tHome:'होम', tRates:'रेट', tOrders:'ऑर्डर', tAcct:'अकाउंट', tabSoon:'यह टैब अगले चरण में बनेगा।', hErrT:'होम लोड नहीं हो सका'
});
let tabGo=id=>{ if(id==='home')go('home',{hold:true}); else if(id==='rates')go('rates',{set:{phase:'loading'}}); else if(id==='orders')go('orders',{set:{phase:'loading'}}); else toast(t('tabSoon')); };
const HS={online:false,sub:'active',phase:'idle',left:45};
const mmss=n=>'0:'+String(n).padStart(2,'0');
const tabbar=(c='home')=>`<nav class="tabs" aria-label="Main">${[['house','tHome','home'],['indian-rupee','tRates','rates'],['clipboard-list','tOrders','orders'],['user','tAcct','acct']].map(([i,k,id])=>{const on=id===c;return `<button class="tab ${on?'on':''}" ${on?'aria-current="page"':''} data-act="tab" data-t="${id}">${ic(i,24)}<span class="t-caption">${t(k)}</span></button>`}).join('')}</nav>`;
const subMsg=()=>{ const s=HS.sub; if(s==='trial')return msg('info','info',t('sTrialT'),t('sTrialB'),`<button class="btn btn-text" style="height:var(--space-10);padding:0;margin-top:var(--space-1)" data-act="sub">${t('sTrialA')}</button>`);
 if(s==='grace')return msg('warning','triangle-alert',t('sGraceT'),t('sGraceB'),`<button class="btn btn-text" style="height:var(--space-10);padding:0;margin-top:var(--space-1)" data-act="sub">${t('sGraceA')}</button>`);
 if(s==='expired')return msg('error','circle-alert',t('sExpT'),t('sExpB')); return ''; };
const homeShell=(inner)=>`<div class="screen-body">${inner}</div>${tabbar()}`;
const stats=()=>`<div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('tToday')}</div><div class="stats">
 <div><div class="t-title">3</div><div class="t-caption muted">${t('tP')}</div></div>
 <div><div class="t-title">₹1,240</div><div class="t-caption muted">${t('tB')}</div></div>
 <div><div class="t-title" style="display:flex;align-items:center;gap:var(--space-1)">4.6${ic('star',16)}</div><div class="t-caption muted">${t('tR')}</div></div></div></div>`;
const tog=(on,dis)=>`<button class="tog ${on?'on':''}" role="switch" aria-checked="${on}" aria-label="${t(on?'hOn':'hOff')}" data-act="goon" ${dis?'disabled':''}><span>${ic('check',16)}</span></button>`;

SC.home=(o)=>{
 if(!V.shop)sample(); if(o.set)Object.assign(HS,o.set);
 const first=(V.owner||'Rajesh').split(' ')[0], on=HS.online, blocked=HS.sub==='expired';
 const head=`<div class="bar" style="padding-left:var(--space-4)"><div><div class="t-label-lg">${t('greet',{n:first})}</div><div class="t-caption muted">${V.shop}</div></div><button class="icon-btn" data-act="bell" aria-label="${t('bell')}">${ic('bell')}</button></div>`;
 if(HS.phase==='loading') return homeShell(`${head}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div><div class="sk" style="height:calc(var(--space-16)*3);margin-top:var(--space-3)"></div><div class="sk" style="height:var(--space-16);margin-top:var(--space-3)"></div></div>`);
 if(HS.phase==='error') return homeShell(`${head}<div class="content">${msg('error','triangle-alert',t('hErrT'),t('errB'))}<div style="margin-top:var(--space-4)">${btn(t('retry'),'btn-primary','data-act="hretry"')}</div></div>`);
 const status=`<div class="card"><div class="row" style="min-height:var(--space-12)"><div class="grow"><div class="t-label-lg" style="${on?'color:var(--color-primary)':''}">${t(on?'hOn':'hOff')}</div><div class="t-caption muted">${t(on?'hOnS':'hOffS')}</div></div>${tog(on,blocked)}</div>${HS.sub==='active'?`<div class="t-caption muted" style="margin-top:var(--space-1)">${t('hPlan')}</div>`:''}</div>`;
 let main='';
 if(HS.phase==='offer'&&on){
  main=`<div class="card" style="margin-top:var(--space-3)" role="group" aria-label="${t('oNew')}">
   <div style="display:flex;justify-content:space-between;align-items:center"><span class="t-label">${t('oNew')}</span><span class="chip">${ic('house',16)}${t('hh')}</span></div>
   <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:var(--space-3)"><div><div class="t-caption muted">${t('oResp')}</div><div class="t-display" id="cd" style="color:var(--color-warning)">${mmss(HS.left)}</div></div><div style="text-align:right"><div class="t-display">${t('oEst')}</div><div class="t-caption muted">${t('oNote')}</div></div></div>
   <div class="prog" style="margin:var(--space-2) 0 var(--space-4)"><span id="cdbar" style="width:${HS.left/45*100}%;background:var(--color-warning)"></span></div>
   <div class="row" style="align-items:flex-start;min-height:0"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-body"><b style="font-weight:500">${t('oDist')}</b> · ${t('oArea')}</div><div class="t-caption muted">${t('oPriv')}</div></div></div>
   <div class="row" style="min-height:var(--space-10)"><div class="tile">${ic('package',16)}</div><div class="t-body">${t('oItems')}</div></div>
   <div style="margin-top:var(--space-3)">${btn(t('accept'),'btn-primary','data-act="accept"')}</div><div style="display:flex;justify-content:center;margin-top:var(--space-1)">${btn(t('decline'),'btn-text','data-act="decline"')}</div></div>`;
 } else if(HS.phase==='active'){
  main=`<div class="card" style="margin-top:var(--space-3)"><div style="display:flex;justify-content:space-between;align-items:center"><span class="t-title">${t('aTitle')}</span><span class="schip" style="background:var(--color-info-subtle);color:var(--color-info)">${ic('check',16)}${t('aChip')}</span></div>
   <div class="t-title" style="margin-top:var(--space-3)">${t('oEst')}</div><div class="t-caption muted">${t('oNote')}</div>
   <div class="row" style="align-items:flex-start;margin-top:var(--space-2);min-height:0"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-label">${t('aName')}</div><div class="t-body">${t('aAddr')}</div></div></div>
   <div style="margin-top:var(--space-3)">${msg('info','info','',t('aInfo')).replace('<div class="mt"></div>','')}</div>
   <div style="margin-top:var(--space-3)">${btn(`${ic('truck',20)}${t('aStart')}`,'btn-primary','data-act="trip"')}</div><div style="display:flex;justify-content:center;margin-top:var(--space-1)">${btn(`${ic('phone',20)}${t('aCall')}`,'btn-text','data-act="call"')}</div></div>`;
 } else if(!on){
  main=`<div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('truck',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('eOffT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 var(--space-4)">${t('eOffB',{s:V.shop})}</p>${blocked?btn(t('renewBtn'),'btn-primary','data-act="sub"'):btn(t('goOn'),'btn-primary','data-act="goon"')}</div>`;
 } else {
  main=`${HS.phase==='expired'?`<div style="margin-top:var(--space-3)">${msg('warning','clock',t('eExpT'),t('eExp'))}</div>`:''}<div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-primary-subtle);color:var(--color-primary)">${ic('clock',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('eWaitT')}</div><p class="t-body muted" style="margin-top:var(--space-1)">${t('eWaitB')}</p></div>`;
 }
 return homeShell(`${head}<div class="content">${status}${subMsg()?`<div style="margin-top:var(--space-3)">${subMsg()}</div>`:''}${main}${stats()}</div>`);
};
MAP.home=['home'];

GROUPS.push(['Home',[
 ['home','Loading',{set:{phase:'loading',online:false,sub:'active'},hold:true}],
 ['home','Offline',{set:{phase:'idle',online:false,sub:'active'},hold:true}],
 ['home','Online, waiting',{set:{phase:'idle',online:true,sub:'active'},hold:true}],
 ['home','New request (countdown)',{set:{phase:'offer',online:true,sub:'active',left:45},hold:true}],
 ['home','Request expired',{set:{phase:'expired',online:true,sub:'active'},hold:true}],
 ['home','Pickup accepted',{set:{phase:'active',online:true,sub:'active'},hold:true}],
 ['home','Free trial banner',{set:{phase:'idle',online:true,sub:'trial'},hold:true}],
 ['home','Plan ended, grace',{set:{phase:'idle',online:true,sub:'grace'},hold:true}],
 ['home','Plan ended, offline',{set:{phase:'idle',online:false,sub:'expired'},hold:true}],
 ['home','Error',{set:{phase:'error',online:false,sub:'active'},hold:true}]
]]);

const after3=after;
after=function(name,o){
 after3(name,o);
 if(name!=='home')return;
 if(HS.phase==='loading'&&!o.hold) later(()=>{HS.phase='idle';go('home',{})},1200);
 if(HS.phase==='idle'&&HS.online&&!o.hold) later(()=>{HS.phase='offer';HS.left=45;go('home',{})},4000);
 if(HS.phase==='offer'&&HS.online){
  timers.push(setInterval(()=>{ HS.left--; const c=document.getElementById('cd'); if(HS.left<=0){clearTimers();HS.phase='expired';go('home',{hold:true});return} if(c){c.textContent=mmss(HS.left);document.getElementById('cdbar').style.width=HS.left/45*100+'%'} },1000));
 }
};
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='home')return; const act=a.dataset.act;
 if(act==='goon'){ if(HS.sub==='expired'){toast(t('renewT'));return} HS.online=!HS.online; HS.phase='idle'; go('home',{}) }
 if(act==='accept'){HS.phase='active';go('home',{hold:true})}
 if(act==='decline'){HS.phase='idle';go('home',{hold:true});toast(t('declined'))}
 if(act==='sub')toast(t('renewT'));
 if(act==='tab'&&!a.classList.contains('on'))tabGo(a.dataset.t);
 if(act==='bell')toast(t('bell'));
 if(act==='trip')toast(t('aNext'));
 if(act==='call')toast(t('calling'));
 if(act==='hretry'){HS.phase='loading';go('home',{})}
});
