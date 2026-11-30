/* ================= Customer: Completion summary + Rate vendor ================= */
Object.assign(S.en,{
 smT:'Pickup summary', smDone:'Completed', smVendor:'Vendor', smWhen:'When', smWhere:'Pickup address', smPhotos:'Photos from the vendor', smPhotoCap:'Photo {n}',
 smItems:'What was weighed', smAt:'{q} × ₹{r}', smSub:'Scrap value', smFee:'Pickup fee', smFree:'Free', smBonus:'New user bonus', smCpn:'Coupon', smTotal:'Final total',
 smEst:'You expected about {e}. The final price uses the weight found.', smPaid:'The vendor pays you directly in cash or UPI. Scrapwale does not take any of it.',
 smRate:'Rate vendor', smHome:'Back to Home', smBack:'Back', smRated:'You rated {n} out of 5.', smErrT:"We couldn't load this summary", smRateCard:'How was {v}?', smRateCardB:'Your rating helps good vendors get more pickups.',
 smPromptT:'How was your pickup?', smPromptB:'Rate {v} in under a minute. You can also do it later from Orders.', smPromptYes:'Rate now', smPromptNo:'Not now',
 rtT:'Rate your vendor', rtSub:'Rate {v} on each point.', rtP1:'Arrived on time', rtP2:'Polite and respectful', rtP3:'Weighed accurately', rtP4:'Fair price', rtP5:'Handled scrap cleanly',
 rtStar:'{n} out of 5', rtOf:'{n} of 5', rtComment:'Anything to add? (optional)', rtCommentPh:'Tell us what went well or what to improve', rtSubmit:'Submit rating', rtSkip:'Skip for now',
 rtErr:'Rate every point to continue.', rtFailT:"We couldn't send your rating", rtFailB:'Nothing was lost. Check your internet and try again.', rtThanks:'Thanks. Your rating was sent.', rtCount:'{n} of 5 rated', rtSending:'Sending'
});
Object.assign(S.hi,{
 smT:'पिकअप का सारांश', smDone:'पूरा हुआ', smVendor:'वेंडर', smWhen:'कब', smWhere:'पिकअप का पता', smPhotos:'वेंडर की फ़ोटो', smPhotoCap:'फ़ोटो {n}',
 smItems:'क्या तौला गया', smAt:'{q} × ₹{r}', smSub:'कबाड़ की कीमत', smFee:'पिकअप शुल्क', smFree:'मुफ़्त', smBonus:'नए ग्राहक का बोनस', smCpn:'कूपन', smTotal:'अंतिम कुल',
 smEst:'आपको लगभग {e} की उम्मीद थी। अंतिम कीमत असली वज़न से तय हुई।', smPaid:'वेंडर आपको सीधे नकद या UPI से भुगतान करता है। Scrapwale इसमें से कुछ नहीं लेता।',
 smRate:'वेंडर को रेटिंग दें', smHome:'होम पर वापस', smBack:'वापस', smRated:'आपने 5 में से {n} रेटिंग दी।', smErrT:'यह सारांश लोड नहीं हो सका', smRateCard:'{v} कैसा रहा?', smRateCardB:'आपकी रेटिंग से अच्छे वेंडर को ज़्यादा पिकअप मिलते हैं।',
 smPromptT:'आपका पिकअप कैसा रहा?', smPromptB:'{v} को एक मिनट से कम में रेटिंग दें। आप बाद में ऑर्डर से भी दे सकते हैं।', smPromptYes:'अभी रेटिंग दें', smPromptNo:'अभी नहीं',
 rtT:'अपने वेंडर को रेटिंग दें', rtSub:'{v} को हर बात पर रेटिंग दें।', rtP1:'समय पर पहुँचा', rtP2:'विनम्र और सम्मानजनक', rtP3:'सही तौला', rtP4:'सही कीमत', rtP5:'कबाड़ साफ़-सफ़ाई से संभाला',
 rtStar:'5 में से {n}', rtOf:'5 में से {n}', rtComment:'कुछ और कहना है? (ज़रूरी नहीं)', rtCommentPh:'क्या अच्छा रहा या क्या सुधारें, बताएँ', rtSubmit:'रेटिंग भेजें', rtSkip:'अभी छोड़ें',
 rtErr:'आगे बढ़ने के लिए हर बात पर रेटिंग दें।', rtFailT:'आपकी रेटिंग नहीं भेजी जा सकी', rtFailB:'कुछ खोया नहीं है। इंटरनेट जाँचें और फिर कोशिश करें।', rtThanks:'धन्यवाद। आपकी रेटिंग भेज दी गई।', rtCount:'5 में से {n} पर रेटिंग', rtSending:'भेज रहे हैं'
});
/* mock admin config: the five parameter labels come from the Admin CRM */
const RTPARAMS=['rtP1','rtP2','rtP3','rtP4','rtP5'];
const CS={view:'sum',oid:null,from:'chome',phase:'idle',prompt:false,vals:[0,0,0,0,0],comment:'',err:false,sending:false,fail:false};
const csOrder=()=>(CORD[CH.profile]||CORD.household).find(x=>x.id===CS.oid)||CORD.household.find(x=>x.id==='c1');
const csStars=(p,v)=>`<div role="radiogroup" aria-label="${t(RTPARAMS[p])}" style="display:flex;gap:var(--space-1)">${[1,2,3,4,5].map(n=>`<button class="icon-btn" role="radio" aria-checked="${v===n}" aria-label="${t('rtOf',{n})}" data-act="csstar" data-p="${p}" data-v="${n}" style="color:${n<=v?'var(--color-primary)':'var(--color-border-strong)'}">${ic('star',28).replace('<svg',n<=v?'<svg fill="currentColor"':'<svg')}</button>`).join('')}</div>`;
function csSummary(){
 const d=csOrder(), bonus=d.bonus||0, cpn=d.cpn||0, sub=d.items.reduce((a,i)=>a+i[3],0), tot=sub+bonus+cpn;
 const bar=`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="csback" aria-label="${t('smBack')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('smT')}</span></div></div>`;
 if(CS.phase==='loading')return `<div class="screen-body">${bar}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div><div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div><div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div></div></div>`;
 if(CS.phase==='error')return `<div class="screen-body">${bar}<div class="content">${msg('error','triangle-alert',t('smErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="csretry"')}</div></div></div>`;
 const rated=d.rated;
 const rateCard=rated?`<p class="t-body" style="margin-top:var(--space-3);display:flex;align-items:center;gap:var(--space-1)">${ic('star',20).replace('<svg','<svg fill="currentColor" style="color:var(--color-primary)"')}${t('smRated',{n:d.avg||5})}</p>`:`<div class="card" style="margin-top:var(--space-3)"><div class="t-label-lg">${t('smRateCard',{v:d.vendor})}</div><div class="t-body muted">${t('smRateCardB')}</div></div>`;
 const sheet=CS.prompt&&!rated?`<div class="scrimmed" style="justify-content:flex-end;gap:0;align-items:stretch"><div class="sheet" style="color:var(--color-text)" role="dialog" aria-modal="true" aria-label="${t('smPromptT')}"><div class="handle"></div><div class="t-title">${t('smPromptT')}</div><p class="t-body muted" style="margin:var(--space-2) 0 var(--space-3)">${t('smPromptB',{v:d.vendor})}</p>${btn(`${ic('star',20)}${t('smPromptYes')}`,'btn-primary','data-act="csrate"')}<div style="display:flex;justify-content:center;margin-top:var(--space-1)"><button class="btn btn-text" data-act="csnot">${t('smPromptNo')}</button></div></div></div>`:'';
 return `<div class="screen-body">${bar}<div class="content"><div style="flex:none">
  <span class="schip" style="background:var(--color-success-subtle);color:var(--color-success);margin-top:var(--space-3)">${ic('circle-check',16)}${t('smDone')}</span>
  <div class="card" style="margin-top:var(--space-3)"><div class="sumrow"><span class="k t-body">${t('smWhen')}</span><span class="v t-body">${d.when}</span></div><div class="sumrow"><span class="k t-body">${t('smWhere')}</span><span class="v t-body">${d.addr}</span></div><div class="sumrow"><span class="k t-body">${t('smVendor')}</span><span class="v t-label">${d.vendor}</span></div></div>
  <div class="card" style="margin-top:var(--space-3)"><div class="t-label">${t('smPhotos')}</div><div style="display:flex;gap:var(--space-2);margin-top:var(--space-2)">${[1,2].map(n=>`<div class="tile" style="width:var(--space-16);height:var(--space-16)" role="img" aria-label="${t('smPhotoCap',{n})}">${ic('package',24)}</div>`).join('')}</div></div>
  <div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-2)">${t('smItems')}</div>
   ${d.items.map(i=>`<div class="sumrow" style="align-items:flex-start"><span class="k t-body" style="color:var(--color-text)">${t('it_'+i[0])}<div class="t-caption muted">${t('smAt',{q:rpQtyU(i[2],i[1]),r:Math.round(i[3]/(i[1]||1))})}</div></span><span class="v t-body">${rup(i[3])}</span></div>`).join('')}
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-2)"><div class="sumrow"><span class="k t-body">${t('smSub')}</span><span class="v t-body">${rup(sub)}</span></div><div class="sumrow"><span class="k t-body">${t('smFee')}</span><span class="v t-body">${t('smFree')}</span></div>
   ${bonus?`<div class="sumrow"><span class="k t-body">${t('smBonus')}</span><span class="v t-body" style="color:var(--color-success)">+${rup(bonus)}</span></div>`:''}${cpn?`<div class="sumrow"><span class="k t-body">${t('smCpn')}</span><span class="v t-body" style="color:var(--color-success)">+${rup(cpn)}</span></div>`:''}</div>
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-3)"><div class="sumrow" style="align-items:center"><span class="t-label-lg">${t('smTotal')}</span><span class="t-title">${rup(tot)}</span></div></div></div>
  ${d.est&&d.est!==tot?`<p class="t-caption muted" style="margin-top:var(--space-2)">${t('smEst',{e:rup(d.est)})}</p>`:''}
  <div style="margin-top:var(--space-3)">${msg('info','info','',t('smPaid')).replace('<div class="mt"></div>','')}</div>${rateCard}</div></div>
  <div class="footer">${rated?btn(t('smHome'),'btn-primary','data-act="cshome"'):btn(`${ic('star',20)}${t('smRate')}`,'btn-primary','data-act="csrate"')+`<div style="display:flex;justify-content:center"><button class="btn btn-text" data-act="cshome">${t('smHome')}</button></div>`}</div></div>${sheet}`;
}
function csRate(){
 const d=csOrder(), n=CS.vals.filter(Boolean).length;
 return `<div class="screen-body"><div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="csratebk" aria-label="${t('smBack')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('rtT')}</span></div><span class="t-caption muted" id="rtcnt" style="padding-right:var(--space-4)">${t('rtCount',{n})}</span></div>
 <div class="content"><div style="flex:none"><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('rtSub',{v:d.vendor})}</p>
  ${CS.err?`<div style="margin-top:var(--space-3)">${fmsg(t('rtErr'))}</div>`:''}${CS.fail?`<div style="margin-top:var(--space-3)">${msg('error','triangle-alert',t('rtFailT'),t('rtFailB'))}</div>`:''}
  ${RTPARAMS.map((k,i)=>`<div style="padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)"><div class="t-label" ${CS.err&&!CS.vals[i]?'style="color:var(--color-danger-text)"':''}>${t(k)}</div>${csStars(i,CS.vals[i])}</div>`).join('')}
  <div class="field" style="margin-top:var(--space-4)"><label for="rtc">${t('rtComment')}</label><div class="input" style="height:auto"><textarea id="rtc" rows="3" maxlength="300" placeholder="${t('rtCommentPh')}" style="width:100%;border:0;background:transparent;font:inherit;color:inherit;padding:var(--space-3) var(--space-4);resize:none;outline:0">${CS.comment.replace(/</g,'&lt;')}</textarea></div></div></div></div>
 <div class="footer">${btn(t('rtSubmit'),'btn-primary '+(CS.sending?'loading':''),'data-act="csend"')}<div style="display:flex;justify-content:center"><button class="btn btn-text" data-act="csskip">${t('rtSkip')}</button></div></div></div>`;
}
SC.csum=(o)=>{ if(o.set)Object.assign(CS,o.set); if(o.prof)CH.profile=o.prof; return CS.view==='rate'?csRate():csSummary(); };
MAP.csum=['csum'];
const CSJ=(view,ex={})=>({set:{view,oid:'c1',from:'corders',phase:'idle',prompt:false,vals:[0,0,0,0,0],comment:'',err:false,sending:false,fail:false,...ex},prof:'household',hold:true});
GROUPS.push(['Customer: Summary and rating',[
 ['csum','Summary: loading',CSJ('sum',{phase:'loading'})],
 ['csum','Summary + rating prompt',CSJ('sum',{prompt:true,from:'ctrack'})],
 ['csum','Summary: unrated',CSJ('sum')],
 ['csum','Summary: rated (read-only)',CSJ('sum',{oid:'c2'})],
 ['csum','Summary: error',CSJ('sum',{phase:'error'})],
 ['csum','Rate: empty',CSJ('rate')],
 ['csum','Rate: partly filled',CSJ('rate',{vals:[5,4,0,0,0]})],
 ['csum','Rate: missing points',CSJ('rate',{vals:[5,4,0,0,0],err:true})],
 ['csum','Rate: all filled + comment',CSJ('rate',{vals:[5,4,5,3,4],comment:'On time and weighed in front of me.'})],
 ['csum','Rate: sending',CSJ('rate',{vals:[5,4,5,3,4],sending:true})],
 ['csum','Rate: could not send',CSJ('rate',{vals:[5,4,5,3,4],fail:true})]
]]);
const afterS=after;
after=function(name,o){ afterS(name,o); if(name==='csum'&&CS.view==='sum'&&CS.phase==='loading'&&!o.hold) later(()=>{CS.phase='idle';csRe()},900) };
function csRe(){ const c=document.querySelector('#phone .content'), y=c?c.scrollTop:0; go('csum',{hold:true}); const n=document.querySelector('#phone .content'); if(n)n.scrollTop=y; }
function csOpen(id,from,prompt){ CS.view='sum'; CS.oid=id; CS.from=from; CS.prompt=!!prompt; CS.phase='loading'; CS.vals=[0,0,0,0,0]; CS.comment=''; CS.err=false; CS.fail=false; CS.sending=false; go('csum',{}) }
function csLeave(){ if(CS.from==='corders'){ CO.sel=null; CO.sheet=false; go('corders',{set:{phase:'idle',seg:'done'},hold:true}) } else go('chome',{set:{phase:'idle',sheet:false},hold:true}) }
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='ctrack'&&act==='ctsum'){ e.stopImmediatePropagation(); const o=(CORD[CH.profile]||[]).find(x=>x.id===CS.oid&&x.seg==='done'); csOpen(o?o.id:'c1','ctrack',true) }
 if(cur==='corders'&&act==='coopen'){ const o=(CORD[CH.profile]||[]).find(x=>x.id===a.dataset.id); if(o&&o.seg==='done'){ e.stopImmediatePropagation(); csOpen(o.id,'corders',false) } }
 if(cur==='corders'&&act==='codrate'){ e.stopImmediatePropagation(); CS.oid=CO.sel; CS.from='corders'; CS.view='rate'; CS.vals=[0,0,0,0,0]; CS.comment=''; CS.err=false; CS.fail=false; CS.sending=false; go('csum',{hold:true}) }
},true);
document.addEventListener('input',e=>{ if(cur==='csum'&&e.target.id==='rtc')CS.comment=e.target.value });
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='csum')return; const act=a.dataset.act;
 if(act==='csback'||act==='cshome')csLeave();
 if(act==='csretry'){CS.phase='loading';go('csum',{})}
 if(act==='csnot'){CS.prompt=false;csRe()}
 if(act==='csrate'){ CS.prompt=false; CS.view='rate'; CS.vals=[0,0,0,0,0]; CS.comment=''; CS.err=false; CS.fail=false; go('csum',{hold:true}) }
 if(act==='csratebk'||act==='csskip'){ if(CS.sending)return; CS.view='sum'; CS.err=false; CS.fail=false; go('csum',{hold:true}) }
 if(act==='csstar'){ CS.vals[+a.dataset.p]=+a.dataset.v; CS.err=false; CS.fail=false; csRe() }
 if(act==='csend'){ if(CS.vals.some(v=>!v)){ CS.err=true; csRe(); return } CS.sending=true; CS.fail=false; csRe();
  later(()=>{ const o=csOrder(); CS.sending=false; o.rated=true; o.avg=Math.round(CS.vals.reduce((x,y)=>x+y,0)/5*10)/10; CS.view='sum'; go('csum',{hold:true}); toast(t('rtThanks')) },1100) }
});
