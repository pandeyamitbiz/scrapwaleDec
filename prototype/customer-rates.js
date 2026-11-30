/* ================= Customer Rates tab ================= */
P.x=P.x||'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>';
Object.assign(S.en,{
 rkT:'Today’s rates', rkCity:'Delhi', rkUpd:'Updated today, 9:00 AM', rkSearch:'Search scrap', rkSearchL:'Search scrap types',
 rkInfoT:'Rates are a guide', rkInfoB:'Final price is set after the vendor weighs your scrap.', rkCta:'Request pickup', rkCtaToast:'Request pickup is the next flow.',
 rkUp:'Up ₹{n}', rkDown:'Down ₹{n}', rkFlat:'No change', rkKg:'/kg', rkPc:'/piece', rkClear:'Clear search',
 rkNoneT:'No match for “{q}”', rkNoneB:'Check the spelling or try a shorter name.', rkClearA:'Clear search',
 rkCityT:'Rates for your city are coming soon', rkCityB:'We are adding new cities. You can still request a pickup and the vendor will quote after weighing.',
 rkErrT:"We couldn't load today's rates", rkRowToast:'Rate details open in the full app.',
 n_paper:'Paper', n_card:'Cardboard', n_plastic:'Plastic', n_iron:'Iron', n_alu:'Aluminium', n_copper:'Copper', n_ewaste:'E-waste', n_glass:'Glass', n_battery:'Batteries',
 n_imetal:'Industrial metal', n_pack:'Packaging waste', n_parts:'Machine parts', n_iplastic:'Factory plastic'
});
Object.assign(S.hi,{
 rkT:'आज के रेट', rkCity:'दिल्ली', rkUpd:'आज अपडेट, सुबह 9:00', rkSearch:'कबाड़ खोजें', rkSearchL:'कबाड़ के प्रकार खोजें',
 rkInfoT:'रेट सिर्फ़ अंदाज़े के लिए हैं', rkInfoB:'अंतिम कीमत वेंडर के कबाड़ तौलने के बाद तय होती है।', rkCta:'पिकअप बुक करें', rkCtaToast:'पिकअप बुक करना अगला फ़्लो है।',
 rkUp:'₹{n} बढ़ा', rkDown:'₹{n} घटा', rkFlat:'कोई बदलाव नहीं', rkKg:'/किलो', rkPc:'/पीस', rkClear:'खोज हटाएँ',
 rkNoneT:'“{q}” नहीं मिला', rkNoneB:'स्पेलिंग जाँचें या छोटा नाम आज़माएँ।', rkClearA:'खोज हटाएँ',
 rkCityT:'आपके शहर के रेट जल्द आ रहे हैं', rkCityB:'हम नए शहर जोड़ रहे हैं। आप फिर भी पिकअप बुक कर सकते हैं, वेंडर तौल के बाद कीमत बताएगा।',
 rkErrT:'आज के रेट लोड नहीं हो सके', rkRowToast:'रेट की जानकारी पूरे ऐप में खुलेगी।',
 n_paper:'कागज़', n_card:'गत्ता', n_plastic:'प्लास्टिक', n_iron:'लोहा', n_alu:'एल्युमिनियम', n_copper:'तांबा', n_ewaste:'ई-वेस्ट', n_glass:'काँच', n_battery:'बैटरी',
 n_imetal:'इंडस्ट्रियल धातु', n_pack:'पैकेजिंग कचरा', n_parts:'मशीन के पुर्ज़े', n_iplastic:'फ़ैक्टरी प्लास्टिक'
});
/* mock API: low, high, change vs yesterday, unit (kg or piece) */
const CRATES={
 household:[['paper',12,16,1,'kg'],['card',7,9,0,'kg'],['plastic',15,20,-1,'kg'],['iron',28,34,2,'kg'],['alu',95,115,0,'kg'],['copper',600,680,15,'kg'],['ewaste',20,30,0,'pc'],['glass',1,3,0,'kg'],['battery',75,95,5,'pc']],
 industry:[['imetal',30,40,2,'kg'],['pack',6,9,0,'kg'],['parts',45,65,-3,'pc'],['iplastic',16,22,0,'kg']]
};
const CR={phase:'idle',q:'',city:'delhi'};
const crChip=d=>d>0?`<span class="delta">${ic('arrow-left',16).replace('<svg','<svg style="transform:rotate(90deg)"')}${t('rkUp',{n:d})}</span>`:d<0?`<span class="delta flat">${ic('arrow-left',16).replace('<svg','<svg style="transform:rotate(-90deg)"')}${t('rkDown',{n:-d})}</span>`:`<span class="delta flat">${t('rkFlat')}</span>`;
const crList=()=>{
 const q=CR.q.trim().toLowerCase(); const all=CRATES[CH.profile]||CRATES.household;
 const rows=all.filter(r=>!q||t('n_'+r[0]).toLowerCase().includes(q));
 if(!rows.length)return `<div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('search',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rkNoneT',{q:CR.q.trim()})}</div><p class="t-body muted" style="margin:var(--space-1) 0 var(--space-4)">${t('rkNoneB')}</p>${btn(t('rkClearA'),'btn-secondary','data-act="rkclear"')}</div>`;
 return rows.map(([k,lo,hi,d,u])=>`<button class="row" style="width:100%;text-align:left;min-height:var(--space-12);padding:var(--space-2) 0;border-bottom:1px solid var(--color-border)" data-act="rkrow"><div class="tile">${ic('package',16)}</div><div class="grow"><div class="t-label">${t('n_'+k)}</div><div class="t-body muted">₹${lo}–${hi} ${t(u==='pc'?'rkPc':'rkKg')}</div></div>${crChip(d)}</button>`).join('');
};
SC.crates=(o)=>{
 if(o.set)Object.assign(CR,o.set); if(o.prof)CH.profile=o.prof; if(o.q!==undefined)CR.q=o.q;
 const ind=CH.profile==='industry';
 const head=`<div class="bar" style="padding-left:var(--space-4)"><div><div class="t-label-lg">${t('rkT')}</div><div class="t-caption muted">${t('rkCity')} · ${t('rkUpd')}</div></div><span class="chip sel">${ic(ind?'package':'house',16)}${t(ind?'ind':'hh')}</span></div>`;
 const shell=b=>`<div class="screen-body">${head}${b}</div>${cTabs('rates')}`;
 if(CR.phase==='loading')return shell(`<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-12)"></div>${'<div class="sk" style="height:var(--space-12);margin-top:var(--space-3)"></div>'.repeat(6)}</div>`);
 if(CR.phase==='error')return shell(`<div class="content">${msg('error','triangle-alert',t('rkErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="rkretry"')}</div></div>`);
 if(CR.city==='none')return shell(`<div class="content"><div class="card empty"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('map-pin',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rkCityT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('rkCityB')}</p></div></div><div class="footer">${btn(t('rkCta'),'btn-primary','data-act="rkcta"')}</div>`);
 return shell(`<div class="content"><div class="input" style="margin-bottom:var(--space-3)"><span class="prefix" style="border-right:0;padding-right:0">${ic('search',20)}</span><input id="rkq" type="search" placeholder="${t('rkSearch')}" aria-label="${t('rkSearchL')}" value="${CR.q.replace(/"/g,'&quot;')}" autocomplete="off"></div>
  <div id="rklist" style="flex:none">${crList()}</div><div style="margin-top:var(--space-4);flex:none">${msg('info','info',t('rkInfoT'),t('rkInfoB'))}</div></div>
  <div class="footer">${btn(t('rkCta'),'btn-primary','data-act="rkcta"')}</div>`);
};
MAP.crates=['crates'];
GROUPS.push(['Customer Rates',[
 ['crates','Loading',{set:{phase:'loading',q:'',city:'delhi'},prof:'household',hold:true}],
 ['crates','Household rates',{set:{phase:'idle',q:'',city:'delhi'},prof:'household',hold:true}],
 ['crates','Industry rates',{set:{phase:'idle',q:'',city:'delhi'},prof:'industry',hold:true}],
 ['crates','Search: no match',{set:{phase:'idle',q:'xyz',city:'delhi'},prof:'household',hold:true}],
 ['crates','City not live (empty)',{set:{phase:'idle',q:'',city:'none'},prof:'household',hold:true}],
 ['crates','Error',{set:{phase:'error',q:'',city:'delhi'},prof:'household',hold:true}]
]]);
const afterR=after;
after=function(name,o){ afterR(name,o); if(name==='crates'&&CR.phase==='loading'&&!o.hold) later(()=>{CR.phase='idle';go('crates',{hold:true})},1200); };
cTabGo=id=>{ if(id==='home')go('chome',{set:{phase:'idle',sheet:false},hold:true}); else if(id==='rates')go('crates',{set:{phase:'loading',q:'',city:'delhi'}}); else toast(t('tabSoon')); };
document.addEventListener('input',e=>{
 if(cur!=='crates'||e.target.id!=='rkq')return; CR.q=e.target.value; document.getElementById('rklist').innerHTML=crList();
});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='crates')return; const act=a.dataset.act;
 if(act==='ctab'&&!a.classList.contains('on'))cTabGo(a.dataset.t);
 if(act==='rkcta')toast(t('rkCtaToast'));
 if(act==='rkrow')toast(t('rkRowToast'));
 if(act==='rkclear'){CR.q='';go('crates',{hold:true})}
 if(act==='rkretry'){CR.phase='loading';go('crates',{})}
});
