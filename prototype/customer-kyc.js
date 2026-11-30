/* ================= Customer: Industry KYC (5 steps + status screens) ================= */
Object.assign(S.en,{
 kyStep:'Step {a} of 5', kyClose:'Close', kyNext:'Next', kyBack:'Back',
 ky1T:'Tell us about your business', ky1B:'We use this to set up your Industry profile.', kyBiz:'Business name', kyBizPh:'For example, Sharma Plastics', kyBizErr:'Enter your business name.',
 kyTypeL:'Type of business', kyTy1:'Factory', kyTy2:'Warehouse', kyTy3:'Shop', kyTy4:'Other', kyTyErr:'Choose the type of business.', kyOwn:'Owner or contact name', kyOwnPh:'Full name', kyOwnErr:'Enter a contact name.',
 ky2T:'GST and PAN numbers', ky2B:'We check these with the government record. They are never shown to vendors.', kyGst:'GST number', kyGstPh:'15 characters, for example 07AAACS1234A1Z5', kyGstHelp:'Find it on your GST certificate.',
 kyGstErr:'This GST number does not look right. It has 15 letters and numbers.', kyPan:'PAN number', kyPanPh:'10 characters, for example AAACS1234A', kyPanHelp:'Business or owner PAN.', kyPanErr:'This PAN does not look right. It has 10 letters and numbers.',
 ky3T:'Upload your documents', ky3B:'Clear photos or scans. JPG or PNG, up to 5 MB each.', kyDoc1:'GST certificate', kyDoc2:'PAN card', kyAdd:'Add photo', kyRepl:'Replace', kyUp:'Uploading', kyUpFail:'Upload failed. Try again.', kyDocErr:'Add this document to continue.', kyRemove:'Remove',
 ky4T:'Business address', ky4B:'Where we should pick up scrap for this business.', kyAddrNew:'Add a new address', kyAddrErr:'Choose the business address to continue.', kyDef:'Default',
 ky5T:'Check and submit', ky5B:'Make sure everything matches your documents.', kyChange:'Change', kySec1:'Business', kySec2:'Numbers', kySec3:'Documents', kySec4:'Address', kyAdded:'Added', kyConfirm:'I confirm these details are correct and belong to my business.', kyConfirmErr:'Tick the box to submit.',
 kySubmit:'Submit for review', kySubErrT:"We couldn't send your KYC", kySubErrB:'Nothing was lost. Check your internet and try again.',
 kyPT:'We are checking your documents', kyPB:'This usually takes less than one business day. We will notify you the moment it is done. Household pickups still work.', kyPSent:'Sent for review', kyPHome:'Back to Home', kyPRef:'Check status', kyPStill:'Still under review.',
 kyAT:'You are approved', kyAB:'Your Industry profile is ready. You can now request pickups for factory scrap.', kyAGo:'Request pickup', kyRT:'We need a few changes', kyRB:'We could not approve your KYC yet. Fix these and send it again.', kyRGo:'Fix and resubmit',
 kyRs1:'The GST certificate photo is blurry. Upload a clear one.', kyRs2:'The name on the PAN does not match the business name.', kyHhNote:'Household pickups are not affected.',
 kyErrT:"We couldn't load your KYC status", kySaved:'Details saved on this phone.', kyPhone:'Name on PAN must match your business or owner name.'
});
Object.assign(S.hi,{
 kyStep:'चरण {a} / 5', kyClose:'बंद करें', kyNext:'आगे', kyBack:'वापस',
 ky1T:'अपने कारोबार के बारे में बताएँ', ky1B:'हम इससे आपकी इंडस्ट्री प्रोफ़ाइल बनाते हैं।', kyBiz:'कारोबार का नाम', kyBizPh:'जैसे, शर्मा प्लास्टिक्स', kyBizErr:'अपने कारोबार का नाम लिखें।',
 kyTypeL:'कारोबार का प्रकार', kyTy1:'फ़ैक्टरी', kyTy2:'गोदाम', kyTy3:'दुकान', kyTy4:'दूसरा', kyTyErr:'कारोबार का प्रकार चुनें।', kyOwn:'मालिक या संपर्क का नाम', kyOwnPh:'पूरा नाम', kyOwnErr:'संपर्क का नाम लिखें।',
 ky2T:'GST और PAN नंबर', ky2B:'हम इन्हें सरकारी रिकॉर्ड से मिलाते हैं। वेंडर को ये कभी नहीं दिखते।', kyGst:'GST नंबर', kyGstPh:'15 अक्षर, जैसे 07AAACS1234A1Z5', kyGstHelp:'यह आपके GST सर्टिफ़िकेट पर मिलेगा।',
 kyGstErr:'यह GST नंबर सही नहीं लगता। इसमें 15 अक्षर और अंक होते हैं।', kyPan:'PAN नंबर', kyPanPh:'10 अक्षर, जैसे AAACS1234A', kyPanHelp:'कारोबार या मालिक का PAN।', kyPanErr:'यह PAN सही नहीं लगता। इसमें 10 अक्षर और अंक होते हैं।',
 ky3T:'अपने दस्तावेज़ अपलोड करें', ky3B:'साफ़ फ़ोटो या स्कैन। JPG या PNG, हर एक 5 MB तक।', kyDoc1:'GST सर्टिफ़िकेट', kyDoc2:'PAN कार्ड', kyAdd:'फ़ोटो जोड़ें', kyRepl:'बदलें', kyUp:'अपलोड हो रहा है', kyUpFail:'अपलोड नहीं हुआ। फिर कोशिश करें।', kyDocErr:'आगे बढ़ने के लिए यह दस्तावेज़ जोड़ें।', kyRemove:'हटाएँ',
 ky4T:'कारोबार का पता', ky4B:'इस कारोबार के लिए हम कबाड़ कहाँ से उठाएँ।', kyAddrNew:'नया पता जोड़ें', kyAddrErr:'आगे बढ़ने के लिए कारोबार का पता चुनें।', kyDef:'डिफ़ॉल्ट',
 ky5T:'जाँचें और भेजें', ky5B:'देख लें कि सब आपके दस्तावेज़ों से मेल खाता है।', kyChange:'बदलें', kySec1:'कारोबार', kySec2:'नंबर', kySec3:'दस्तावेज़', kySec4:'पता', kyAdded:'जुड़ गया', kyConfirm:'मैं पुष्टि करता/करती हूँ कि ये जानकारी सही है और मेरे कारोबार की है।', kyConfirmErr:'भेजने के लिए बॉक्स पर टिक करें।',
 kySubmit:'जाँच के लिए भेजें', kySubErrT:'आपकी KYC नहीं भेजी जा सकी', kySubErrB:'कुछ खोया नहीं है। इंटरनेट जाँचें और फिर कोशिश करें।',
 kyPT:'हम आपके दस्तावेज़ जाँच रहे हैं', kyPB:'इसमें आमतौर पर एक कामकाजी दिन से कम लगता है। पूरा होते ही हम आपको बताएँगे। घर के पिकअप चालू रहेंगे।', kyPSent:'जाँच के लिए भेजा गया', kyPHome:'होम पर वापस', kyPRef:'स्थिति देखें', kyPStill:'अभी जाँच जारी है।',
 kyAT:'आप मंज़ूर हो गए', kyAB:'आपकी इंडस्ट्री प्रोफ़ाइल तैयार है। अब आप फ़ैक्टरी कबाड़ के पिकअप बुक कर सकते हैं।', kyAGo:'पिकअप बुक करें', kyRT:'कुछ बदलाव चाहिए', kyRB:'हम आपकी KYC अभी मंज़ूर नहीं कर सके। इन्हें ठीक करके फिर भेजें।', kyRGo:'ठीक करके फिर भेजें',
 kyRs1:'GST सर्टिफ़िकेट की फ़ोटो धुँधली है। साफ़ फ़ोटो डालें।', kyRs2:'PAN पर नाम कारोबार के नाम से मेल नहीं खाता।', kyHhNote:'घर के पिकअप पर कोई असर नहीं।',
 kyErrT:'आपकी KYC की स्थिति लोड नहीं हो सकी', kySaved:'जानकारी इस फ़ोन पर सेव हुई।', kyPhone:'PAN पर नाम कारोबार या मालिक के नाम से मिलना चाहिए।'
});
const KYT=['kyTy1','kyTy2','kyTy3','kyTy4'];
const kyBlank=()=>({biz:'',type:-1,own:'',gst:'',pan:'',d1:'none',d2:'none',addr:null,ok:false});
const KY={view:'form',step:1,from:'chome',phase:'idle',f:kyBlank(),err:{},sub:false,fail:false,pick:false,refresh:false};
const kyGstOk=v=>/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), kyPanOk=v=>/^[A-Z]{5}\d{4}[A-Z]$/.test(v);
const kyAddrs=()=>[...CDATA.industry.addr.map((a,i)=>({id:'k'+i,n:a[0],a:a[1],def:i===0})),...(KY.f.addr&&!String(KY.f.addr.id).startsWith('k')?[KY.f.addr]:[])];
const kyMask=p=>p?p.slice(0,5)+'••••'+p.slice(-1):'';
const kyBar=(n)=>`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="kyback" aria-label="${t('kyBack')}">${ic('arrow-left')}</button><span class="t-label">${n?t('kyStep',{a:n}):''}</span></div>${n?`<button class="icon-btn" data-act="kyclose" aria-label="${t('kyClose')}">${ic('x')}</button>`:''}</div>${n?`<div class="prog" style="margin:0 var(--space-4)"><span style="width:${n*20}%"></span></div>`:''}`;
const kyField=(id,label,ph,val,err,help,extra='')=>`<div class="field" style="margin-top:var(--space-4)"><label for="${id}">${label}</label><div class="input ${err?'err':''}"><input id="${id}" placeholder="${ph}" value="${val.replace(/"/g,'&quot;')}" autocomplete="off" ${extra} ${err?'aria-invalid="true"':''}></div>${err?fmsg(err):help?`<p class="help">${help}</p>`:''}</div>`;
const kyDocRow=(n,key,label)=>{ const s=KY.f['d'+n]; const e=KY.err['d'+n];
 return `<div class="card" style="margin-top:var(--space-3);${e?'border-color:var(--color-danger)':''}"><div class="row" style="min-height:0"><div class="tile">${ic(s==='done'?'circle-check':'clipboard-list',20)}</div><div class="grow"><div class="t-label">${label}</div><div class="t-caption muted">${s==='done'?`${key}.jpg · ${t('kyAdded')}`:s==='up'?t('kyUp'):s==='fail'?t('kyUpFail'):'JPG, PNG'}</div></div>
  <button class="btn btn-secondary ${s==='up'?'loading':''}" style="width:auto;padding:0 var(--space-4)" data-act="kydoc" data-n="${n}"><span class="lbl">${t(s==='done'?'kyRepl':s==='up'?'kyUp':'kyAdd')}</span></button></div>${e?fmsg(t('kyDocErr')):''}</div>`; };
