/* ================= Vendor Rates tab ================= */
Object.assign(S.en,{
 rT:'My buying rates', rSub:'Price you pay, per kg or per piece', rInfoT:'You set your own prices', rInfoB:'Customers see your rates before they ask you for a pickup. Update them whenever the market moves.',
 rArea:'Area rates ₹{a}–{b} per {u}', rSave:'Save rates', rSaved:'Rates saved. Customers see them now.', rUpd:'Updated {w}', rNow:'just now', rEarlier:'2 days ago',
 rUp:'Up ₹{n}', rDown:'Down ₹{n}', rFlat:'No change', rEdited:'Edited',
 rErrReq:'Enter a price', rErrMax:'Price looks too high. Check it.', rFix:'Fix the prices marked below to save.',
 rEmptyT:'No scrap types yet', rEmptyB:'Add the scrap you buy, then set a price for each.', rEmptyA:'Add scrap types', rEmptyToast:'Scrap types are managed in Account.',
 rErrT:"We couldn't load your rates", kg:'per kg', uKg:'kg', uPc:'piece'
});
Object.assign(S.hi,{
 rT:'मेरे खरीद रेट', rSub:'आप प्रति किलो या प्रति पीस कितना देते हैं', rInfoT:'कीमत आप खुद तय करते हैं', rInfoB:'पिकअप माँगने से पहले ग्राहक आपके रेट देखते हैं। बाज़ार बदले तो रेट बदल दें।',
 rArea:'इलाके का रेट ₹{a}–{b} प्रति {u}', rSave:'रेट सेव करें', rSaved:'रेट सेव हो गए। ग्राहक अब इन्हें देख सकते हैं।', rUpd:'अपडेट: {w}', rNow:'अभी', rEarlier:'2 दिन पहले',
 rUp:'₹{n} बढ़ा', rDown:'₹{n} घटा', rFlat:'कोई बदलाव नहीं', rEdited:'बदला हुआ',
 rErrReq:'कीमत डालें', rErrMax:'कीमत बहुत ज़्यादा लग रही है। जाँच लें।', rFix:'सेव करने के लिए नीचे लाल निशान वाली कीमतें ठीक करें।',
 rEmptyT:'अभी कोई कबाड़ प्रकार नहीं', rEmptyB:'जो कबाड़ आप खरीदते हैं वह जोड़ें, फिर हर एक की कीमत तय करें।', rEmptyA:'कबाड़ प्रकार जोड़ें', rEmptyToast:'कबाड़ प्रकार अकाउंट में बदले जाते हैं।',
 rErrT:'आपके रेट लोड नहीं हो सके', kg:'प्रति किलो', uKg:'किलो', uPc:'पीस'
});
/* price, previous price, area low, area high */
const RDATA={paper:[14,13,12,16],card:[8,8,7,9],plastic:[18,19,15,20],iron:[32,30,28,34],alu:[105,105,95,115],copper:[640,625,600,680],ewaste:[25,25,20,30],glass:[2,2,1,3],battery:[85,80,75,95],imetal:[36,34,30,40],pack:[7,7,6,9],parts:[55,55,45,65],iplastic:[20,21,16,22]};
/* mock API: unit per item (kg or piece) comes from the backend table */
const RUNIT={ewaste:'pc',battery:'pc',parts:'pc'};
const runit=k=>t(RUNIT[k]==='pc'?'uPc':'uKg');
const RS={phase:'idle',vals:{},saved:{},prev:{},errs:{},saving:false,when:'rEarlier',hold:false};
function rInit(force){
 if(!V.shop)sample();
 const keys=V.cats;
 keys.forEach(k=>{ if(force||RS.saved[k]===undefined){RS.saved[k]=RDATA[k][0];RS.prev[k]=RDATA[k][1];RS.vals[k]=String(RDATA[k][0])} });
 Object.keys(RS.saved).forEach(k=>{ if(!keys.includes(k)){delete RS.saved[k];delete RS.vals[k];delete RS.prev[k]} });
}
const rDirty=()=>V.cats.some(k=>String(RS.vals[k]).trim()!==String(RS.saved[k]));
const rCheck=k=>{ const v=String(RS.vals[k]).trim(); if(!v||+v<=0)return 'rErrReq'; if(+v>9999)return 'rErrMax'; return '' };
const rChip=k=>{ const cur=+RS.saved[k],d=cur-RS.prev[k];
 if(String(RS.vals[k]).trim()!==String(RS.saved[k]))return `<span class="delta flat">${t('rEdited')}</span>`;
 return d>0?`<span class="delta">${ic('arrow-left',16).replace('<svg','<svg style="transform:rotate(90deg)"')}${t('rUp',{n:d})}</span>`:d<0?`<span class="delta flat">${ic('arrow-left',16).replace('<svg','<svg style="transform:rotate(-90deg)"')}${t('rDown',{n:-d})}</span>`:`<span class="delta flat">${t('rFlat')}</span>`; };
