/* ================= Linking: plan screen reachable from Home and Account ================= */
let PLANRET=null;
const openPlan=from=>{ PLANRET=from; V.plan=V.plan||'m'; go('plan',{}) };
const planOrig=SC.plan;
SC.plan=(o)=>{ const h=planOrig(o); return PLANRET?h.replace('data-go="approved"',`data-go="${PLANRET}"`):h };
Object.assign(S.en,{planDone:'Plan active. You can go online now.'});
Object.assign(S.hi,{planDone:'प्लान चालू हो गया। अब आप ऑनलाइन हो सकते हैं।'});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(PLANRET&&cur==='plan'&&act==='pay'){
  e.stopImmediatePropagation(); a.classList.add('loading');
  later(()=>{ const to=PLANRET; PLANRET=null; HS.sub='active'; go(to,{hold:true,...(to==='acct'?{set:{phase:'idle',view:'main'}}:{})}); toast(t('planDone')) },1200); return;
 }
 if(cur==='home'&&act==='sub'){ e.stopImmediatePropagation(); openPlan('home'); return }
 if(cur==='acct'&&act==='aplan'){ e.stopImmediatePropagation(); openPlan('acct'); return }
 if(cur==='plan'&&PLANRET&&a.dataset.go){ const to=PLANRET; if(a.dataset.go===to){PLANRET=null} }
},true);
