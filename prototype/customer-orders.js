/* ================= Customer Orders tab ================= */
Object.assign(S.en,{
 coT:'My pickups', coSub:'Your pickups, kept separate for each profile', coUp:'Upcoming', coDone:'Completed', coCan:'Cancelled',
 st_sched:'Scheduled', st_search:'Finding vendor', st_enroute:'On the way', st_done:'Completed', st_cancel:'Cancelled', coEst:'Est. {p}', coPaid:'{p}',
 ceUpT:'No upcoming pickups', ceUpB:'Book a pickup now or schedule one for later.', ceUpA:'Request pickup', ceDoneT:'No completed pickups yet', ceDoneB:'Pickups that are finished will be listed here.', ceCanT:'No cancelled pickups', ceCanB:'Pickups you cancel will be listed here.',
 coErrT:"We couldn't load your pickups", dTitle:'Pickup details', dWhen:'When', dWhere:'Pickup address', dScrap:'Scrap', dVendor:'Vendor', dEst:'Estimated price', dTotal:'Total', dSub:'Scrap value', dBonus:'New user bonus',
 dChange:'You can change or cancel until 2 hours before the pickup.', dLateT:'Changes are closed', dLateB:'Your vendor is getting ready for this pickup, so it can no longer be changed or cancelled.',
 dPaid:'The vendor paid you directly after weighing.', dReason:'Reason', dMine:'You cancelled this pickup.', dNoFee:'No cancellation fee was charged.',
 dResched:'Reschedule', dCancel:'Cancel pickup', dTrack:'Track pickup', dRate:'Rate vendor', dRated:'You rated this vendor 5 stars.',
 dReschedToast:'Choosing a new time is the next flow.', dTrackToast:'Live tracking is the next flow.', dRateToast:'Rating is the next flow.',
 xT:'Cancel this pickup?', xB:'The vendor will be told. You can book again any time.', xFee:'The vendor is already on the way. A cancellation fee of ₹20 may apply.', xKeep:'Keep pickup', xGo:'Cancel pickup', xDone:'Pickup cancelled.',
 coKg:'{n} kg', coPc:'{n} pc',
 it_paper:'Paper', it_iron:'Iron', it_plastic:'Plastic', it_card:'Cardboard', it_ewaste:'E-waste', it_fplastic:'Factory plastic', it_imetal:'Industrial metal'
});
Object.assign(S.hi,{
 coT:'मेरे पिकअप', coSub:'आपके पिकअप, हर प्रोफ़ाइल के अलग', coUp:'आगामी', coDone:'पूरे हुए', coCan:'रद्द',
 st_sched:'तय समय', st_search:'वेंडर ढूँढ रहे हैं', st_enroute:'रास्ते में', st_done:'पूरा हुआ', st_cancel:'रद्द', coEst:'अनुमानित {p}', coPaid:'{p}',
 ceUpT:'कोई आगामी पिकअप नहीं', ceUpB:'अभी पिकअप बुक करें या बाद के लिए समय तय करें।', ceUpA:'पिकअप बुक करें', ceDoneT:'अभी कोई पूरा पिकअप नहीं', ceDoneB:'पूरे हुए पिकअप यहाँ दिखेंगे।', ceCanT:'कोई रद्द पिकअप नहीं', ceCanB:'आपके रद्द किए पिकअप यहाँ दिखेंगे।',
 coErrT:'आपके पिकअप लोड नहीं हो सके', dTitle:'पिकअप की जानकारी', dWhen:'कब', dWhere:'पिकअप का पता', dScrap:'कबाड़', dVendor:'वेंडर', dEst:'अनुमानित कीमत', dTotal:'कुल', dSub:'कबाड़ की कीमत', dBonus:'नए ग्राहक का बोनस',
 dChange:'पिकअप से 2 घंटे पहले तक आप इसे बदल या रद्द कर सकते हैं।', dLateT:'बदलाव बंद हैं', dLateB:'वेंडर इस पिकअप की तैयारी कर रहा है, इसलिए अब इसे बदला या रद्द नहीं किया जा सकता।',
 dPaid:'तौल के बाद वेंडर ने आपको सीधे भुगतान किया।', dReason:'कारण', dMine:'आपने यह पिकअप रद्द किया।', dNoFee:'कोई रद्द करने का शुल्क नहीं लगा।',
 dResched:'समय बदलें', dCancel:'पिकअप रद्द करें', dTrack:'पिकअप ट्रैक करें', dRate:'वेंडर को रेट करें', dRated:'आपने इस वेंडर को 5 स्टार दिए।',
 dReschedToast:'नया समय चुनना अगला फ़्लो है।', dTrackToast:'लाइव ट्रैकिंग अगला फ़्लो है।', dRateToast:'रेटिंग देना अगला फ़्लो है।',
 xT:'यह पिकअप रद्द करें?', xB:'वेंडर को बता दिया जाएगा। आप कभी भी फिर बुक कर सकते हैं।', xFee:'वेंडर रास्ते में है। ₹20 रद्द शुल्क लग सकता है।', xKeep:'पिकअप रखें', xGo:'पिकअप रद्द करें', xDone:'पिकअप रद्द हो गया।',
 coKg:'{n} किलो', coPc:'{n} पीस',
 it_paper:'कागज़', it_iron:'लोहा', it_plastic:'प्लास्टिक', it_card:'गत्ता', it_ewaste:'ई-वेस्ट', it_fplastic:'फ़ैक्टरी प्लास्टिक', it_imetal:'इंडस्ट्रियल धातु'
});
/* mock API rows. items: [name key, qty, unit, price] */
const CORD={
 household:[
  {id:'u1',seg:'up',st:'sched',when:'Tomorrow, 10:00 AM to 12:00 PM',addr:'14/2, Lajpat Nagar II, New Delhi',items:[['paper',12,'kg',0],['iron',8,'kg',0]],total:640,vendor:''},
  {id:'u2',seg:'up',st:'enroute',when:'Today, about 4:45 PM',addr:'14/2, Lajpat Nagar II, New Delhi',items:[['plastic',10,'kg',0]],total:210,vendor:'Sharma Scrap Traders'},
  {id:'u3',seg:'up',st:'sched',late:true,when:'Today, 5:00 PM to 7:00 PM',addr:'C-9, Saket, New Delhi',items:[['card',10,'kg',0]],total:90,vendor:'Sharma Scrap Traders'},
  {id:'c1',seg:'done',st:'done',when:'10 Nov, 11:15 AM',addr:'14/2, Lajpat Nagar II, New Delhi',items:[['paper',12,'kg',168],['iron',14,'kg',448],['plastic',2,'kg',24]],total:640,bonus:0,vendor:'Sharma Scrap Traders',rated:false},
  {id:'c2',seg:'done',st:'done',when:'2 Nov, 3:40 PM',addr:'C-9, Saket, New Delhi',items:[['plastic',10,'kg',180],['ewaste',1,'pc',30]],total:210,bonus:0,vendor:'Gupta Recyclers',rated:true},
  {id:'x1',seg:'cancel',st:'cancel',when:'28 Oct, 9:00 AM',addr:'14/2, Lajpat Nagar II, New Delhi',items:[['card',10,'kg',0]],total:90,vendor:''}
 ],
 industry:[
  {id:'iu1',seg:'up',st:'sched',when:'Friday, 9:00 AM to 11:00 AM',addr:'Plot 8, Sector 62, Noida',items:[['fplastic',400,'kg',0]],total:8400,vendor:''},
  {id:'ic1',seg:'done',st:'done',when:'6 Nov, 10:30 AM',addr:'Plot 8, Sector 62, Noida',items:[['fplastic',400,'kg',8400]],total:8400,bonus:0,vendor:'Nova Metals',rated:true},
  {id:'ic2',seg:'done',st:'done',when:'22 Oct, 2:00 PM',addr:'Plot 8, Sector 62, Noida',items:[['imetal',550,'kg',22000]],total:22000,bonus:0,vendor:'Nova Metals',rated:true}
 ]
};
const CO={phase:'idle',seg:'up',sel:null,list:'full',sheet:false};
const coList=()=>CO.list==='empty'?[]:(CORD[CH.profile]||CORD.household).filter(o=>o.seg===CO.seg);
const coChip=s=>{const m={sched:['var(--color-info-subtle)','var(--color-info)','calendar'],search:['var(--color-info-subtle)','var(--color-info)','clock'],enroute:['var(--color-warning-subtle)','var(--color-warning)','truck'],done:['var(--color-success-subtle)','var(--color-success)','circle-check'],cancel:['var(--color-danger-subtle)','var(--color-danger-text)','x']}[s];return `<span class="schip" style="background:${m[0]};color:${m[1]}">${ic(m[2],16)}${t('st_'+s)}</span>`};
const coItems=o=>o.items.map(i=>t('it_'+i[0])).join(', ');
const coQty=i=>t(i[2]==='pc'?'coPc':'coKg',{n:i[1]});
const rup=n=>'₹'+n.toLocaleString('en-IN');
const coCard=o=>`<button class="card" style="display:block;width:100%;text-align:left;margin-top:var(--space-3)" data-act="coopen" data-id="${o.id}"><div style="display:flex;justify-content:space-between;align-items:center">${coChip(o.st)}<span class="t-caption muted">${o.when.split(',')[0]}</span></div><div class="t-label-lg" style="margin-top:var(--space-3)">${coItems(o)}</div><div class="t-caption muted">${o.when}</div><div class="t-title" style="margin-top:var(--space-2)${o.st==='cancel'?';color:var(--color-text-muted);text-decoration:line-through':''}">${t(o.seg==='done'?'coPaid':'coEst',{p:rup(o.total)})}</div></button>`;
SC.corders=(o)=>{
 if(o.set)Object.assign(CO,o.set); if(o.prof)CH.profile=o.prof;
 if(CO.sel)return coDetail((CORD[CH.profile]||[]).find(x=>x.id===CO.sel)||CORD.household[0]);
 const ind=CH.profile==='industry';
 const head=`<div class="bar" style="padding-left:var(--space-4)"><div><div class="t-label-lg">${t('coT')}</div><div class="t-caption muted">${t('coSub')}</div></div><span class="chip sel">${ic(ind?'package':'house',16)}${t(ind?'ind':'hh')}</span></div>`;
 const seg=`<div class="seg" role="tablist" style="padding:0 var(--space-4);margin:0 0 var(--space-1)">${[['up','coUp'],['done','coDone'],['cancel','coCan']].map(([k,l])=>`<button class="chip ${CO.seg===k?'sel':''}" role="tab" aria-selected="${CO.seg===k}" data-act="coseg" data-k="${k}">${t(l)}</button>`).join('')}</div>`;
 const shell=b=>`<div class="screen-body">${head}${seg}${b}</div>${cTabs('orders')}`;
 if(CO.phase==='loading')return shell(`<div class="content" aria-busy="true">${'<div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div>'.repeat(3)}</div>`);
 if(CO.phase==='error')return `<div class="screen-body">${head}<div class="content">${msg('error','triangle-alert',t('coErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="coretry"')}</div></div></div>${cTabs('orders')}`;
 const rows=coList();
 if(!rows.length){const k=CO.seg,m={up:['ceUpT','ceUpB','truck'],done:['ceDoneT','ceDoneB','clipboard-list'],cancel:['ceCanT','ceCanB','x']}[k];
  return shell(`<div class="content"><div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic(m[2],32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t(m[0])}</div><p class="t-body muted" style="margin:var(--space-1) 0 ${k==='up'?'var(--space-4)':'0'}">${t(m[1])}</p>${k==='up'?btn(t('ceUpA'),'btn-primary','data-act="coask"'):''}</div></div>`)}
 return shell(`<div class="content" style="padding-top:0"><div style="flex:none">${rows.map(coCard).join('')}</div></div>`);
};
function coDetail(d){
 const sum=`<div class="card" style="margin-top:var(--space-3)">
  <div class="sumrow"><span class="k t-body">${t('dWhen')}</span><span class="v t-body">${d.when}</span></div>
  <div class="sumrow"><span class="k t-body">${t('dWhere')}</span><span class="v t-body">${d.addr}</span></div>
  ${d.vendor?`<div class="sumrow"><span class="k t-body">${t('dVendor')}</span><span class="v t-label">${d.vendor}</span></div>`:''}</div>`;
 let body='',foot='';
 if(d.seg==='done'){
  const sub=d.items.reduce((a,i)=>a+i[3],0);
  body=`<div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('dScrap')}</div>${d.items.map(i=>`<div class="sumrow"><span class="k t-body" style="color:var(--color-text)">${t('it_'+i[0])} <span class="muted">· ${coQty(i)}</span></span><span class="v t-body">${rup(i[3])}</span></div>`).join('')}
   ${d.bonus?`<div class="sumrow"><span class="k t-body">${t('dBonus')}</span><span class="v t-body">+${rup(d.bonus)}</span></div>`:''}
   <div class="sec" style="margin-top:var(--space-3);padding-top:var(--space-3)"><div class="sumrow"><span class="t-label-lg">${t('dTotal')}</span><span class="t-title">${rup(sub+(d.bonus||0))}</span></div></div></div>
   <div style="margin-top:var(--space-3)">${msg('info','info','',t('dPaid')).replace('<div class="mt"></div>','')}</div>
   ${d.rated?`<p class="t-caption muted" style="margin-top:var(--space-3);display:flex;align-items:center;gap:var(--space-1)">${ic('star',16)}${t('dRated')}</p>`:''}`;
  foot=d.rated?'':btn(`${ic('star',20)}${t('dRate')}`,'btn-primary','data-act="codrate"');
 } else if(d.seg==='cancel'){
  body=`<div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('dScrap')}</div>${d.items.map(i=>`<div class="sumrow"><span class="k t-body" style="color:var(--color-text)">${t('it_'+i[0])}</span><span class="v t-body muted">~${coQty(i)}</span></div>`).join('')}</div>
   <div style="margin-top:var(--space-3)">${msg('warning','x',t('st_cancel'),`${t('dMine')} ${t('dNoFee')}`)}</div>`;
 } else {
  body=`<div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('dScrap')}</div>${d.items.map(i=>`<div class="sumrow"><span class="k t-body" style="color:var(--color-text)">${t('it_'+i[0])}</span><span class="v t-body muted">~${coQty(i)}</span></div>`).join('')}<div class="sumrow"><span class="k t-body">${t('dEst')}</span><span class="v t-title">${rup(d.total)}</span></div></div>
   <div style="margin-top:var(--space-3)">${d.late?msg('warning','clock',t('dLateT'),t('dLateB')):msg('info','info','',t('dChange')).replace('<div class="mt"></div>','')}</div>`;
  if(d.st==='enroute')foot=btn(`${ic('truck',20)}${t('dTrack')}`,'btn-primary','data-act="cotrack"')+`<div style="display:flex;justify-content:center"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="cocancel">${t('dCancel')}</button></div>`;
  else if(!d.late)foot=btn(`${ic('calendar',20)}${t('dResched')}`,'btn-primary','data-act="coresched"')+`<div style="display:flex;justify-content:center"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="cocancel">${t('dCancel')}</button></div>`;
 }
 const sheet=CO.sheet?`<div class="scrimmed" style="justify-content:flex-end;gap:0;align-items:stretch"><div class="sheet" style="color:var(--color-text)" role="dialog" aria-modal="true" aria-label="${t('xT')}"><div class="handle"></div><div class="t-title">${t('xT')}</div><p class="t-body muted" style="margin:var(--space-2) 0 var(--space-3)">${t('xB')}</p>${d.st==='enroute'?msg('warning','triangle-alert','',t('xFee')).replace('<div class="mt"></div>','')+'<div style="height:var(--space-3)"></div>':''}${btn(t('xKeep'),'btn-primary','data-act="cokeep"')}<div style="display:flex;justify-content:center;margin-top:var(--space-1)"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="cogo">${t('xGo')}</button></div></div></div>`:'';
 return `<div class="screen-body"><div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="coback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('dTitle')}</span></div></div>
 <div class="content"><div style="flex:none">${coChip(d.st)}${sum}${body}</div></div>${foot?`<div class="footer">${foot}</div>`:''}</div>${sheet}`;
}
MAP.corders=['corders'];
GROUPS.push(['Customer Orders',[
 ['corders','Loading',{set:{phase:'loading',seg:'up',sel:null,list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Upcoming list',{set:{phase:'idle',seg:'up',sel:null,list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Completed list',{set:{phase:'idle',seg:'done',sel:null,list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Cancelled list',{set:{phase:'idle',seg:'cancel',sel:null,list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','No upcoming (empty)',{set:{phase:'idle',seg:'up',sel:null,list:'empty',sheet:false},prof:'household',hold:true}],
 ['corders','Industry list',{set:{phase:'idle',seg:'up',sel:null,list:'full',sheet:false},prof:'industry',hold:true}],
 ['corders','Detail: scheduled',{set:{phase:'idle',sel:'u1',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Detail: scheduled, too late',{set:{phase:'idle',sel:'u3',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Detail: vendor on the way',{set:{phase:'idle',sel:'u2',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Cancel confirm (fee warning)',{set:{phase:'idle',sel:'u2',list:'full',sheet:true},prof:'household',hold:true}],
 ['corders','Detail: completed, unrated',{set:{phase:'idle',sel:'c1',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Detail: completed, rated',{set:{phase:'idle',sel:'c2',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Detail: cancelled',{set:{phase:'idle',sel:'x1',list:'full',sheet:false},prof:'household',hold:true}],
 ['corders','Error',{set:{phase:'error',sel:null,sheet:false},prof:'household',hold:true}]
]]);
const afterO=after;
after=function(name,o){ afterO(name,o); if(name==='corders'&&CO.phase==='loading'&&!o.hold) later(()=>{CO.phase='idle';CO.sel=null;go('corders',{hold:true})},1200); };
const cTabGo0=cTabGo;
cTabGo=id=>{ if(id==='orders')go('corders',{set:{phase:'loading',seg:'up',sel:null,sheet:false,list:'full'}}); else cTabGo0(id) };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='chome'&&act==='call'){ e.stopImmediatePropagation(); cTabGo('orders'); return }
},true);
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='corders')return; const act=a.dataset.act;
 if(act==='ctab'&&!a.classList.contains('on'))cTabGo(a.dataset.t);
 if(act==='coseg'){CO.seg=a.dataset.k;go('corders',{hold:true})}
 if(act==='coopen'){CO.sel=a.dataset.id;go('corders',{hold:true})}
 if(act==='coback'){CO.sel=null;CO.sheet=false;go('corders',{hold:true})}
 if(act==='coretry'){CO.phase='loading';go('corders',{})}
 if(act==='coask')toast(t('hCtaToast'));
 if(act==='coresched')toast(t('dReschedToast'));
 if(act==='cotrack')toast(t('dTrackToast'));
 if(act==='codrate')toast(t('dRateToast'));
 if(act==='cocancel'){CO.sheet=true;go('corders',{hold:true})}
 if(act==='cokeep'){CO.sheet=false;go('corders',{hold:true})}
 if(act==='cogo'){ const d=CORD[CH.profile].find(x=>x.id===CO.sel); if(d){d.seg='cancel';d.st='cancel';d.vendor=''} CO.sheet=false;CO.sel=null;CO.seg='cancel';go('corders',{hold:true});toast(t('xDone')) }
});