const rRow=k=>{ const e=RS.errs[k]; const [,,lo,hi]=RDATA[k];
 return `<div class="row" style="align-items:flex-start;padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)">
  <div class="tile" style="margin-top:var(--space-3)">${ic('package',16)}</div>
  <div class="grow"><label class="t-label" for="r_${k}">${t('c_'+k)}</label><div class="t-caption muted">${t('rArea',{a:lo,b:hi,u:runit(k)})}</div><div style="margin-top:var(--space-1)" id="chip_${k}">${rChip(k)}</div></div>
  <div style="width:calc(var(--space-16)*2);flex:none"><div class="input ${e?'err':''}"><span class="prefix">₹</span><input id="r_${k}" data-k="${k}" inputmode="numeric" autocomplete="off" value="${RS.vals[k]}" aria-label="${t('c_'+k)} / ${runit(k)}" ${e?'aria-invalid="true"':''}></div>${e?`<div class="t-caption" style="color:var(--color-danger-text);margin-top:var(--space-1)">${t(e)}</div>`:''}</div></div>`; };
const rHead=()=>`<div class="bar" style="padding-left:var(--space-4)"><div><div class="t-label-lg">${t('rT')}</div><div class="t-caption muted">${t('rSub')}</div></div></div>`;
SC.rates=(o)=>{
 if(o.set)Object.assign(RS,o.set);
 if(o.fresh){ RS.saved={};RS.vals={};RS.prev={};RS.errs={};RS.when='rEarlier' }
 if(o.cats)V.cats=o.cats.slice();
 if(o.serve)V.serve=o.serve;
 if(o.pre)Object.assign(V,{});
 rInit(false);
 if(o.edit){ RS.vals.paper='16'; RS.vals.iron='30' }
 if(o.bad){ RS.vals.paper=''; RS.vals.copper='99999'; RS.errs={paper:'rErrReq',copper:'rErrMax'} }
 const shell=b=>`<div class="screen-body">${rHead()}${b}</div>${tabbar('rates')}`;
 if(RS.phase==='loading')return shell(`<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div>${'<div class="sk" style="height:var(--space-12);margin-top:var(--space-3)"></div>'.repeat(5)}</div>`);
 if(RS.phase==='error')return shell(`<div class="content">${msg('error','triangle-alert',t('rErrT'),t('errB'))}<div style="margin-top:var(--space-4)">${btn(t('retry'),'btn-primary','data-act="rretry"')}</div></div>`);
 if(!V.cats.length)return shell(`<div class="content"><div class="card empty"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('package',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rEmptyT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 var(--space-4)">${t('rEmptyB')}</p>${btn(t('rEmptyA'),'btn-primary','data-act="radd"')}</div></div>`);
 const c=catsFor(), H=c.h.filter(k=>V.cats.includes(k)), I=c.i.filter(k=>V.cats.includes(k));
 const grp=(title,list)=>list.length?`<div class="t-label" style="margin-top:var(--space-6)">${t(title)}</div>${list.map(rRow).join('')}`:'';
 const hasErr=Object.keys(RS.errs).length>0;
 return shell(`<div class="content">${msg('info','info',t('rInfoT'),t('rInfoB'))}
  ${hasErr?`<div style="margin-top:var(--space-3)" id="rfix">${msg('error','circle-alert','',t('rFix')).replace('<div class="mt"></div>','')}</div>`:''}
  ${grp('gH',H)}${grp('gI',I)}
  <p class="t-caption muted" style="margin-top:var(--space-4)">${t('rUpd',{w:t(RS.when)})}</p></div>
  <div class="footer">${btn(t('rSave'),`btn-primary ${RS.saving?'loading':''}`,`data-act="rsave" ${rDirty()&&!RS.saving?'':'disabled'}`)}</div>`);
};
MAP.rates=['rates'];
GROUPS.push(['Rates',[
 ['rates','Loading',{set:{phase:'loading'},hold:true}],
 ['rates','Rates (Both)',{set:{phase:'idle',errs:{}},fresh:true,cats:['paper','iron','plastic','imetal','pack'],serve:'both',hold:true}],
 ['rates','Rates (Household only)',{set:{phase:'idle',errs:{}},fresh:true,cats:['paper','card','iron','alu','copper'],serve:'household',hold:true}],
 ['rates','Edited, unsaved',{set:{phase:'idle',errs:{}},fresh:true,cats:['paper','iron','plastic','imetal'],serve:'both',edit:true,hold:true}],
 ['rates','Price errors',{set:{phase:'idle'},fresh:true,cats:['paper','iron','copper'],serve:'household',bad:true,hold:true}],
 ['rates','No scrap types (empty)',{set:{phase:'idle',errs:{}},cats:[],hold:true}],
 ['rates','Error',{set:{phase:'error'},hold:true}]
]]);
const after4=after;
after=function(name,o){
 after4(name,o);
 if(name!=='rates')return;
 if(RS.phase==='loading'&&!o.hold) later(()=>{RS.phase='idle';go('rates',{})},1200);
};
const rUpdateUI=()=>{
 const b=document.querySelector('[data-act="rsave"]'); if(b)b.disabled=!rDirty()||RS.saving;
};
document.addEventListener('input',e=>{
 const i=e.target.closest('input[data-k]'); if(!i||cur!=='rates')return;
 const k=i.dataset.k; i.value=i.value.replace(/\D/g,'').slice(0,5); RS.vals[k]=i.value;
 if(RS.errs[k]&&!rCheck(k)){ delete RS.errs[k]; const w=i.closest('.input'); w.classList.remove('err'); i.removeAttribute('aria-invalid'); w.nextElementSibling?.remove(); if(!Object.keys(RS.errs).length)document.getElementById('rfix')?.remove() }
 const ch=document.getElementById('chip_'+k); if(ch)ch.innerHTML=rChip(k);
 rUpdateUI();
});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='rates')return; const act=a.dataset.act;
 if(act==='tab'&&!a.classList.contains('on'))tabGo(a.dataset.t);
 if(act==='rretry'){RS.phase='loading';go('rates',{})}
 if(act==='radd')go('acct',{set:{phase:'idle',view:'cats',draft:[],err:false},hold:true});
 if(act==='rsave'){
  RS.errs={}; V.cats.forEach(k=>{const m=rCheck(k); if(m)RS.errs[k]=m});
  if(Object.keys(RS.errs).length){ go('rates',{hold:true}); const f=document.querySelector('.input.err input'); if(f)f.focus(); return }
  RS.saving=true; go('rates',{hold:true});
  later(()=>{ V.cats.forEach(k=>{ const n=String(RS.vals[k]).trim(); if(n!==String(RS.saved[k])){RS.prev[k]=+RS.saved[k]; RS.saved[k]=+n; RS.vals[k]=String(+n)} });
   RS.saving=false; RS.when='rNow'; go('rates',{hold:true}); toast(t('rSaved')) },900);
 }
});
