/* ================= Customer: Reschedule a pickup ================= */
Object.assign(S.en,{
 rsT:'Change pickup time', rsNow:'Current time', rsNew:'New time', rsDay:'Day', rsSlot:'Time slot', rsFull:'Full', rsLate:'Too soon', rsRule:'You can change the time up to 2 hours before pickup.',
 rsSame:'This is already your pickup time. Choose a different one.', rsNone:'Pick a new time slot to continue.', rsConfirm:'Confirm new time', rsSaving:'Saving',
 rsDone:'Pickup rescheduled.', rsCancel:'Cancel pickup instead', rsErrT:"We couldn't load the time slots", rsFailT:"We couldn't change your pickup time", rsFailB:'Your old time is still safe. Check your internet and try again.',
 rsNote:'The vendor is told about the new time. A vendor may be assigned again.'
});
Object.assign(S.hi,{
 rsT:'पिकअप का समय बदलें', rsNow:'अभी का समय', rsNew:'नया समय', rsDay:'दिन', rsSlot:'समय', rsFull:'भरा हुआ', rsLate:'बहुत जल्दी', rsRule:'आप पिकअप से 2 घंटे पहले तक समय बदल सकते हैं।',
 rsSame:'यही आपका पिकअप समय है। कोई दूसरा समय चुनें।', rsNone:'आगे बढ़ने के लिए नया समय चुनें।', rsConfirm:'नया समय पक्का करें', rsSaving:'सेव हो रहा है',
 rsDone:'पिकअप का समय बदल गया।', rsCancel:'इसके बजाय पिकअप रद्द करें', rsErrT:'समय के विकल्प लोड नहीं हो सके', rsFailT:'पिकअप का समय नहीं बदल सका', rsFailB:'आपका पुराना समय सुरक्षित है। इंटरनेट जाँचें और फिर कोशिश करें।',
 rsNote:'वेंडर को नए समय की सूचना दी जाती है। नया वेंडर तय हो सकता है।'
});
const RS={phase:'idle',oid:'u1',day:-1,slot:-1,err:'',saving:false,fail:false};
const rsOrder=()=>(CORD[CH.profile]||CORD.household).find(x=>x.id===RS.oid)||CORD.household[0];
SC.cresch=(o)=>{
 if(o.set)Object.assign(RS,o.set); if(o.prof)CH.profile=o.prof;
 const d=rsOrder();
 const bar=`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rsback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('rsT')}</span></div></div>`;
 if(RS.phase==='loading')return `<div class="screen-body">${bar}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div><div class="sk" style="height:var(--space-10);margin-top:var(--space-4)"></div><div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div></div></div>`;
 if(RS.phase==='error')return `<div class="screen-body">${bar}<div class="content">${msg('error','triangle-alert',t('rsErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="rsretry"')}</div></div></div>`;
 const full=i=>i===3;
 const days=[0,1,2,3,4].map(i=>`<button class="chip ${RS.day===i?'sel':''}" role="radio" aria-checked="${RS.day===i}" ${full(i)?'aria-disabled="true" style="opacity:.5;cursor:not-allowed"':''} data-act="rsday" data-i="${i}">${RS.day===i?ic('check',16):''}${rpDayL(i)} · ${RDT[i]}${full(i)?` · ${t('rsFull')}`:''}</button>`).join('');
 const slots=[0,1,2,3,4].map(i=>{ const late=RS.day===0&&i<2; return `<button class="chip ${RS.slot===i?'sel':''}" role="radio" aria-checked="${RS.slot===i}" ${late?'aria-disabled="true" style="opacity:.5;cursor:not-allowed"':''} data-act="rsslot" data-i="${i}" data-late="${late?1:0}">${RS.slot===i?ic('check',16):''}${rpSlotL(i)}${late?` · ${t('rsLate')}`:''}</button>`}).join('');
 const em=RS.err==='same'?t('rsSame'):RS.err==='none'?t('rsNone'):'';
 return `<div class="screen-body">${bar}<div class="content"><div style="flex:none">
  <div class="card" style="margin-top:var(--space-3)"><div class="sumrow"><span class="k t-body">${t('rsNow')}</span><span class="v t-label">${d.when}</span></div><div class="sumrow"><span class="k t-body">${t('dWhere')}</span><span class="v t-body">${d.addr}</span></div></div>
  <div class="t-label" style="margin-top:var(--space-4)">${t('rsDay')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup" aria-label="${t('rsDay')}">${days}</div>
  <div class="t-label" style="margin-top:var(--space-4)">${t('rsSlot')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup" aria-label="${t('rsSlot')}">${slots}</div>
  ${em?`<div style="margin-top:var(--space-3)">${fmsg(em)}</div>`:''}
  ${RS.fail?`<div style="margin-top:var(--space-3)">${msg('error','triangle-alert',t('rsFailT'),t('rsFailB'))}</div>`:`<div style="margin-top:var(--space-4)">${msg('info','info','',`${t('rsRule')} ${t('rsNote')}`).replace('<div class="mt"></div>','')}</div>`}</div></div>
  <div class="footer">${btn(t('rsConfirm'),'btn-primary '+(RS.saving?'loading':''),'data-act="rsgo"')}<div style="display:flex;justify-content:center"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="rscancel">${t('rsCancel')}</button></div></div></div>`;
};
MAP.cresch=['cresch'];
const RSJ=(ex)=>({set:{phase:'idle',oid:'u1',day:-1,slot:-1,err:'',saving:false,fail:false,...ex},prof:'household',hold:true});
GROUPS.push(['Customer: Reschedule',[
 ['cresch','Loading slots',RSJ({phase:'loading'})],
 ['cresch','Choose a new time',RSJ({})],
 ['cresch','New time picked',RSJ({day:2,slot:1})],
 ['cresch','Today, early slots closed',RSJ({day:0,slot:-1})],
 ['cresch','Error: nothing picked',RSJ({err:'none'})],
 ['cresch','Error: same as current',RSJ({day:1,slot:0,err:'same'})],
 ['cresch','Saving',RSJ({day:2,slot:1,saving:true})],
 ['cresch','Could not save',RSJ({day:2,slot:1,fail:true})],
 ['cresch','Slots failed to load',RSJ({phase:'error'})]
]]);
const afterR2=after;
after=function(name,o){ afterR2(name,o); if(name==='cresch'&&RS.phase==='loading'&&!o.hold) later(()=>{RS.phase='idle';go('cresch',{hold:true})},800) };
const rsRe=()=>{ const c=document.querySelector('#phone .content'), y=c?c.scrollTop:0; go('cresch',{hold:true}); const n=document.querySelector('#phone .content'); if(n)n.scrollTop=y };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='corders'&&act==='coresched'){ e.stopImmediatePropagation(); RS.oid=CO.sel; RS.phase='loading'; RS.day=-1; RS.slot=-1; RS.err=''; RS.saving=false; RS.fail=false; go('cresch',{}) }
},true);
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='cresch')return; const act=a.dataset.act;
 if(act==='rsback'){ CO.sheet=false; go('corders',{hold:true}) }
 if(act==='rsretry'){ RS.phase='loading'; go('cresch',{}) }
 if(act==='rsday'){ if(a.dataset.i==='3')return; RS.day=+a.dataset.i; if(RS.day===0&&RS.slot<2)RS.slot=-1; RS.err=''; RS.fail=false; rsRe() }
 if(act==='rsslot'){ if(a.dataset.late==='1')return; RS.slot=+a.dataset.i; RS.err=''; RS.fail=false; rsRe() }
 if(act==='rscancel'){ CO.sheet=true; go('corders',{hold:true}) }
 if(act==='rsgo'){
  if(RS.day<0||RS.slot<0){ RS.err='none'; rsRe(); return }
  const d=rsOrder(), txt=`${rpDayFull(RS.day)}, ${rpSlotL(RS.slot)}`;
  if(d.when===txt||(RS.day===1&&RS.slot===0&&/Tomorrow, 10:00/.test(d.when))){ RS.err='same'; rsRe(); return }
  RS.saving=true; RS.err=''; rsRe();
  setTimeout(()=>{ if(cur!=='cresch')return; d.when=txt; d.late=false; RS.saving=false; CO.sheet=false; go('corders',{hold:true}); toast(t('rsDone')) },1100) }
});
