/* ================= Customer Account tab ================= */
Object.assign(S.en,{
 acT:'Account', acProf:'My profiles', acActive:'Active', acSwitch:'Switch', acAddI:'Sell industry scrap too', acAddIB:'Add an Industry profile for your business. It needs GST and PAN verification. Household pickups are not affected.', acAddIA:'Add Industry profile', acAddedToast:'Industry profile added. Finish KYC to place industry pickups.',
 acKycN:'KYC not started', acKycR:'KYC needs changes', acKycP:'KYC under review', acKycA:'KYC approved', acKycGo:'Industry KYC opens in the full app.',
 acAddr:'Saved addresses', acAddrS:'{n} saved for this profile', acCp:'Coupons and offers', acCpS:'{n} available', acLang:'Language', acHelp:'Help and support', acHelpS:'Talk to the Scrapwale team', acHelpToast:'Support opens here in the full app.', acNotif:'Notifications', acNotifS:'Pickup updates and offers',
 acOut:'Log out', oT:'Log out of The Scrapwale?', oB:'You can sign in again with Google or WhatsApp. Your pickups and addresses are saved.', oStay:'Stay signed in', oGo:'Log out',
 acErrT:"We couldn't load your account", adT2:'Saved addresses', adB:'Addresses for your {p} profile only.', adAdd2:'Add address', adAddToast:'Adding an address is the next flow.', adDef:'Default', adEmptyT:'No saved addresses', adEmptyB:'Add an address so pickups are quick to book.',
 cpT2:'Coupons and offers', cpB:'Offers you can use on your next pickup.', cpAuto:'Applied automatically', cpEmptyT:'No offers right now', cpEmptyB:'New offers will show up here.', cpExp:'Valid till {d}', cpCode:'Have a code?', cpCodeToast:'Entering a code happens when you request a pickup.',
 cpN1:'New user bonus', cpD1:'₹50 extra on your first pickup', cpN2:'Paper booster', cpD2:'₹2 extra per kg on paper this week',
 bk:'Back'
});
Object.assign(S.hi,{
 acT:'अकाउंट', acProf:'मेरी प्रोफ़ाइल', acActive:'चालू', acSwitch:'बदलें', acAddI:'इंडस्ट्री कबाड़ भी बेचें', acAddIB:'अपने कारोबार के लिए इंडस्ट्री प्रोफ़ाइल जोड़ें। इसके लिए GST और PAN वेरिफ़िकेशन ज़रूरी है। घर के पिकअप पर कोई असर नहीं।', acAddIA:'इंडस्ट्री प्रोफ़ाइल जोड़ें', acAddedToast:'इंडस्ट्री प्रोफ़ाइल जुड़ गई। इंडस्ट्री पिकअप के लिए KYC पूरी करें।',
 acKycN:'KYC शुरू नहीं हुई', acKycR:'KYC में बदलाव चाहिए', acKycP:'KYC की जाँच जारी', acKycA:'KYC मंज़ूर', acKycGo:'इंडस्ट्री KYC पूरे ऐप में खुलेगी।',
 acAddr:'सेव किए पते', acAddrS:'इस प्रोफ़ाइल के {n} पते', acCp:'कूपन और ऑफ़र', acCpS:'{n} उपलब्ध', acLang:'भाषा', acHelp:'मदद और सहायता', acHelpS:'Scrapwale टीम से बात करें', acHelpToast:'सहायता पूरे ऐप में यहीं खुलेगी।', acNotif:'नोटिफ़िकेशन', acNotifS:'पिकअप अपडेट और ऑफ़र',
 acOut:'लॉग आउट', oT:'The Scrapwale से लॉग आउट करें?', oB:'आप Google या WhatsApp से फिर साइन इन कर सकते हैं। आपके पिकअप और पते सुरक्षित हैं।', oStay:'साइन इन रहें', oGo:'लॉग आउट',
 acErrT:'आपका अकाउंट लोड नहीं हो सका', adT2:'सेव किए पते', adB:'सिर्फ़ आपकी {p} प्रोफ़ाइल के पते।', adAdd2:'पता जोड़ें', adAddToast:'पता जोड़ना अगला फ़्लो है।', adDef:'डिफ़ॉल्ट', adEmptyT:'कोई सेव पता नहीं', adEmptyB:'एक पता जोड़ें ताकि पिकअप जल्दी बुक हो।',
 cpT2:'कूपन और ऑफ़र', cpB:'आपके अगले पिकअप पर काम आने वाले ऑफ़र।', cpAuto:'अपने-आप लागू', cpEmptyT:'अभी कोई ऑफ़र नहीं', cpEmptyB:'नए ऑफ़र यहाँ दिखेंगे।', cpExp:'{d} तक मान्य', cpCode:'कोई कोड है?', cpCodeToast:'कोड पिकअप बुक करते समय डाला जाता है।',
 cpN1:'नए ग्राहक का बोनस', cpD1:'पहले पिकअप पर ₹50 अतिरिक्त', cpN2:'कागज़ बूस्टर', cpD2:'इस हफ़्ते कागज़ पर ₹2 प्रति किलो अतिरिक्त',
 bk:'वापस'
});
const AC={phase:'idle',view:'main',aempty:false,cempty:false};
const acShell=b=>`<div class="screen-body">${b}</div>${cTabs('acct')}`;
const acSub=(title,body,foot,sheet='')=>`<div class="screen-body"><div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="acback" aria-label="${t('bk')}">${ic('arrow-left')}</button><span class="t-label-lg">${title}</span></div></div><div class="content"><div style="flex:none">${body}</div></div>${foot?`<div class="footer">${foot}</div>`:''}</div>${sheet}`;
const acRow=(i,title,sub,act)=>`<button class="row" style="width:100%;text-align:left;padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)" data-act="${act}"><div class="tile">${ic(i,16)}</div><div class="grow"><div class="t-label">${title}</div>${sub?`<div class="t-caption muted">${sub}</div>`:''}</div>${ic('chevron-right',20)}</button>`;
const kycKey=()=>({approved:'acKycA',pending:'acKycP',none:'acKycN',rejected:'acKycR'}[CH.kyc]);
SC.cacct=(o)=>{
 if(o.set)Object.assign(AC,o.set); if(o.ch)Object.assign(CH,o.ch);
 const name=(st.name||'Priya Sharma').trim(), phone=st.phone||'98765 43210', ind=CH.profile==='industry', D=CDATA[CH.profile];
 const pname=t(ind?'ind':'hh');
 if(AC.view==='addr'){
  const rows=AC.aempty?[]:D.addr;
  return acSub(t('adT2'),`<p class="t-body muted">${t('adB',{p:pname})}</p>${rows.length?`<div style="margin-top:var(--space-3)">${rows.map(([n,a],i)=>`<div class="row" style="padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-label">${n}</div><div class="t-caption muted">${a}</div></div>${i===0?`<span class="schip" style="background:var(--color-primary-subtle);color:var(--color-primary)">${t('adDef')}</span>`:''}</div>`).join('')}</div>`:`<div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('map-pin',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('adEmptyT')}</div><p class="t-body muted" style="margin-top:var(--space-1)">${t('adEmptyB')}</p></div>`}`,btn(`${ic('plus',20)}${t('adAdd2')}`,'btn-primary','data-act="acaddr"'));
 }
 if(AC.view==='cp'){
  const rows=AC.cempty?[]:(ind?[]:[[t('cpN1'),t('cpD1'),true,''],[t('cpN2'),t('cpD2'),false,'18 Nov']]);
  return acSub(t('cpT2'),`<p class="t-body muted">${t('cpB')}</p>${rows.length?rows.map(([n,d,auto,exp])=>`<div class="card" style="margin-top:var(--space-3)"><div style="display:flex;justify-content:space-between;align-items:center"><span class="t-label-lg">${n}</span>${auto?`<span class="schip" style="background:var(--color-success-subtle);color:var(--color-success)">${ic('check',16)}${t('cpAuto')}</span>`:''}</div><div class="t-body muted" style="margin-top:var(--space-1)">${d}</div>${exp?`<div class="t-caption muted" style="margin-top:var(--space-1)">${t('cpExp',{d:exp})}</div>`:''}</div>`).join(''):`<div class="card empty" style="margin-top:var(--space-3)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('star',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('cpEmptyT')}</div><p class="t-body muted" style="margin-top:var(--space-1)">${t('cpEmptyB')}</p></div>`}<button class="btn btn-text" style="padding:0;margin-top:var(--space-3)" data-act="accode">${t('cpCode')}</button>`,'');
 }
 const head=`<div class="bar" style="padding-left:var(--space-4)"><div class="t-label-lg">${t('acT')}</div></div>`;
 if(AC.phase==='loading')return acShell(`${head}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-16)"></div><div class="sk" style="height:calc(var(--space-16)*2);margin-top:var(--space-3)"></div><div class="sk" style="height:calc(var(--space-16)*3);margin-top:var(--space-3)"></div></div>`);
 if(AC.phase==='error')return acShell(`${head}<div class="content">${msg('error','triangle-alert',t('acErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="acretry"')}</div></div>`);
 const prow=(k,icn,key,sub)=>`<div class="row" style="padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)"><div class="tile">${ic(icn,16)}</div><div class="grow"><div class="t-label">${t(key)}</div><div class="t-caption muted">${sub}</div></div>${CH.profile===k?`<span class="schip" style="background:var(--color-primary-subtle);color:var(--color-primary)">${ic('check',16)}${t('acActive')}</span>`:`<button class="chip" data-act="acswitch" data-v="${k}">${t('acSwitch')}</button>`}</div>`;
 const profiles=CH.both?`<div class="card" style="margin-top:var(--space-3)"><div class="t-label" style="margin-bottom:var(--space-1)">${t('acProf')}</div>${prow('household','house','hh',t('cHhS'))}${prow('industry','package','ind',t(kycKey()))}${CH.kyc!=='approved'?`<button class="btn btn-text" style="padding:0;margin-top:var(--space-1)" data-act="ackyc">${t(CH.kyc==='none'?'kAN':'kA')}</button>`:''}</div>`
  :`<div class="card" style="margin-top:var(--space-3)"><div class="t-label">${t('acAddI')}</div><p class="t-body muted" style="margin:var(--space-1) 0 var(--space-3)">${t('acAddIB')}</p>${btn(t('acAddIA'),'btn-primary','data-act="acaddi"')}</div>`;
 const langRow=`<div class="row" style="padding:var(--space-3) 0;border-bottom:1px solid var(--color-border)"><div class="tile">${ic('message-circle',16)}</div><div class="grow t-label">${t('acLang')}</div><div class="chips">${[['en','English'],['hi','हिन्दी']].map(([k,l])=>`<button class="chip ${lang===k?'sel':''}" aria-pressed="${lang===k}" data-act="aclang" data-v="${k}" lang="${k}">${l}</button>`).join('')}</div></div>`;
 const sheet=AC.view==='logout'?`<div class="scrimmed" style="justify-content:flex-end;gap:0;align-items:stretch"><div class="sheet" style="color:var(--color-text)" role="dialog" aria-modal="true" aria-label="${t('oT')}"><div class="handle"></div><div class="t-title">${t('oT')}</div><p class="t-body muted" style="margin:var(--space-2) 0 var(--space-4)">${t('oB')}</p>${btn(t('oStay'),'btn-primary','data-act="acstay"')}<div style="display:flex;justify-content:center;margin-top:var(--space-1)"><button class="btn btn-text" style="color:var(--color-danger-text)" data-act="acgo">${t('oGo')}</button></div></div></div>`:'';
 return acShell(`${head}<div class="content"><div style="flex:none"><div class="card"><div class="row"><div class="bigtile ok" style="width:var(--space-12);height:var(--space-12);font:var(--t-title)">${name[0].toUpperCase()}</div><div class="grow"><div class="t-label-lg">${name}</div><div class="t-caption muted">+91 ${phone}</div></div></div></div>
 ${profiles}
 <div style="margin-top:var(--space-3)">${acRow('map-pin',t('acAddr'),t('acAddrS',{n:D.addr.length}),'acaddrs')}${acRow('star',t('acCp'),t('acCpS',{n:(typeof cpCount==='function'?cpCount():(ind?0:2))}),'accp')}${langRow}${acRow('bell',t('acNotif'),t('acNotifS'),'acnotif')}${acRow('message-circle',t('acHelp'),t('acHelpS'),'achelp')}</div>
 <button class="btn btn-text" style="color:var(--color-danger-text);margin-top:var(--space-3)" data-act="acout">${t('acOut')}</button></div></div>`)+sheet;
};
MAP.cacct=['cacct'];
GROUPS.push(['Customer Account',[
 ['cacct','Loading',{set:{phase:'loading',view:'main'},hold:true}],
 ['cacct','Account (Household only)',{set:{phase:'idle',view:'main'},ch:{both:false,profile:'household',kyc:'none'},hold:true}],
 ['cacct','Account (both profiles, KYC pending)',{set:{phase:'idle',view:'main'},ch:{both:true,profile:'household',kyc:'pending'},hold:true}],
 ['cacct','Account (both, KYC approved)',{set:{phase:'idle',view:'main'},ch:{both:true,profile:'industry',kyc:'approved'},hold:true}],
 ['cacct','Saved addresses',{set:{phase:'idle',view:'addr',aempty:false},ch:{both:false,profile:'household'},hold:true}],
 ['cacct','Saved addresses (empty)',{set:{phase:'idle',view:'addr',aempty:true},ch:{both:false,profile:'household'},hold:true}],
 ['cacct','Log out confirm',{set:{phase:'idle',view:'logout'},ch:{both:false,profile:'household'},hold:true}],
 ['cacct','Error',{set:{phase:'error',view:'main'},hold:true}]
]]);
const afterA=after;
after=function(name,o){ afterA(name,o); if(name==='cacct'&&AC.phase==='loading'&&!o.hold) later(()=>{AC.phase='idle';go('cacct',{hold:true})},1200); };
const cTabGo1=cTabGo;
cTabGo=id=>{ if(id==='acct')go('cacct',{set:{phase:'loading',view:'main'}}); else cTabGo1(id) };
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return;
 if(cur==='chome'&&a.dataset.act==='caddr'){ e.stopImmediatePropagation(); go('cacct',{set:{phase:'idle',view:'addr',aempty:false},hold:true}); }
},true);
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='cacct')return; const act=a.dataset.act;
 const re=(o={})=>go('cacct',{hold:true,...o});
 if(act==='ctab'&&!a.classList.contains('on'))cTabGo(a.dataset.t);
 if(act==='acretry'){AC.phase='loading';re({hold:false})}
 if(act==='acaddi'){CH.both=true;CH.kyc='none';re();toast(t('acAddedToast'))}
 if(act==='acswitch'){CH.profile=a.dataset.v;re()}
 if(act==='ackyc')toast(t('acKycGo'));
 if(act==='aclang'){lang=a.dataset.v;document.documentElement.lang=lang;seg();re()}
 if(act==='acaddrs'){AC.view='addr';AC.aempty=false;re()}
 if(act==='accp'){AC.view='cp';AC.cempty=false;re()}
 if(act==='acback'){AC.view='main';re()}
 if(act==='acaddr')toast(t('adAddToast'));
 if(act==='accode')toast(t('cpCodeToast'));
 if(act==='acnotif')toast(t('acNotif'));
 if(act==='achelp')toast(t('acHelpToast'));
 if(act==='acout'){AC.view='logout';re()}
 if(act==='acstay'){AC.view='main';re()}
 if(act==='acgo'){AC.view='main';go('splash')}
});
