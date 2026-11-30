/* ================= Vendor Orders tab ================= */
Object.assign(S.en,{
 oT:'My pickups', oSub:'Your accepted and finished pickups', oAct:'Active', oPast:'Past',
 st_accepted:'Accepted', st_ontheway:'On the way', st_done:'Completed', st_cancel:'Cancelled',
 oEstL:'Est. {p}', oFinL:'Paid {p}', oCancelNote:'Cancelled by customer',
 oeAT:'No active pickups', oeAB:'Accepted pickups show up here. Go online to get new requests.', oeAA:'Go to Home',
 oePT:'No past pickups yet', oePB:'Finished and cancelled pickups will be listed here.',
 oErrT:"We couldn't load your pickups", dBack:'Pickup details',
 dCust:'Customer', dAddr:'Pickup address', dItems:'Scrap', dPrice:'Price', dEst:'Estimated', dFin:'Final, paid by customer', dWhen:'Time',
 dNote:'The customer pays you directly. Final price is set after weighing.', dAreaOnly:'Area only. Full address is kept private.',
 tl1:'Accepted', tl2:'On the way', tl3:'Weighed and paid',
 dStart:'Start trip', dArrive:"I've arrived", dNext:'Trip and weighing are the next flow.', dCall:'Call customer'
});
Object.assign(S.hi,{
 oT:'मेरे पिकअप', oSub:'आपके स्वीकार किए और पूरे हुए पिकअप', oAct:'चालू', oPast:'पुराने',
 st_accepted:'स्वीकार किया', st_ontheway:'रास्ते में', st_done:'पूरा हुआ', st_cancel:'रद्द',
 oEstL:'अनुमानित {p}', oFinL:'भुगतान {p}', oCancelNote:'ग्राहक ने रद्द किया',
 oeAT:'कोई चालू पिकअप नहीं', oeAB:'स्वीकार किए हुए पिकअप यहाँ दिखेंगे। नई रिक्वेस्ट के लिए ऑनलाइन हों।', oeAA:'होम पर जाएँ',
 oePT:'अभी कोई पुराना पिकअप नहीं', oePB:'पूरे हुए और रद्द पिकअप यहाँ दिखेंगे।',
 oErrT:'आपके पिकअप लोड नहीं हो सके', dBack:'पिकअप की जानकारी',
 dCust:'ग्राहक', dAddr:'पिकअप का पता', dItems:'कबाड़', dPrice:'कीमत', dEst:'अनुमानित', dFin:'अंतिम, ग्राहक ने चुकाया', dWhen:'समय',
 dNote:'ग्राहक आपको सीधे भुगतान करता है। अंतिम कीमत तौल के बाद तय होती है।', dAreaOnly:'सिर्फ़ इलाका। पूरा पता निजी रखा गया है।',
 tl1:'स्वीकार किया', tl2:'रास्ते में', tl3:'तौल और भुगतान',
 dStart:'यात्रा शुरू करें', dArrive:'मैं पहुँच गया', dNext:'यात्रा और तौल अगला फ़्लो हैं।', dCall:'ग्राहक को कॉल करें'
});
/* mock API rows */
const ORD=[
 {id:'o1',n:'Priya Sharma',area:'Lajpat Nagar, New Delhi',addr:'14/2, Lajpat Nagar II, New Delhi 110024',items:'Paper ~12 kg, Iron ~8 kg',p:'₹420',when:'Today, 4:30 PM',st:'accepted',past:false},
 {id:'o2',n:'Amit Verma',area:'Sector 22, Noida',addr:'B-31, Sector 22, Noida 201301',items:'Plastic ~6 kg, E-waste 2 pieces',p:'₹310',when:'Today, 6:00 PM',st:'ontheway',past:false},
 {id:'o3',n:'Meera Joshi',area:'Greater Kailash, New Delhi',addr:'',items:'Paper ~20 kg',p:'₹1,180',when:'10 Nov, 11:15 AM',st:'done',past:true},
 {id:'o4',n:'Sunil Gupta',area:'Sector 62, Noida',addr:'',items:'Iron ~15 kg, Copper ~1 kg',p:'₹640',when:'9 Nov, 3:40 PM',st:'done',past:true},
 {id:'o5',n:'Rohan Mehta',area:'Saket, New Delhi',addr:'',items:'Cardboard ~10 kg',p:'₹90',when:'8 Nov, 9:00 AM',st:'cancel',past:true}
];
const OS={phase:'idle',tab:'act',sel:null,list:'full'};
const stTone=s=>s==='done'?['var(--color-success-subtle)','var(--color-success)','circle-check']:s==='cancel'?['var(--color-danger-subtle)','var(--color-danger-text)','x']:s==='ontheway'?['var(--color-warning-subtle)','var(--color-warning)','truck']:['var(--color-info-subtle)','var(--color-info)','check'];
const stChip=s=>{const [bg,c,i]=stTone(s);return `<span class="schip" style="background:${bg};color:${c}">${ic(i,16)}${t('st_'+s)}</span>`};
const oShell=(inner)=>`<div class="screen-body">${inner}</div>${tabbar('orders')}`;
const oHead=()=>`<div class="bar" style="padding-left:var(--space-4)"><div><div class="t-label-lg">${t('oT')}</div><div class="t-caption muted">${t('oSub')}</div></div></div>`;
const oRows=()=>{ if(OS.list==='empty')return []; return ORD.filter(o=>o.past===(OS.tab==='past')) };
const oCard=o=>`<button class="card" style="display:block;width:100%;text-align:left;margin-top:var(--space-3)" data-act="oopen" data-id="${o.id}">
 <div style="display:flex;justify-content:space-between;align-items:center">${stChip(o.st)}<span class="t-caption muted">${o.when}</span></div>
 <div class="t-label-lg" style="margin-top:var(--space-3)">${o.n}</div>
 <div class="row" style="min-height:var(--space-8)"><div class="tile">${ic('map-pin',16)}</div><div class="t-body muted">${o.area}</div></div>
 <div class="row" style="min-height:var(--space-8)"><div class="tile">${ic('package',16)}</div><div class="t-body">${o.items}</div></div>
 <div class="t-title" style="margin-top:var(--space-2)${o.st==='cancel'?';color:var(--color-text-muted);text-decoration:line-through':''}">${t(o.st==='done'?'oFinL':'oEstL',{p:o.p})}</div>
 ${o.st==='cancel'?`<div class="t-caption muted">${t('oCancelNote')}</div>`:''}</button>`;
