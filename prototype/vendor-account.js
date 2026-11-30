/* ================= Vendor Account tab ================= */
Object.assign(S.en,{
 aT:'Account', aKyc:'Verified shop', aPlanT:'Your plan', aPlanM:'Monthly plan', aPlanR:'Renews 12 Dec', aPlanB:'Manage plan',
 aPlanTrial:'Free trial', aPlanTrialR:'Ends in 12 days', aPlanChoose:'Choose plan', aPlanEnd:'Plan ended', aPlanEndR:'Renew to go online', aPlanRenew:'Renew plan', aPlanToast:'Plan changes open the plan screen in the full app.',
 aShop:'Shop details', aShopS:'Name, address, business details', aCats:'Scrap types', aCatsS:'{n} types you buy', aLang:'Language', aHelp:'Help and support', aHelpS:'Talk to the Scrapwale team', aOut:'Log out', aShopToast:'Editing shop details reopens the KYC steps.', aHelpToast:'Support opens here in the full app.',
 aErrT:"We couldn't load your account",
 cT:'Scrap types', cB:'Choose everything you buy. You set a price for each in Rates.', cSave:'Save scrap types', cSaved:'Scrap types saved. Set prices in Rates.', cNone:'Choose at least one scrap type.',
 oConfT:'Log out of Scrapwale?', oConfB:'You will stop getting pickup requests on this phone. You can sign in again with your mobile number.', oConf:'Log out', oCancel:'Stay signed in'
});
Object.assign(S.hi,{
 aT:'अकाउंट', aKyc:'वेरिफ़ाइड दुकान', aPlanT:'आपका प्लान', aPlanM:'मासिक प्लान', aPlanR:'12 दिसंबर को रिन्यू', aPlanB:'प्लान मैनेज करें',
 aPlanTrial:'फ़्री ट्रायल', aPlanTrialR:'12 दिन में खत्म', aPlanChoose:'प्लान चुनें', aPlanEnd:'प्लान खत्म', aPlanEndR:'ऑनलाइन होने के लिए रिन्यू करें', aPlanRenew:'प्लान रिन्यू करें', aPlanToast:'प्लान बदलना पूरे ऐप में प्लान स्क्रीन खोलेगा।',
 aShop:'दुकान की जानकारी', aShopS:'नाम, पता, कारोबार की जानकारी', aCats:'कबाड़ के प्रकार', aCatsS:'आप {n} प्रकार खरीदते हैं', aLang:'भाषा', aHelp:'मदद और सहायता', aHelpS:'Scrapwale टीम से बात करें', aOut:'लॉग आउट', aShopToast:'दुकान की जानकारी बदलने पर KYC के चरण फिर खुलेंगे।', aHelpToast:'सहायता पूरे ऐप में यहीं खुलेगी।',
 aErrT:'आपका अकाउंट लोड नहीं हो सका',
 cT:'कबाड़ के प्रकार', cB:'जो भी आप खरीदते हैं सब चुनें। हर एक की कीमत रेट में तय करें।', cSave:'कबाड़ प्रकार सेव करें', cSaved:'कबाड़ प्रकार सेव हो गए। रेट में कीमत तय करें।', cNone:'कम से कम एक कबाड़ प्रकार चुनें।',
 oConfT:'Scrapwale से लॉग आउट करें?', oConfB:'इस फ़ोन पर आपको पिकअप रिक्वेस्ट मिलना बंद हो जाएगा। आप मोबाइल नंबर से फिर साइन इन कर सकते हैं।', oConf:'लॉग आउट', oCancel:'साइन इन रहें'
});
const AS={phase:'idle',view:'main',draft:[],err:false};
const aShell=b=>`<div class="screen-body">${b}</div>${tabbar('acct')}`;
const aRow=(ic_,title,sub,act,extra='')=>`<button class="row" style="width:100%;text-align:left;padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)" data-act="${act}"><div class="tile">${ic(ic_,16)}</div><div class="grow"><div class="t-label">${title}</div>${sub?`<div class="t-caption muted">${sub}</div>`:''}</div>${extra}</button>`;
SC.acct=(o)=>{
 if(!V.shop)sample(); if(o.set)Object.assign(AS,o.set); if(o.cats)V.cats=o.cats.slice(); if(o.sub)HS.sub=o.sub; if(AS.view==='cats'&&!AS.draft)AS.draft=V.cats.slice();
 if(AS.view==='cats'){
  const c=catsFor(); const grp=(title,list)=>`<div class="t-label" style="margin-top:var(--space-6);margin-bottom:var(--space-3)">${t(title)}</div><div class="chips">${list.map(k=>{const on=AS.draft.includes(k);return `<button class="chip ${on?'sel':''}" aria-pressed="${on}" data-act="acat" data-k="${k}">${on?ic('check',16):''}${t('c_'+k)}</button>`}).join('')}</div>`;
  return `<div class="screen-body"><div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="aback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label-lg">${t('cT')}</span></div></div>
  <div class="content"><p class="t-body-lg muted">${t('cB')}</p>${V.serve!=='industry'?grp('gH',c.h):''}${V.serve!=='household'?grp('gI',c.i):''}<div id="cerr" style="margin-top:var(--space-4)">${AS.err?fmsg(t('cNone')):''}</div></div>
  <div class="footer">${btn(t('cSave'),'btn-primary','data-act="acsave"')}</div></div>`;
 }
 const head=`<div class="bar" style="padding-left:var(--space-4)"><div class="t-label-lg">${t('aT')}</div></div>`;
 if(AS.phase==='loading')return aShell(`${head}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div><div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div><div class="sk" style="height:calc(var(--space-16)*3);margin-top:var(--space-3)"></div></div>`);
 if(AS.phase==='error')return aShell(`${head}<div class="content">${msg('error','triangle-alert',t('aErrT'),t('errB'))}<div style="margin-top:var(--space-4)">${btn(t('retry'),'btn-primary','data-act="aretry"')}</div></div>`);
 const s=HS.sub, ini=(V.shop||'S').trim()[0].toUpperCase();
 const plan=s==='trial'?[t('aPlanTrial'),t('aPlanTrialR'),t('aPlanChoose')]:s==='active'?[t('aPlanM'),t('aPlanR'),t('aPlanB')]:[t('aPlanEnd'),t('aPlanEndR'),t('aPlanRenew')];
 const primary=s!=='active';
 const planCard=`<div class="card" style="margin-top:var(--space-3)"><div class="t-caption muted">${t('aPlanT')}</div><div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:var(--space-1)"><div class="t-title">${plan[0]}</div><span class="t-caption ${s==='active'?'muted':''}" style="${s==='expired'||s==='grace'?'color:var(--color-danger-text)':''}">${plan[1]}</span></div><div style="margin-top:var(--space-3)">${btn(plan[2],primary?'btn-primary':'btn-secondary','data-act="aplan"')}</div></div>`;
 const langRow=`<div class="row" style="padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)"><div class="tile">${ic('message-circle',16)}</div><div class="grow t-label">${t('aLang')}</div><div class="chips">${[['en','English'],['hi','हिन्दी']].map(([k,l])=>`<button class="chip ${lang===k?'sel':''}" aria-pressed="${lang===k}" data-act="alang" data-v="${k}" lang="${k}">${l}</button>`).join('')}</div></div>`;
 const out=`<button class="btn btn-text" style="color:var(--color-danger-text);margin-top:var(--space-3)" data-act="aout">${t('aOut')}</button>`;
 const conf=AS.view==='logout'?`<div class="scrimmed" style="justify-content:flex-end;gap:0;align-items:stretch"><div class="sheet" style="color:var(--color-text)" role="dialog" aria-modal="true" aria-label="${t('oConfT')}"><div class="handle"></div><div class="t-title">${t('oConfT')}</div><p class="t-body muted" style="margin:var(--space-2) 0 var(--space-4)">${t('oConfB')}</p>${btn(t('oCancel'),'btn-primary','data-act="acancel"')}<div style="display:flex;justify-content:center;margin-top:var(--space-1)"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="aconf">${t('oConf')}</button></div></div></div>`:'';
 return aShell(`${head}<div class="content"><div class="card"><div class="row"><div class="bigtile ok" style="width:var(--space-12);height:var(--space-12);font:var(--t-title)">${ini}</div><div class="grow"><div class="t-label-lg">${V.shop}</div><div class="t-caption muted">${V.owner} · +91 ${V.contact||'9876543210'}</div></div></div><div style="margin-top:var(--space-2)"><span class="schip" style="background:var(--color-success-subtle);color:var(--color-success)">${ic('shield-check',16)}${t('aKyc')}</span></div></div>
 ${planCard}
 <div style="margin-top:var(--space-3)">${aRow('house',t('aShop'),t('aShopS'),'ashop')}${aRow('package',t('aCats'),t('aCatsS',{n:V.cats.length}),'acats')}${langRow}${aRow('message-circle',t('aHelp'),t('aHelpS'),'ahelp')}</div>${out}</div>${conf}`);
};
MAP.acct=['acct'];
GROUPS.push(['Account',[
 ['acct','Loading',{set:{phase:'loading',view:'main'},hold:true}],
 ['acct','Account (plan active)',{set:{phase:'idle',view:'main'},hold:true,sub:'active'}],
 ['acct','Account (free trial)',{set:{phase:'idle',view:'main'},hold:true,sub:'trial'}],
 ['acct','Account (plan ended)',{set:{phase:'idle',view:'main'},hold:true,sub:'expired'}],
 ['acct','Scrap types',{set:{phase:'idle',view:'cats',draft:null,err:false},hold:true,open:true}],
 ['acct','Scrap types: none chosen',{set:{phase:'idle',view:'cats',draft:[],err:true},hold:true}],
 ['acct','Log out confirm',{set:{phase:'idle',view:'logout'},hold:true}],
 ['acct','Error',{set:{phase:'error',view:'main'},hold:true}]
]]);
const after6=after;
after=function(name,o){ after6(name,o); if(name==='acct'&&AS.phase==='loading'&&!o.hold) later(()=>{AS.phase='idle';go('acct',{})},1200); };
const tabGo0=tabGo;
tabGo=id=>{ if(id==='acct')go('acct',{set:{phase:'loading',view:'main'}}); else tabGo0(id) };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='acct')return; const act=a.dataset.act;
 if(act==='tab'&&!a.classList.contains('on'))tabGo(a.dataset.t);
 if(act==='aretry'){AS.phase='loading';go('acct',{})}
 if(act==='aplan')toast(t('aPlanToast'));
 if(act==='ashop')toast(t('aShopToast'));
 if(act==='ahelp')toast(t('aHelpToast'));
 if(act==='alang'){lang=a.dataset.v;document.documentElement.lang=lang;try{localStorage.setItem('ts_vendor_lang',lang)}catch(x){}seg();go('acct',{hold:true})}
 if(act==='aout'){AS.view='logout';go('acct',{hold:true})}
 if(act==='acancel'){AS.view='main';go('acct',{hold:true})}
 if(act==='aconf'){AS.view='main';HS.online=false;go('splash')}
 if(act==='acats'){AS.view='cats';AS.draft=V.cats.slice();AS.err=false;go('acct',{hold:true})}
 if(act==='aback'){AS.view='main';go('acct',{hold:true})}
 if(act==='acat'){const k=a.dataset.k,i=AS.draft.indexOf(k);i<0?AS.draft.push(k):AS.draft.splice(i,1);const on=AS.draft.includes(k);a.classList.toggle('sel',on);a.setAttribute('aria-pressed',on);a.innerHTML=(on?ic('check',16):'')+t('c_'+k);if(AS.draft.length)document.getElementById('cerr').innerHTML=''}
 if(act==='acsave'){ if(!AS.draft.length){AS.err=true;document.getElementById('cerr').innerHTML=fmsg(t('cNone'));return} V.cats=AS.draft.slice(); AS.view='main'; go('acct',{hold:true}); toast(t('cSaved')) }
});