function kyForm(){
 const f=KY.f, e=KY.err, n=KY.step; let body='', cta='kyNext';
 if(n===1) body=`<h1 class="t-title-lg">${t('ky1T')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('ky1B')}</p>${kyField('kybiz',t('kyBiz'),t('kyBizPh'),f.biz,e.biz&&t('kyBizErr'),'','autocomplete="organization"')}
  <div class="t-label" style="margin-top:var(--space-4)">${t('kyTypeL')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup" aria-label="${t('kyTypeL')}">${KYT.map((k,i)=>`<button class="chip ${f.type===i?'sel':''}" role="radio" aria-checked="${f.type===i}" data-act="kytype" data-i="${i}">${f.type===i?ic('check',16):''}${t(k)}</button>`).join('')}</div>${e.type?fmsg(t('kyTyErr')):''}
  ${kyField('kyown',t('kyOwn'),t('kyOwnPh'),f.own,e.own&&t('kyOwnErr'),'','autocomplete="name"')}`;
 if(n===2) body=`<h1 class="t-title-lg">${t('ky2T')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('ky2B')}</p>${kyField('kygst',t('kyGst'),t('kyGstPh'),f.gst,e.gst&&t('kyGstErr'),t('kyGstHelp'),'maxlength="15" autocapitalize="characters"')}${kyField('kypan',t('kyPan'),t('kyPanPh'),f.pan,e.pan&&t('kyPanErr'),t('kyPanHelp'),'maxlength="10" autocapitalize="characters"')}`;
 if(n===3) body=`<h1 class="t-title-lg">${t('ky3T')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('ky3B')}</p>${kyDocRow(1,'gst-certificate',t('kyDoc1'))}${kyDocRow(2,'pan-card',t('kyDoc2'))}`;
 if(n===4){ const L=kyAddrs(); body=`<h1 class="t-title-lg">${t('ky4T')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('ky4B')}</p>${e.addr?`<div style="margin-top:var(--space-3)">${fmsg(t('kyAddrErr'))}</div>`:''}<div role="radiogroup" aria-label="${t('ky4T')}" style="margin-top:var(--space-2)">${L.map(a=>`<button class="opt" role="radio" aria-checked="${f.addr&&f.addr.id===a.id}" data-act="kyaddr" data-id="${a.id}" style="margin-top:var(--space-2)"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-label opt-title">${a.n}${a.def?` <span class="t-caption muted">· ${t('kyDef')}</span>`:''}</div><div class="t-caption muted">${a.a}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('')}</div><button class="row" style="width:100%;text-align:left;margin-top:var(--space-3);min-height:var(--space-12)" data-act="kyaddrnew"><div class="tile">${ic('plus',20)}</div><span class="t-label" style="color:var(--color-primary)">${t('kyAddrNew')}</span></button>`; }
 if(n===5){ cta='kySubmit'; const lk=s=>`<button class="btn btn-text" style="height:var(--space-8);padding:0" data-act="kyedit" data-s="${s}">${t('kyChange')}</button>`;
  body=`<h1 class="t-title-lg">${t('ky5T')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('ky5B')}</p>
  <div class="card" style="margin-top:var(--space-4)"><div class="sumrow" style="align-items:center"><span class="t-label">${t('kySec1')}</span>${lk(1)}</div><div class="t-body">${f.biz}</div><div class="t-caption muted">${t(KYT[f.type]||'kyTy4')} · ${f.own}</div>
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-2)"><div class="sumrow" style="align-items:center"><span class="t-label">${t('kySec2')}</span>${lk(2)}</div><div class="sumrow"><span class="k t-body">GST</span><span class="v t-body">${f.gst}</span></div><div class="sumrow"><span class="k t-body">PAN</span><span class="v t-body">${kyMask(f.pan)}</span></div></div></div>
  <div class="card" style="margin-top:var(--space-3)"><div class="sumrow" style="align-items:center"><span class="t-label">${t('kySec3')}</span>${lk(3)}</div><div class="sumrow"><span class="k t-body">${t('kyDoc1')}</span><span class="v t-body" style="color:var(--color-success)">${t('kyAdded')}</span></div><div class="sumrow"><span class="k t-body">${t('kyDoc2')}</span><span class="v t-body" style="color:var(--color-success)">${t('kyAdded')}</span></div>
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-2)"><div class="sumrow" style="align-items:center"><span class="t-label">${t('kySec4')}</span>${lk(4)}</div><div class="t-body">${f.addr?f.addr.n:''}</div><div class="t-caption muted">${f.addr?f.addr.a:''}</div></div></div>
  <button class="opt" role="checkbox" aria-checked="${f.ok}" data-act="kyok" style="margin-top:var(--space-4);align-items:flex-start"><span class="grow t-body" style="text-align:left">${t('kyConfirm')}</span><span class="tick">${ic('check',16)}</span></button>${e.ok?fmsg(t('kyConfirmErr')):''}
  ${KY.fail?`<div style="margin-top:var(--space-3)">${msg('error','triangle-alert',t('kySubErrT'),t('kySubErrB'))}</div>`:''}`; }
 return `<div class="screen-body">${kyBar(n)}<div class="content"><div style="flex:none">${body}</div></div><div class="footer">${btn(t(cta),'btn-primary '+(KY.sub?'loading':''),'data-act="kygo"')}</div></div>`;
}
function kyStatus(){
 const s=CH.kyc, bar=`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="kyhome" aria-label="${t('kyBack')}">${ic('arrow-left')}</button></div></div>`;
 if(KY.phase==='error')return `<div class="screen-body">${bar}<div class="content">${msg('error','triangle-alert',t('kyErrT'),t('ehErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="kyretry"')}</div></div></div>`;
 if(KY.phase==='loading')return `<div class="screen-body">${bar}<div class="content" aria-busy="true"><div class="sk" style="height:calc(var(--space-16)*2)"></div><div class="sk" style="height:var(--space-16);margin-top:var(--space-3)"></div></div></div>`;
 const f=KY.f, sm=`<div class="card" style="margin-top:var(--space-3)"><div class="sumrow"><span class="k t-body">${t('kyBiz')}</span><span class="v t-body">${f.biz||'Sharma Plastics'}</span></div><div class="sumrow"><span class="k t-body">GST</span><span class="v t-body">${f.gst||'07AAACS1234A1Z5'}</span></div><div class="sumrow"><span class="k t-body">PAN</span><span class="v t-body">${kyMask(f.pan||'AAACS1234A')}</span></div></div>`;
 if(s==='approved')return `<div class="screen-body">${bar}<div class="content"><div class="card empty" style="margin-top:var(--space-4)"><div class="bigtile" style="background:var(--color-success-subtle);color:var(--color-success)">${ic('circle-check',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('kyAT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('kyAB')}</p></div></div><div class="footer">${btn(t('kyAGo'),'btn-primary','data-act="kyask"')}</div></div>`;
 if(s==='rejected')return `<div class="screen-body">${bar}<div class="content"><div style="flex:none;margin-top:var(--space-3)">${msg('error','triangle-alert',t('kyRT'),t('kyRB'))}<div class="card" style="margin-top:var(--space-3)"><ul style="list-style:none" class="stack-3">${['kyRs1','kyRs2'].map(k=>`<li class="row" style="align-items:flex-start;min-height:0"><div class="tile">${ic('circle-alert',16)}</div><span class="t-body">${t(k)}</span></li>`).join('')}</ul></div><p class="t-caption muted" style="margin-top:var(--space-2)">${t('kyHhNote')}</p></div></div><div class="footer">${btn(t('kyRGo'),'btn-primary','data-act="kyfix"')}</div></div>`;
 return `<div class="screen-body">${bar}<div class="content"><div style="flex:none"><div class="card empty" style="margin-top:var(--space-4)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('clock',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('kyPT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('kyPB')}</p></div>${sm}${KY.refresh?`<p class="t-caption muted" style="text-align:center;margin-top:var(--space-3)">${t('kyPStill')}</p>`:''}</div></div><div class="footer">${btn(t('kyPHome'),'btn-primary','data-act="kyhome"')}<div style="display:flex;justify-content:center"><button class="btn btn-text ${KY.refreshing?'loading':''}" data-act="kyrefresh"><span class="lbl">${t('kyPRef')}</span></button></div></div></div>`;
}
SC.kyc=(o)=>{ if(o.set)Object.assign(KY,o.set); if(o.f)KY.f={...kyBlank(),...o.f}; if(o.ch)Object.assign(CH,o.ch); if(o.prof)CH.profile=o.prof; return KY.view==='form'?kyForm():kyStatus(); };
MAP.kyc=['kyc'];
const KF={biz:'Sharma Plastics',type:0,own:'Rakesh Sharma',gst:'07AAACS1234A1Z5',pan:'AAACS1234A',d1:'done',d2:'done',addr:{id:'k0',n:'Warehouse',a:'Plot 8, Sector 62, Noida'},ok:true};
const KJ=(step,f={},ex={})=>({set:{view:'form',step,phase:'idle',err:{},sub:false,fail:false,...ex},f,prof:'industry',hold:true});
GROUPS.push(['Customer: Industry KYC',[
 ['kyc','1 Business',KJ(1)],['kyc','1 Business: missing',KJ(1,{},{err:{biz:1,type:1,own:1}})],
 ['kyc','2 GST and PAN',KJ(2,{biz:'Sharma Plastics',type:0,own:'Rakesh'})],['kyc','2 GST and PAN: invalid',KJ(2,{gst:'12345',pan:'ABC'},{err:{gst:1,pan:1}})],
 ['kyc','3 Documents',KJ(3,KF&&{...KF,d1:'none',d2:'none'})],['kyc','3 Documents: uploading + failed',KJ(3,{...KF,d1:'up',d2:'fail'})],['kyc','3 Documents: missing',KJ(3,{...KF,d1:'done',d2:'none'},{err:{d2:1}})],
 ['kyc','4 Address',KJ(4,{...KF,addr:null})],['kyc','4 Address: none chosen',KJ(4,{...KF,addr:null},{err:{addr:1}})],
 ['kyc','5 Review',KJ(5,{...KF,ok:false})],['kyc','5 Review: not confirmed',KJ(5,{...KF,ok:false},{err:{ok:1}})],['kyc','5 Review: submitting',KJ(5,KF,{sub:true})],['kyc','5 Review: could not send',KJ(5,KF,{fail:true})],
 ['kyc','Status: under review',KJ(1,KF,{view:'status'}) ],['kyc','Status: loading',KJ(1,KF,{view:'status',phase:'loading'})],['kyc','Status: approved',KJ(1,KF,{view:'status'})],['kyc','Status: needs changes',KJ(1,KF,{view:'status'})],['kyc','Status: error',KJ(1,KF,{view:'status',phase:'error'})]
]]);
/* status jump links also need the profile KYC state */
GROUPS[GROUPS.length-1][1].forEach(j=>{ const m={'Status: under review':'pending','Status: loading':'pending','Status: approved':'approved','Status: needs changes':'rejected','Status: error':'pending'}[j[1]]; if(m)j[2].ch={kyc:m,both:true}; else j[2].ch={kyc:'none',both:true} });
const afterK=after;
after=function(name,o){ afterK(name,o); if(name==='kyc'&&KY.view==='status'&&KY.phase==='loading'&&!o.hold) later(()=>{KY.phase='idle';go('kyc',{hold:true})},900) };
function kyRe(){ const c=document.querySelector('#phone .content'), y=c?c.scrollTop:0; go('kyc',{hold:true}); const n=document.querySelector('#phone .content'); if(n)n.scrollTop=y; }
function kyOrigin(){ const f=KY.from; if(f==='cacct'){ go('cacct',{set:{phase:'idle',view:'main'},hold:true}) } else if(f==='gate'){ go('rp',{set:{step:'gate'},prof:'industry',hold:true}) } else go('chome',{set:{phase:'idle',sheet:false},hold:true}) }
function kyEntry(from){ KY.from=from; KY.err={}; KY.fail=false; KY.sub=false; KY.pick=false; CH.profile='industry'; CH.both=true;
 if(CH.kyc==='none'){ if(!KY.f.biz)KY.f=kyBlank(); KY.view='form'; KY.step=1; go('kyc',{hold:true}) } else { KY.view='status'; KY.phase='loading'; KY.refresh=false; go('kyc',{}) } }
function kyPicked(id){ const a=RP.added.find(x=>x.id===id); KY.f.addr=a?{id:a.id,n:a.n,a:a.a}:KY.f.addr; KY.view='form'; KY.step=4; KY.err={}; CH.profile='industry'; go('kyc',{hold:true}) }
function kyBackFromPicker(){ KY.view='form'; KY.step=4; go('kyc',{hold:true}) }
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='chome'&&act==='ckyc'){ e.stopImmediatePropagation(); kyEntry('chome') }
 if(cur==='rp'&&act==='rpkyc'){ e.stopImmediatePropagation(); kyEntry('gate') }
 if(cur==='cacct'&&act==='ackyc'){ e.stopImmediatePropagation(); kyEntry('cacct') }
 if(cur==='rp'&&act==='rpgate'){ }
},true);
document.addEventListener('input',e=>{
 if(cur!=='kyc')return; const id=e.target.id, f=KY.f;
 if(id==='kybiz'){f.biz=e.target.value} if(id==='kyown'){f.own=e.target.value}
 if(id==='kygst'){ e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''); f.gst=e.target.value }
 if(id==='kypan'){ e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''); f.pan=e.target.value }
});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='kyc')return; const act=a.dataset.act, f=KY.f;
 if(act==='kyhome')kyOrigin();
 if(act==='kyretry'){KY.phase='loading';go('kyc',{})}
 if(act==='kyclose')kyOrigin();
 if(act==='kyback'){ if(KY.step<=1)kyOrigin(); else {KY.step--;KY.err={};KY.fail=false;go('kyc',{hold:true})} }
 if(act==='kytype'){ f.type=+a.dataset.i; KY.err.type=0; kyRe() }
 if(act==='kydoc'){ const n=a.dataset.n; if(f['d'+n]==='up')return; f['d'+n]='up'; KY.err['d'+n]=0; kyRe(); setTimeout(()=>{ f['d'+n]='done'; if(cur==='kyc'&&KY.view==='form'&&KY.step===3)kyRe() },900) }
 if(act==='kyaddr'){ f.addr=kyAddrs().find(x=>x.id===a.dataset.id); KY.err.addr=0; kyRe() }
 if(act==='kyaddrnew'){ RP.ret='kyc'; RP.mx=.2; RP.my=.45; RP.off=false; RP.nores=false; RP.locating=false; RP.step='map'; CH.profile='industry'; go('rp',{hold:true}) }
 if(act==='kyok'){ f.ok=!f.ok; KY.err.ok=0; kyRe() }
 if(act==='kyedit'){ KY.step=+a.dataset.s; KY.err={}; go('kyc',{hold:true}) }
 if(act==='kygo'){
  const e1={}, n=KY.step;
  if(n===1){ if(!f.biz.trim())e1.biz=1; if(f.type<0)e1.type=1; if(!f.own.trim())e1.own=1 }
  if(n===2){ if(!kyGstOk(f.gst))e1.gst=1; if(!kyPanOk(f.pan))e1.pan=1 }
  if(n===3){ if(f.d1!=='done')e1.d1=1; if(f.d2!=='done')e1.d2=1 }
  if(n===4){ if(!f.addr)e1.addr=1 }
  if(n===5){ if(!f.ok)e1.ok=1 }
  if(Object.keys(e1).length){ KY.err=e1; kyRe(); return }
  KY.err={};
  if(n<5){ KY.step++; go('kyc',{hold:true}); return }
  KY.sub=true; KY.fail=false; kyRe();
  later(()=>{ KY.sub=false; CH.kyc='pending'; CH.both=true; KY.view='status'; KY.phase='idle'; KY.refresh=false; go('kyc',{hold:true}); toast(t('kyPSent')) },1300) }
 if(act==='kyrefresh'){ KY.refreshing=true; kyRe(); later(()=>{ KY.refreshing=false; KY.refresh=true; kyRe() },900) }
 if(act==='kyask'){ rpStart('chome') }
 if(act==='kyfix'){ KY.view='form'; KY.step=2; KY.err={}; if(!KY.f.biz)KY.f={...KF,gst:'',d1:'none',ok:false}; KY.f.d1='none'; KY.f.ok=false; go('kyc',{hold:true}) }
});