SC.orders=(o)=>{
 if(o.set)Object.assign(OS,o.set);
 if(OS.sel){ const d=ORD.find(x=>x.id===OS.sel); return oDetail(d) }
 const seg=`<div class="seg" role="tablist" style="padding:0 var(--space-4);margin:0 0 var(--space-1)">${[['act','oAct'],['past','oPast']].map(([k,l])=>`<button class="chip ${OS.tab===k?'sel':''}" role="tab" aria-selected="${OS.tab===k}" data-act="otab" data-k="${k}">${t(l)}</button>`).join('')}</div>`;
 if(OS.phase==='loading')return oShell(`${oHead()}${seg}<div class="content" aria-busy="true">${'<div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div>'.repeat(3)}</div>`);
 if(OS.phase==='error')return oShell(`${oHead()}<div class="content">${msg('error','triangle-alert',t('oErrT'),t('errB'))}<div style="margin-top:var(--space-4)">${btn(t('retry'),'btn-primary','data-act="oretry"')}</div></div>`);
 const rows=oRows();
 if(!rows.length){ const act=OS.tab==='act';
  return oShell(`${oHead()}${seg}<div class="content"><div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic(act?'truck':'clipboard-list',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t(act?'oeAT':'oePT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 ${act?'var(--space-4)':'0'}">${t(act?'oeAB':'oePB')}</p>${act?btn(t('oeAA'),'btn-primary','data-act="ohome"'):''}</div></div>`) }
 return oShell(`${oHead()}${seg}<div class="content" style="padding-top:0">${rows.map(oCard).join('')}</div>`);
};
function oDetail(d){
 const live=!d.past, steps=['tl1','tl2','tl3'], at=d.st==='accepted'?0:d.st==='ontheway'?1:d.st==='done'?2:-1;
 const tl=d.st==='cancel'?'':`<div class="card" style="margin-top:var(--space-3)"><ol class="stepn">${steps.map((k,i)=>`<li style="${i<=at?'':'color:var(--color-text-muted)'}"><span class="${i===at?'t-label':'t-body'}">${t(k)}</span></li>`).join('')}</ol></div>`;
 const main=d.st==='accepted'?btn(`${ic('truck',20)}${t('dStart')}`,'btn-primary','data-act="onext"'):d.st==='ontheway'?btn(`${ic('map-pin',20)}${t('dArrive')}`,'btn-primary','data-act="onext"'):'';
 return `<div class="screen-body"><div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="oback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('dBack')}</span></div></div>
 <div class="content"><div style="display:flex;justify-content:space-between;align-items:center">${stChip(d.st)}<span class="t-caption muted">${d.when}</span></div>
 <div class="card" style="margin-top:var(--space-3)">
  <div class="sumrow"><span class="k t-body">${t('dCust')}</span><span class="v t-label">${d.n}</span></div>
  <div class="sumrow"><span class="k t-body">${t('dAddr')}</span><span class="v t-body">${live?d.addr:d.area}</span></div>
  ${live?'':`<div class="t-caption muted" style="text-align:right">${t('dAreaOnly')}</div>`}
  <div class="sumrow"><span class="k t-body">${t('dItems')}</span><span class="v t-body">${d.items}</span></div>
  <div class="sumrow"><span class="k t-body">${t(d.st==='done'?'dFin':'dEst')}</span><span class="v t-title">${d.p}</span></div></div>
 ${tl}
 ${d.st!=='cancel'?`<div style="margin-top:var(--space-3)">${msg('info','info','',t('dNote')).replace('<div class="mt"></div>','')}</div>`:`<div style="margin-top:var(--space-3)">${msg('warning','x',t('st_cancel'),t('oCancelNote'))}</div>`}</div>
 ${main?`<div class="footer">${main}<div style="display:flex;justify-content:center">${btn(`${ic('phone',20)}${t('dCall')}`,'btn-text','data-act="ocall"')}</div></div>`:''}</div>`;
}
MAP.orders=['orders'];
GROUPS.push(['Orders',[
 ['orders','Loading',{set:{phase:'loading',tab:'act',sel:null,list:'full'},hold:true}],
 ['orders','Active list',{set:{phase:'idle',tab:'act',sel:null,list:'full'},hold:true}],
 ['orders','Past list',{set:{phase:'idle',tab:'past',sel:null,list:'full'},hold:true}],
 ['orders','No active pickups (empty)',{set:{phase:'idle',tab:'act',sel:null,list:'empty'},hold:true}],
 ['orders','No past pickups (empty)',{set:{phase:'idle',tab:'past',sel:null,list:'empty'},hold:true}],
 ['orders','Detail: accepted',{set:{phase:'idle',sel:'o1',list:'full'},hold:true}],
 ['orders','Detail: on the way',{set:{phase:'idle',sel:'o2',list:'full'},hold:true}],
 ['orders','Detail: completed',{set:{phase:'idle',sel:'o3',list:'full'},hold:true}],
 ['orders','Detail: cancelled',{set:{phase:'idle',sel:'o5',list:'full'},hold:true}],
 ['orders','Error',{set:{phase:'error',sel:null,list:'full'},hold:true}]
]]);
const after5=after;
after=function(name,o){ after5(name,o); if(name==='orders'&&OS.phase==='loading'&&!o.hold) later(()=>{OS.phase='idle';OS.sel=null;go('orders',{})},1200); };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='orders')return; const act=a.dataset.act;
 if(act==='tab'&&!a.classList.contains('on'))tabGo(a.dataset.t);
 if(act==='otab'){OS.tab=a.dataset.k;go('orders',{hold:true})}
 if(act==='oopen'){OS.sel=a.dataset.id;go('orders',{hold:true})}
 if(act==='oback'){OS.sel=null;go('orders',{hold:true})}
 if(act==='oretry'){OS.phase='loading';go('orders',{})}
 if(act==='ohome')go('home',{hold:true});
 if(act==='onext')toast(t('dNext'));
 if(act==='ocall')toast(t('calling'));
});
