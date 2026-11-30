/* ================= Customer: Request pickup (4 steps + map picker + Industry KYC gate) ================= */
P.minus=P.minus||'<path d="M5 12h14"/>';
P.tag=P.tag||'<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>';
Object.assign(S.en,{
 rpStep:'Step {a} of 4', rpClose:'Close', rpNext:'Next', rpPick:'What are you selling?', rpPickB:'Pick everything you have. A rough quantity is fine.',
 rpNextAddr:'Next: pickup address', rpNextWhen:'Next: pickup time', rpNextRev:'Next: review', rpConfirm:'Confirm pickup',
 g_paper:'Paper', g_metal:'Metal', g_plastic:'Plastic and glass', g_elec:'Electronics', g_imetal:'Metal and parts', g_iwaste:'Factory waste',
 rpUnitKg:'kg', rpUnitPc:'pieces', rpDec:'Less', rpInc:'More', rpQtyL:'Quantity of {n}',
 rpEstNone:'Pick scrap to see your estimate', rpEst:'Estimated total', rpEstN:'{c} types · about {p}',
 rpErrNone:'Pick at least one scrap type to continue.', rpErrQty:'Enter a quantity for every scrap type you picked.',
 rpLoadErrT:"We couldn't load today's rates", rpLoadErrB:'Check your internet and try again.',
 rpAddrT:'Where should we pick up?', rpAddrB:'The vendor sees only your area until they accept.', rpAddrNew:'Add a new address', rpDef:'Default',
 rpAddrErr:'Choose an address to continue.', rpAddrNoneT:'Add your pickup address', rpAddrNoneB:'Pin it on the map once. Next time it is saved for you.',
 rpMapT:'Pin your address', rpSrch:'Search area or street', rpSrchL:'Search address', rpGps:'Use my location', rpFinding:'Finding your location', rpHint:'Drag the map to move the pin.',
 rpConfAddr:'Use this location', rpOffT:'Location is off', rpOffB:'Turn on location for a precise pin, or search for your area.', rpNoT:'No results', rpNoB:'Try a nearby landmark or market.',
 rpFarT:'We are not in this area yet', rpFarB:'Pickups are open in Delhi and Noida. Move the pin or search another area.', rpFarToast:'Move the pin to Delhi or Noida to continue.',
 rpLL:'{a}° N, {b}° E',
 rpDetT:'Add address details', rpDetB:'This helps the vendor find you after they accept.', rpFlat:'House, flat or building', rpFlatPh:'For example, 14/2, 2nd floor', rpFlatErr:'Add your house or building to continue.',
 rpLabel:'Save as', rpLHome:'Home', rpLWork:'Work', rpLOther:'Other', rpLWh:'Warehouse', rpLOff:'Office', rpSaveUse:'Save and use address', rpSaving:'Saving',
 rpWhenT:'When should we come?', rpWhenB:'You can reschedule up to 2 hours before.', rpNow:'Now', rpNowS:'A vendor usually arrives in 30 to 45 minutes.', rpSched:'Schedule for later', rpSchedS:'Pick a day and a time slot.',
 rpDay:'Day', rpSlot:'Time slot', rpToday:'Today', rpTmrw:'Tomorrow', rpSlotLate:'Too soon', rpSlotNone:'Pick a time slot to continue.',
 rpRevT:'Review your pickup', rpRevB:'Check everything. The final price is set after weighing.',
 rpItems:'Scrap', rpAt:'at', rpAddr:'Address', rpWhen:'Time', rpChange:'Change',
 rpFee:'Pickup fee', rpFree:'Free', rpSub:'Scrap (estimate)', rpAuto:'New user bonus', rpAutoS:'Added automatically', rpCpn:'Coupon',
 rpCode:'Coupon code (optional)', rpCodePh:'Enter code', rpApply:'Apply', rpApplying:'Checking', rpRemove:'Remove',
 rpCodeBad:'This code is not valid. Check it and try again.', rpCodeExp:'This code has expired.', rpCodeOk:'{c} applied. You get ₹{a} extra on this pickup.',
 rpTotal:'Estimated total', rpPay:'You pay nothing to us. The vendor pays you in cash or UPI after weighing.', rpPlaceErrT:"We couldn't place your pickup", rpPlaceErrB:'Nothing was charged. Check your internet and try again.',
 rpPlaced:'Pickup requested. Finding a vendor near you.', rpPlacedS:'Pickup scheduled. We will remind you before it.',
 rpGateT:'Industry pickups need KYC first', rpGateB:'To keep factory pickups safe for everyone, we check GST and PAN before your first Industry pickup. Household pickups are not affected.',
 rpGateA:'Go to KYC', rpGateAlt:'Request a Household pickup instead', rpGateP:'Your KYC is under review. We will tell you as soon as it is approved.', rpGatePA:'See KYC status', rpGateToast:'KYC opens in the full app.',
 it_ewaste:'E-waste'
});
Object.assign(S.hi,{
 rpStep:'चरण {a} / 4', rpClose:'बंद करें', rpNext:'आगे', rpPick:'आप क्या बेच रहे हैं?', rpPickB:'जो भी आपके पास है, चुन लें। अंदाज़े से मात्रा चलेगी।',
 rpNextAddr:'आगे: पिकअप का पता', rpNextWhen:'आगे: पिकअप का समय', rpNextRev:'आगे: जाँच करें', rpConfirm:'पिकअप पक्का करें',
 g_paper:'कागज़', g_metal:'धातु', g_plastic:'प्लास्टिक और काँच', g_elec:'इलेक्ट्रॉनिक्स', g_imetal:'धातु और पुर्ज़े', g_iwaste:'फ़ैक्टरी कचरा',
 rpUnitKg:'किलो', rpUnitPc:'पीस', rpDec:'कम', rpInc:'ज़्यादा', rpQtyL:'{n} की मात्रा',
 rpEstNone:'अंदाज़ा देखने के लिए कबाड़ चुनें', rpEst:'अनुमानित कुल', rpEstN:'{c} प्रकार · लगभग {p}',
 rpErrNone:'आगे बढ़ने के लिए कम से कम एक कबाड़ चुनें।', rpErrQty:'चुने हुए हर कबाड़ की मात्रा भरें।',
 rpLoadErrT:'आज के रेट लोड नहीं हो सके', rpLoadErrB:'अपना इंटरनेट जाँचें और फिर कोशिश करें।',
 rpAddrT:'पिकअप कहाँ से करें?', rpAddrB:'वेंडर के स्वीकार करने तक उसे सिर्फ़ आपका इलाका दिखता है।', rpAddrNew:'नया पता जोड़ें', rpDef:'डिफ़ॉल्ट',
 rpAddrErr:'आगे बढ़ने के लिए एक पता चुनें।', rpAddrNoneT:'पिकअप का पता जोड़ें', rpAddrNoneB:'एक बार मैप पर पिन करें। अगली बार यह सेव मिलेगा।',
 rpMapT:'अपना पता पिन करें', rpSrch:'इलाका या सड़क खोजें', rpSrchL:'पता खोजें', rpGps:'मेरी लोकेशन', rpFinding:'आपकी लोकेशन ढूँढ रहे हैं', rpHint:'पिन हिलाने के लिए मैप को खींचें।',
 rpConfAddr:'यही लोकेशन चुनें', rpOffT:'लोकेशन बंद है', rpOffB:'सटीक पिन के लिए लोकेशन चालू करें, या अपना इलाका खोजें।', rpNoT:'कोई नतीजा नहीं', rpNoB:'पास की कोई जगह या मार्केट खोजें।',
 rpFarT:'हम अभी इस इलाके में नहीं हैं', rpFarB:'पिकअप दिल्ली और नोएडा में चालू हैं। पिन हिलाएँ या दूसरा इलाका खोजें।', rpFarToast:'आगे बढ़ने के लिए पिन दिल्ली या नोएडा में रखें।',
 rpLL:'{a}° उ, {b}° पू',
 rpDetT:'पते की जानकारी जोड़ें', rpDetB:'स्वीकार करने के बाद वेंडर को आप तक पहुँचने में आसानी होगी।', rpFlat:'मकान, फ़्लैट या बिल्डिंग', rpFlatPh:'जैसे, 14/2, दूसरी मंज़िल', rpFlatErr:'आगे बढ़ने के लिए मकान या बिल्डिंग लिखें।',
 rpLabel:'इस नाम से सेव करें', rpLHome:'घर', rpLWork:'काम की जगह', rpLOther:'दूसरा', rpLWh:'गोदाम', rpLOff:'ऑफ़िस', rpSaveUse:'सेव करें और इस्तेमाल करें', rpSaving:'सेव हो रहा है',
 rpWhenT:'हम कब आएँ?', rpWhenB:'आप 2 घंटे पहले तक समय बदल सकते हैं।', rpNow:'अभी', rpNowS:'वेंडर आमतौर पर 30 से 45 मिनट में पहुँचता है।', rpSched:'बाद के लिए तय करें', rpSchedS:'दिन और समय चुनें।',
 rpDay:'दिन', rpSlot:'समय', rpToday:'आज', rpTmrw:'कल', rpSlotLate:'बहुत जल्दी', rpSlotNone:'आगे बढ़ने के लिए समय चुनें।',
 rpRevT:'अपना पिकअप जाँचें', rpRevB:'सब देख लें। अंतिम कीमत तौल के बाद तय होगी।',
 rpItems:'कबाड़', rpAt:'पर', rpAddr:'पता', rpWhen:'समय', rpChange:'बदलें',
 rpFee:'पिकअप शुल्क', rpFree:'मुफ़्त', rpSub:'कबाड़ (अनुमान)', rpAuto:'नए ग्राहक का बोनस', rpAutoS:'अपने-आप जुड़ा', rpCpn:'कूपन',
 rpCode:'कूपन कोड (ज़रूरी नहीं)', rpCodePh:'कोड लिखें', rpApply:'लगाएँ', rpApplying:'जाँच रहे हैं', rpRemove:'हटाएँ',
 rpCodeBad:'यह कोड सही नहीं है। जाँचकर फिर कोशिश करें।', rpCodeExp:'यह कोड खत्म हो चुका है।', rpCodeOk:'{c} लग गया। इस पिकअप पर ₹{a} ज़्यादा मिलेंगे।',
 rpTotal:'अनुमानित कुल', rpPay:'आपको हमें कुछ नहीं देना। तौल के बाद वेंडर आपको नकद या UPI से भुगतान करेगा।', rpPlaceErrT:'पिकअप बुक नहीं हो सका', rpPlaceErrB:'कोई पैसा नहीं कटा। इंटरनेट जाँचें और फिर कोशिश करें।',
 rpPlaced:'पिकअप बुक हो गया। आपके पास वेंडर ढूँढ रहे हैं।', rpPlacedS:'पिकअप तय हो गया। हम पहले याद दिलाएँगे।',
 rpGateT:'इंडस्ट्री पिकअप से पहले KYC ज़रूरी है', rpGateB:'फ़ैक्टरी पिकअप सुरक्षित रखने के लिए हम आपके पहले इंडस्ट्री पिकअप से पहले GST और PAN जाँचते हैं। घर के पिकअप पर कोई असर नहीं।',
 rpGateA:'KYC पर जाएँ', rpGateAlt:'इसके बजाय घर का पिकअप बुक करें', rpGateP:'आपकी KYC की जाँच जारी है। मंज़ूर होते ही हम बता देंगे।', rpGatePA:'KYC स्थिति देखें', rpGateToast:'KYC पूरे ऐप में खुलेगी।',
 it_ewaste:'ई-वेस्ट'
});
Object.keys(CRATES).forEach(p=>CRATES[p].forEach(r=>{ ['en','hi'].forEach(l=>{ if(!S[l]['it_'+r[0]])S[l]['it_'+r[0]]=S[l]['n_'+r[0]] }) }));

const RGROUPS={household:[['g_paper',['paper','card']],['g_metal',['iron','alu','copper']],['g_plastic',['plastic','glass']],['g_elec',['ewaste','battery']]],industry:[['g_imetal',['imetal','parts']],['g_iwaste',['pack','iplastic']]]};
const RP={ret:null,step:'scrap',phase:'idle',items:{},err:'',addr:null,added:[],when:'now',day:0,slot:-1,code:'',cs:'none',placing:false,fail:false,from:'chome',
 mx:.5,my:.5,locating:false,off:false,nores:false,flat:'',lab:0,derr:false,saving:false};
const RSLOTS=['9–11 AM','11 AM–1 PM','1–3 PM','3–5 PM','5–7 PM'], RSLOTS_HI=['सुबह 9–11','सुबह 11–दोपहर 1','दोपहर 1–3','दोपहर 3–5','शाम 5–7'];
const RWD={en:['Thu','Fri','Sat','Sun','Mon'],hi:['गुरु','शुक्र','शनि','रवि','सोम']}, RDT=[12,13,14,15,16], RMON={en:'Nov',hi:'नव'};
const RPLACES=[['Lajpat Nagar Market, New Delhi',.2,.4],['Sector 18 Market, Noida',.5,.55],['Cyber Hub, Gurugram',.8,.45],['Karol Bagh, New Delhi',.15,.7]];
const rpInd=()=>CH.profile==='industry';
const rpRate=k=>(CRATES[CH.profile]||[]).find(r=>r[0]===k);
const rpStepSz=r=>r[4]==='pc'?1:(rpInd()?10:1);
const rpDef=r=>r[4]==='pc'?(rpInd()?10:2):(rpInd()?100:5);
const rpLines=()=>(CRATES[CH.profile]||[]).filter(r=>RP.items[r[0]]!==undefined).map(r=>({k:r[0],u:r[4],q:RP.items[r[0]],lo:r[1],hi:r[2],amt:Math.round((r[1]+r[2])/2*(RP.items[r[0]]||0))}));
const rpSubT=()=>rpLines().reduce((a,l)=>a+l.amt,0);
const rpBonus=()=>(!rpInd()&&CH.fresh)?50:0;
const rpCpnAmt=()=>RP.cs==='ok'?(rpInd()?200:25):0;
const rpTot=()=>rpSubT()+rpBonus()+rpCpnAmt();
const rpAddrList=()=>[...(CH.fresh?[]:CDATA[CH.profile].addr.map((a,i)=>({id:'s'+i,n:a[0],a:a[1],def:i===0}))),...RP.added.filter(a=>a.prof===CH.profile)];
const rpDayL=i=>i===0?t('rpToday'):i===1?t('rpTmrw'):RWD[lang][i];
const rpDayFull=i=>`${rpDayL(i)}, ${RDT[i]} ${RMON[lang]}`;
const rpSlotL=i=>(lang==='hi'?RSLOTS_HI:RSLOTS)[i];
const rpWhenTxt=()=>RP.when==='now'?t('rpNow'):`${rpDayFull(RP.day)}, ${rpSlotL(RP.slot)}`;
const rpQtyU=(u,q)=>`${q} ${t(u==='pc'?'rpUnitPc':'rpUnitKg')}`;
const rpZone=()=>RP.mx<.34?'Lajpat Nagar, New Delhi, Delhi 110024':RP.mx<.67?'Sector 18, Noida, Uttar Pradesh 201301':'Sector 29, Gurugram, Haryana 122001';
const rpFar=()=>RP.mx>=.67;
const rpLat=()=>28.6139+(.5-RP.my)*.12, rpLng=()=>77.2090+(RP.mx-.5)*.3;
const rpLL=()=>t('rpLL',{a:rpLat().toFixed(4),b:rpLng().toFixed(4)});
const rpStepNo={scrap:1,addr:2,map:2,det:2,when:3,rev:4};
const rpBar=(back_,n)=>`<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rpback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label">${n?t('rpStep',{a:n}):''}</span></div>${n?`<button class="icon-btn" data-act="rpclose" aria-label="${t('rpClose')}">${ic('x')}</button>`:''}</div>${n?`<div class="prog" style="margin:0 var(--space-4)"><span style="width:${n*25}%"></span></div>`:''}`;
const rpEstLine=()=>{ const l=rpLines(); return l.length?`<div class="sumrow" style="padding:0"><span class="t-body muted">${t('rpEst')}</span><span class="t-title" id="rpest">${rup(rpSubT()+rpBonus()+rpCpnAmt())}</span></div>`:`<p class="t-body muted" id="rpest0" style="text-align:center">${t('rpEstNone')}</p>` };
const rpFoot=(label,act,extra='')=>`<div class="footer">${extra}${btn(label,'btn-primary '+(extra===''&&false?'':''),`data-act="${act}"`)}</div>`;

function rpScrap(){
 if(RP.phase==='loading')return `${rpBar(0,1)}<div class="content" aria-busy="true"><div class="sk" style="height:var(--space-8);width:60%"></div>${'<div class="sk" style="height:var(--space-12);margin-top:var(--space-3)"></div>'.repeat(6)}</div>`;
 if(RP.phase==='error')return `${rpBar(0,1)}<div class="content">${msg('error','triangle-alert',t('rpLoadErrT'),t('rpLoadErrB'))}<div style="margin-top:var(--space-4)">${btn(t('ehRetry'),'btn-primary','data-act="rpretry"')}</div></div>`;
 const rows=g=>g[1].map(k=>{ const r=rpRate(k); if(!r)return ''; const on=RP.items[k]!==undefined, q=RP.items[k]||0;
  const stp=on?`<div class="rpq" style="display:flex;align-items:center;gap:var(--space-2);margin-top:var(--space-2)"><button class="icon-btn" style="border:1px solid var(--color-border-strong);border-radius:var(--radius-full)" data-act="rpdec" data-k="${k}" aria-label="${t('rpDec')}">${ic('minus',20)}</button><div class="input ${RP.err==='qty'&&q<1?'err':''}" style="width:calc(var(--space-16)*1.5)"><input class="rpin" data-k="${k}" inputmode="numeric" value="${q||''}" aria-label="${t('rpQtyL',{n:t('n_'+k)})}" ${RP.err==='qty'&&q<1?'aria-invalid="true"':''}></div><button class="icon-btn" style="border:1px solid var(--color-border-strong);border-radius:var(--radius-full)" data-act="rpinc" data-k="${k}" aria-label="${t('rpInc')}">${ic('plus',20)}</button><span class="t-body muted">${t(r[4]==='pc'?'rpUnitPc':'rpUnitKg')}</span></div>`:'';
  return `<div class="opt" role="checkbox" aria-checked="${on}" style="display:block;width:100%;text-align:left;margin-top:var(--space-2);min-height:0"><div class="row" style="align-items:center;cursor:pointer" data-act="rptog" data-k="${k}"><div class="tile">${ic('package',16)}</div><div class="grow"><div class="t-label opt-title">${t('n_'+k)}</div><div class="t-caption muted">₹${r[1]}–${r[2]} ${t(r[4]==='pc'?'rkPc':'rkKg')}</div></div><span class="tick" style="margin-left:0">${ic('check',16)}</span></div>${stp}</div>`;}).join('');
 const gs=RGROUPS[CH.profile].map(g=>`<div class="t-label muted" style="margin-top:var(--space-4)">${t(g[0])}</div>${rows(g)}`).join('');
 return `${rpBar(0,1)}<div class="content"><div style="flex:none"><h1 class="t-title-lg">${t('rpPick')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('rpPickB')}</p>${RP.err?`<div style="margin-top:var(--space-3)">${fmsg(t(RP.err==='none'?'rpErrNone':'rpErrQty'))}</div>`:''}${gs}</div></div>
  <div class="footer"><div id="rpestw">${rpEstLine()}</div>${btn(t('rpNextAddr'),'btn-primary','data-act="rpgo"')}</div>`;
}
function rpAddr(){
 const L=rpAddrList();
 const rows=L.map(a=>`<button class="opt" role="radio" aria-checked="${RP.addr===a.id}" data-act="rpaddr" data-id="${a.id}" style="margin-top:var(--space-2)"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-label opt-title">${a.n}${a.def?` <span class="t-caption muted">· ${t('rpDef')}</span>`:''}</div><div class="t-caption muted">${a.a}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('');
 const add=`<button class="row" style="width:100%;text-align:left;margin-top:var(--space-3);min-height:var(--space-12)" data-act="rpnew"><div class="tile">${ic('plus',20)}</div><span class="t-label" style="color:var(--color-primary)">${t('rpAddrNew')}</span></button>`;
 if(!L.length)return `${rpBar(0,2)}<div class="content"><div class="card empty"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic('map-pin',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rpAddrNoneT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t('rpAddrNoneB')}</p></div>${RP.err?`<div style="margin-top:var(--space-3)">${fmsg(t('rpAddrErr'))}</div>`:''}</div><div class="footer">${btn(t('rpAddrNew'),'btn-primary','data-act="rpnew"')}</div>`;
 return `${rpBar(0,2)}<div class="content"><div style="flex:none"><h1 class="t-title-lg">${t('rpAddrT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('rpAddrB')}</p>${RP.err?`<div style="margin-top:var(--space-3)">${fmsg(t('rpAddrErr'))}</div>`:''}<div role="radiogroup" aria-label="${t('rpAddrT')}" style="margin-top:var(--space-2)">${rows}</div>${add}</div></div>
  <div class="footer"><div id="rpestw">${rpEstLine()}</div>${btn(t('rpNextWhen'),'btn-primary','data-act="rpgo"')}</div>`;
}
function rpMap(){
 const far=rpFar();
 return `<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rpback" aria-label="${t('back')}">${ic('arrow-left')}</button><span class="t-label">${t('rpMapT')}</span></div></div>
 <div class="map" id="map"><div class="blk park"></div><div class="blk water"></div>
  <div class="map-search"><div class="input"><span style="padding-left:var(--space-4);display:flex">${ic('search',20)}</span><input id="q" placeholder="${t('rpSrch')}" aria-label="${t('rpSrchL')}" autocomplete="off"></div><div id="sug"></div></div>
  <button class="chip sel cur" data-act="rpgps">${ic('map-pin',16)}${t('rpGps')}</button>
  <div class="pin" id="pin" style="left:${RP.mx*100}%;top:${RP.my*100}%">${ic('map-pin',24)}</div>
  ${RP.locating?`<div class="scrimmed" role="status"><div class="spinner"></div><span class="t-label">${t('rpFinding')}</span></div>`:''}</div>
 <div class="sheet"><div class="handle"></div>
  ${RP.off?`<div style="margin-bottom:var(--space-3)">${msg('warning','triangle-alert',t('rpOffT'),t('rpOffB'))}</div>`:''}
  ${RP.nores?`<div style="margin-bottom:var(--space-3)">${msg('info','info',t('rpNoT'),t('rpNoB'))}</div>`:''}
  ${far?`<div style="margin-bottom:var(--space-3)" id="rpfar">${msg('warning','map-pin',t('rpFarT'),t('rpFarB'))}</div>`:'<div id="rpfar"></div>'}
  <div class="row" style="align-items:flex-start;min-height:0"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-body" id="maddr">${rpZone()}</div><div class="t-caption muted" id="mll">${rpLL()}</div></div></div>
  <p class="help">${t('rpHint')}</p><div style="margin-top:var(--space-3)">${btn(t('rpConfAddr'),'btn-primary','data-act="rpmapok"')}</div></div>`;
}
function rpDet(){
 const labs=rpInd()?['rpLWh','rpLOff','rpLOther']:['rpLHome','rpLWork','rpLOther'].map(x=>x==='rpLOther'?'rpLOther':x);
 return `<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rpback" aria-label="${t('back')}">${ic('arrow-left')}</button></div></div>
 <div class="content"><div style="flex:none"><h1 class="t-title-lg">${t('rpDetT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('rpDetB')}</p>
  <div class="card" style="margin-top:var(--space-4)"><div class="row" style="align-items:flex-start;min-height:0"><div class="tile">${ic('map-pin',16)}</div><div class="t-body">${rpZone()}</div></div></div>
  <div class="field" style="margin-top:var(--space-4)"><label for="rpflat">${t('rpFlat')}</label><div class="input ${RP.derr?'err':''}"><input id="rpflat" placeholder="${t('rpFlatPh')}" autocomplete="street-address" value="${RP.flat.replace(/"/g,'&quot;')}" ${RP.derr?'aria-invalid="true"':''}></div>${RP.derr?fmsg(t('rpFlatErr')):''}</div>
  <div class="t-label" style="margin-top:var(--space-4)">${t('rpLabel')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup">${labs.map((k,i)=>`<button class="chip ${RP.lab===i?'sel':''}" role="radio" aria-checked="${RP.lab===i}" data-act="rplab" data-i="${i}">${RP.lab===i?ic('check',16):''}${t(k)}</button>`).join('')}</div></div></div>
 <div class="footer">${btn(t('rpSaveUse'),'btn-primary '+(RP.saving?'loading':''),'data-act="rpdetok"')}</div>`;
}
function rpWhen(){
 const days=[0,1,2,3,4].map(i=>`<button class="chip ${RP.day===i?'sel':''}" role="radio" aria-checked="${RP.day===i}" data-act="rpday" data-i="${i}">${RP.day===i?ic('check',16):''}${rpDayL(i)} · ${RDT[i]}</button>`).join('');
 const slots=[0,1,2,3,4].map(i=>{ const late=RP.day===0&&i<2; return `<button class="chip ${RP.slot===i?'sel':''}" role="radio" aria-checked="${RP.slot===i}" ${late?'aria-disabled="true" style="opacity:.5;cursor:not-allowed"':''} data-act="rpslot" data-i="${i}" data-late="${late?1:0}">${RP.slot===i?ic('check',16):''}${rpSlotL(i)}${late?` · ${t('rpSlotLate')}`:''}</button>`}).join('');
 return `${rpBar(0,3)}<div class="content"><div style="flex:none"><h1 class="t-title-lg">${t('rpWhenT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('rpWhenB')}</p>
  <div role="radiogroup" aria-label="${t('rpWhenT')}" class="stack-3" style="margin-top:var(--space-4)">${[['now','rpNow','rpNowS','truck'],['sched','rpSched','rpSchedS','calendar']].map(([v,a,b,i])=>`<button class="opt" role="radio" aria-checked="${RP.when===v}" data-act="rpwhen" data-v="${v}"><div class="tile">${ic(i,20)}</div><div class="grow"><div class="t-label-lg opt-title">${t(a)}</div><div class="t-caption muted">${t(b)}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('')}</div>
  ${RP.when==='sched'?`<div class="t-label" style="margin-top:var(--space-4)">${t('rpDay')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup">${days}</div><div class="t-label" style="margin-top:var(--space-4)">${t('rpSlot')}</div><div class="chips" style="margin-top:var(--space-2)" role="radiogroup">${slots}</div>${RP.err==='slot'?`<div style="margin-top:var(--space-3)">${fmsg(t('rpSlotNone'))}</div>`:''}`:''}</div></div>
  <div class="footer"><div id="rpestw">${rpEstLine()}</div>${btn(t('rpNextRev'),'btn-primary','data-act="rpgo"')}</div>`;
}
function rpRev(){
 const L=rpLines(), a=rpAddrList().find(x=>x.id===RP.addr)||{n:'',a:''};
 const link=(act)=>`<button class="btn btn-text" style="height:var(--space-8);padding:0" data-act="${act}">${t('rpChange')}</button>`;
 const cs=RP.cs;
 const cpn=rpInd()?'':`<div class="field" style="margin-top:var(--space-4)"><label for="rpcode">${t('rpCode')}</label>
  ${cs==='ok'?`<div class="msg success" role="status">${ic('circle-check',20)}<div><div class="mb">${t('rpCodeOk',{c:RP.code.toUpperCase(),a:rpCpnAmt()})}</div><button class="btn btn-text" style="height:var(--space-8);padding:0" data-act="rpcrm">${t('rpRemove')}</button></div></div>`:
  `<div style="display:flex;gap:var(--space-2);align-items:flex-start"><div class="input ${cs==='bad'||cs==='exp'?'err':''}" style="flex:1"><span class="prefix" style="border-right:0;padding-right:0">${ic('tag',20)}</span><input id="rpcode" placeholder="${t('rpCodePh')}" autocapitalize="characters" autocomplete="off" value="${RP.code.replace(/"/g,'&quot;')}" ${cs==='bad'||cs==='exp'?'aria-invalid="true"':''}></div><button class="btn btn-secondary ${cs==='checking'?'loading':''}" style="width:auto;padding:0 var(--space-4)" data-act="rpapply"><span class="lbl">${t(cs==='checking'?'rpApplying':'rpApply')}</span></button></div>${cs==='bad'?fmsg(t('rpCodeBad')):cs==='exp'?fmsg(t('rpCodeExp')):''}`}</div>`;
 return `${rpBar(0,4)}<div class="content"><div style="flex:none"><h1 class="t-title-lg">${t('rpRevT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-1)">${t('rpRevB')}</p>
  <div class="card" style="margin-top:var(--space-4)">
   <div class="sumrow" style="align-items:center"><span class="t-label">${t('rpItems')}</span>${link('rpedit1')}</div>
   ${L.map(l=>`<div class="sumrow"><span class="k t-body" style="color:var(--color-text)">${t('n_'+l.k)} <span class="muted">· ${rpQtyU(l.u,l.q)}</span></span><span class="v t-body">${rup(l.amt)}</span></div>`).join('')}</div>
  <div class="card" style="margin-top:var(--space-3)">
   <div class="sumrow" style="align-items:center"><span class="t-label">${t('rpAddr')}</span>${link('rpedit2')}</div><div class="t-body">${a.n}</div><div class="t-caption muted">${a.a}</div>
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-2)"><div class="sumrow" style="align-items:center"><span class="t-label">${t('rpWhen')}</span>${link('rpedit3')}</div><div class="t-body">${rpWhenTxt()}</div></div></div>
  ${cpn}
  <div class="card" style="margin-top:var(--space-4)">
   <div class="sumrow"><span class="k t-body">${t('rpSub')}</span><span class="v t-body">${rup(rpSubT())}</span></div>
   <div class="sumrow"><span class="k t-body">${t('rpFee')}</span><span class="v t-body">${t('rpFree')}</span></div>
   ${rpBonus()?`<div class="sumrow"><span class="k t-body" style="color:var(--color-text)">${t('rpAuto')} <span class="schip" style="background:var(--color-success-subtle);color:var(--color-success);margin-left:var(--space-1)">${t('rpAutoS')}</span></span><span class="v t-body" style="color:var(--color-success)">+${rup(rpBonus())}</span></div>`:''}
   ${rpCpnAmt()?`<div class="sumrow"><span class="k t-body">${t('rpCpn')}</span><span class="v t-body" style="color:var(--color-success)">+${rup(rpCpnAmt())}</span></div>`:''}
   <div class="sec" style="margin-top:var(--space-2);padding-top:var(--space-3)"><div class="sumrow" style="align-items:center"><span class="t-label-lg">${t('rpTotal')}</span><span class="t-title">${rup(rpTot())}</span></div></div></div>
  <div style="margin-top:var(--space-3)">${RP.fail?msg('error','triangle-alert',t('rpPlaceErrT'),t('rpPlaceErrB')):msg('info','info','',t('rpPay')).replace('<div class="mt"></div>','')}</div></div></div>
  <div class="footer">${btn(t('rpConfirm'),'btn-primary '+(RP.placing?'loading':''),'data-act="rpplace"')}</div>`;
}
function rpGate(){
 const pend=CH.kyc==='pending';
 return `<div class="bar"><div style="display:flex;align-items:center"><button class="icon-btn" data-act="rpback" aria-label="${t('back')}">${ic('arrow-left')}</button></div></div>
 <div class="content"><div class="card empty" style="margin-top:var(--space-4)"><div class="bigtile" style="background:var(--color-surface-sunken)">${ic(pend?'clock':'shield-check',32)}</div><div class="t-title" style="margin-top:var(--space-3)">${t('rpGateT')}</div><p class="t-body muted" style="margin:var(--space-1) 0 0">${t(pend?'rpGateP':'rpGateB')}</p></div></div>
 <div class="footer">${btn(t(pend?'rpGatePA':'rpGateA'),'btn-primary','data-act="rpkyc"')}<div style="display:flex;justify-content:center"><button class="btn btn-text" data-act="rpasHH">${t('rpGateAlt')}</button></div></div>`;
}
SC.rp=(o)=>{
 if(o.set)Object.assign(RP,o.set); if(o.prof)CH.profile=o.prof; if(o.ch)Object.assign(CH,o.ch);
 const f={scrap:rpScrap,addr:rpAddr,map:rpMap,det:rpDet,when:rpWhen,rev:rpRev,gate:rpGate}[RP.step];
 return `<div class="screen-body">${f()}</div>`;
};
MAP.rp=['rp'];
const RPS={items:{paper:5,iron:8},addr:'s0'};
GROUPS.push(['Customer: Request pickup',[
 ['rp','1 Scrap: loading',{set:{step:'scrap',phase:'loading',items:{},err:'',addr:null,when:'now',cs:'none',fail:false,placing:false,code:''},prof:'household',ch:{fresh:false,kyc:'approved'},hold:true}],
 ['rp','1 Scrap: nothing picked',{set:{step:'scrap',phase:'idle',items:{},err:'',addr:null},prof:'household',hold:true}],
 ['rp','1 Scrap: picked, live estimate',{set:{step:'scrap',phase:'idle',items:{paper:5,iron:8,ewaste:2},err:'',addr:null},prof:'household',hold:true}],
 ['rp','1 Scrap: error, no pick',{set:{step:'scrap',phase:'idle',items:{},err:'none'},prof:'household',hold:true}],
 ['rp','1 Scrap: missing quantity',{set:{step:'scrap',phase:'idle',items:{paper:0,iron:8},err:'qty'},prof:'household',hold:true}],
 ['rp','1 Scrap: rates failed',{set:{step:'scrap',phase:'error',items:{},err:''},prof:'household',hold:true}],
 ['rp','1 Scrap: Industry',{set:{step:'scrap',phase:'idle',items:{imetal:300,parts:12},err:''},prof:'industry',ch:{kyc:'approved'},hold:true}],
 ['rp','2 Address: saved list',{set:{step:'addr',phase:'idle',items:RPS.items,err:'',addr:'s0'},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','2 Address: none yet',{set:{step:'addr',phase:'idle',items:RPS.items,err:'',addr:null},prof:'household',ch:{fresh:true},hold:true}],
 ['rp','2 Address: map picker',{set:{step:'map',mx:.2,my:.45,locating:false,off:false,nores:false},prof:'household',hold:true}],
 ['rp','2 Address: finding location',{set:{step:'map',locating:true,off:false,nores:false},prof:'household',hold:true}],
 ['rp','2 Address: location off',{set:{step:'map',mx:.5,my:.5,locating:false,off:true,nores:false},prof:'household',hold:true}],
 ['rp','2 Address: no search result',{set:{step:'map',locating:false,off:false,nores:true},prof:'household',hold:true}],
 ['rp','2 Address: outside service area',{set:{step:'map',mx:.85,my:.45,locating:false,off:false,nores:false},prof:'household',hold:true}],
 ['rp','2 Address: details',{set:{step:'det',flat:'',derr:false,saving:false,mx:.2,my:.45},prof:'household',hold:true}],
 ['rp','2 Address: details missing',{set:{step:'det',flat:'',derr:true,saving:false},prof:'household',hold:true}],
 ['rp','3 Time: Now',{set:{step:'when',when:'now',err:'',addr:'s0'},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','3 Time: Schedule',{set:{step:'when',when:'sched',day:1,slot:2,err:''},prof:'household',hold:true}],
 ['rp','3 Time: today, early slots closed',{set:{step:'when',when:'sched',day:0,slot:-1,err:'slot'},prof:'household',hold:true}],
 ['rp','4 Review',{set:{step:'rev',when:'sched',day:1,slot:2,items:RPS.items,addr:'s0',cs:'none',code:'',fail:false,placing:false},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','4 Review: New user bonus (auto)',{set:{step:'rev',when:'now',items:RPS.items,addr:'s0',cs:'none',code:'',fail:false,placing:false},prof:'household',ch:{fresh:true},hold:true}],
 ['rp','4 Review: coupon applied',{set:{step:'rev',when:'now',items:RPS.items,addr:'s0',cs:'ok',code:'EXTRA25',fail:false,placing:false},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','4 Review: coupon invalid',{set:{step:'rev',cs:'bad',code:'HELLO',fail:false,placing:false},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','4 Review: coupon expired',{set:{step:'rev',cs:'exp',code:'OLD10',fail:false,placing:false},prof:'household',ch:{fresh:false},hold:true}],
 ['rp','4 Review: placing',{set:{step:'rev',cs:'none',code:'',fail:false,placing:true},prof:'household',hold:true}],
 ['rp','4 Review: could not place',{set:{step:'rev',cs:'none',code:'',fail:true,placing:false},prof:'household',hold:true}],
 ['rp','Industry: KYC not started',{set:{step:'gate'},prof:'industry',ch:{kyc:'none'},hold:true}],
 ['rp','Industry: KYC pending',{set:{step:'gate'},prof:'industry',ch:{kyc:'pending'},hold:true}]
]]);
const afterP=after;
after=function(name,o){ afterP(name,o);
 if(name!=='rp')return;
 if(RP.step==='scrap'&&RP.phase==='loading'&&!o.hold) later(()=>{RP.phase='idle';rpRe()},900);
 if(RP.step==='map'){
  const map=document.getElementById('map'), pin=document.getElementById('pin'); if(!map)return;
  const upd=()=>{ pin.style.left=RP.mx*100+'%'; pin.style.top=RP.my*100+'%'; document.getElementById('maddr').textContent=rpZone(); document.getElementById('mll').textContent=rpLL();
   const far=rpFar(), fe=document.getElementById('rpfar'); fe.innerHTML=far?msg('warning','map-pin',t('rpFarT'),t('rpFarB')):''; fe.style.marginBottom=far?'var(--space-3)':'0'; };
  const pos=e=>{ const r=map.getBoundingClientRect(); RP.mx=Math.min(.98,Math.max(.02,(e.clientX-r.left)/r.width)); RP.my=Math.min(.95,Math.max(.1,(e.clientY-r.top)/r.height)); RP.off=false; RP.nores=false; upd() };
  let drag=false;
  map.addEventListener('pointerdown',e=>{ if(e.target.closest('.map-search,.cur'))return; drag=true; map.setPointerCapture(e.pointerId); pos(e) });
  map.addEventListener('pointermove',e=>{ if(drag)pos(e) }); map.addEventListener('pointerup',()=>drag=false);
  const q=document.getElementById('q'), sug=document.getElementById('sug');
  q.addEventListener('input',()=>{ const v=q.value.trim().toLowerCase(); if(!v){sug.innerHTML='';return}
   const hits=RPLACES.filter(p=>p[0].toLowerCase().includes(v));
   sug.innerHTML=`<div class="sug">${hits.length?hits.map(p=>`<button data-place="${RPLACES.indexOf(p)}">${ic('map-pin',16)}<span>${p[0]}</span></button>`).join(''):`<div class="t-body muted" style="padding:var(--space-3) var(--space-4)">${t('rpNoT')}</div>`}</div>`;
   sug.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{ const p=RPLACES[b.dataset.place]; RP.mx=p[1]; RP.my=p[2]; sug.innerHTML=''; q.value=p[0]; upd() }); });
  if(RP.locating&&!o.hold) {}
  if(RP.locating) later(()=>{ RP.locating=false; RP.mx=.22; RP.my=.45; rpRe() },1000);
 }
};
function rpRe(){ const c=document.querySelector('#phone .content'), y=c?c.scrollTop:0; go('rp',{hold:true}); const n=document.querySelector('#phone .content'); if(n)n.scrollTop=y; }
function rpLive(){ const w=document.getElementById('rpestw'); if(w)w.innerHTML=rpEstLine(); }
const rpOrigin=()=>{ const f=RP.from; if(f==='crates')go('crates',{hold:true}); else if(f==='corders')go('corders',{hold:true}); else go('chome',{set:{phase:'idle',sheet:false},hold:true}) };
const rpStart=from=>{
 RP.from=from; RP.items={}; RP.err=''; RP.addr=null; RP.when='now'; RP.day=0; RP.slot=-1; RP.code=''; RP.cs='none'; RP.placing=false; RP.fail=false; RP.added=[];
 if(rpInd()&&CH.kyc!=='approved'){ RP.step='gate'; go('rp',{hold:true}); return }
 const L=rpAddrList(); if(L.length)RP.addr=L[0].id;
 RP.step='scrap'; RP.phase='loading'; go('rp',{});
};
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a)return; const act=a.dataset.act;
 if(cur==='chome'&&act==='cask'){ e.stopImmediatePropagation(); rpStart('chome') }
 if(cur==='crates'&&act==='rkcta'){ e.stopImmediatePropagation(); rpStart('crates') }
 if(cur==='corders'&&act==='coask'){ e.stopImmediatePropagation(); rpStart('corders') }
},true);
document.addEventListener('input',e=>{
 if(cur!=='rp')return;
 if(e.target.classList.contains('rpin')){ const v=e.target.value.replace(/\D/g,'').slice(0,4); e.target.value=v; RP.items[e.target.dataset.k]=+v||0; if(RP.err)RP.err=''; rpLive() }
 if(e.target.id==='rpflat'){ RP.flat=e.target.value; }
 if(e.target.id==='rpcode'){ RP.code=e.target.value; if(RP.cs==='bad'||RP.cs==='exp'){RP.cs='none'} }
});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||cur!=='rp')return; const act=a.dataset.act, k=a.dataset.k;
 const fire=()=>{ e.stopImmediatePropagation() };
 if(act==='rpback'&&RP.ret&&(RP.step==='map')){ RP.ret=null; kyBackFromPicker(); return }
 if(act==='rpback'){ const m={scrap:null,addr:'scrap',when:'addr',rev:'when',gate:null,map:'addr',det:'map'}[RP.step]; if(m){RP.err='';RP.step=m;go('rp',{hold:true})} else rpOrigin() }
 if(act==='rpclose')rpOrigin();
 if(act==='rpretry'){RP.phase='loading';go('rp',{})}
 if(act==='rptog'){ if(RP.items[k]!==undefined)delete RP.items[k]; else RP.items[k]=rpDef(rpRate(k)); RP.err=''; rpRe() }
 if(act==='rpinc'||act==='rpdec'){ const r=rpRate(k), s=rpStepSz(r); let q=(RP.items[k]||0)+(act==='rpinc'?s:-s); RP.items[k]=Math.max(0,Math.min(9999,q)); RP.err=''; const inp=document.querySelector(`.rpin[data-k="${k}"]`); if(inp)inp.value=RP.items[k]||''; rpLive() }
 if(act==='rpaddr'){ RP.addr=a.dataset.id; RP.err=''; rpRe() }
 if(act==='rpnew'){ RP.mx=.2; RP.my=.45; RP.off=false; RP.nores=false; RP.locating=false; RP.step='map'; go('rp',{hold:true}) }
 if(act==='rpgps'){ RP.locating=true; RP.off=false; go('rp',{hold:false}) }
 if(act==='rpmapok'){ if(rpFar()){toast(t('rpFarToast'));return} RP.flat=''; RP.derr=false; RP.saving=false; RP.lab=0; RP.step='det'; go('rp',{hold:true}) }
 if(act==='rplab'){ RP.lab=+a.dataset.i; rpRe() }
 if(act==='rpdetok'){ if(!RP.flat.trim()){RP.derr=true;rpRe();return} RP.saving=true; rpRe();
  later(()=>{ const labs=rpInd()?['rpLWh','rpLOff','rpLOther']:['rpLHome','rpLWork','rpLOther']; const id='n'+Date.now(); RP.added.push({id,prof:CH.profile,n:t(labs[RP.lab]),a:RP.flat.trim()+', '+rpZone().split(',')[0],def:false}); RP.addr=id; RP.saving=false; if(RP.ret){ RP.ret=null; kyPicked(id); return } RP.step='addr'; RP.err=''; go('rp',{hold:true}) },800) }
 if(act==='rpwhen'){ RP.when=a.dataset.v; RP.err=''; rpRe() }
 if(act==='rpday'){ RP.day=+a.dataset.i; if(RP.day===0&&RP.slot<2)RP.slot=-1; RP.err=''; rpRe() }
 if(act==='rpslot'){ if(a.dataset.late==='1')return; RP.slot=+a.dataset.i; RP.err=''; rpRe() }
 if(act==='rpgo'){
  if(RP.step==='scrap'){ const l=rpLines(); if(!l.length){RP.err='none';rpRe();return} if(l.some(x=>x.q<1)){RP.err='qty';rpRe();return} RP.err=''; RP.step='addr'; go('rp',{hold:true}) }
  else if(RP.step==='addr'){ if(!RP.addr||!rpAddrList().some(x=>x.id===RP.addr)){RP.err='addr';rpRe();return} RP.err=''; RP.step='when'; go('rp',{hold:true}) }
  else if(RP.step==='when'){ if(RP.when==='sched'&&RP.slot<0){RP.err='slot';rpRe();return} RP.err=''; RP.step='rev'; go('rp',{hold:true}) }
 }
 if(act==='rpedit1'||act==='rpedit2'||act==='rpedit3'){ RP.step={rpedit1:'scrap',rpedit2:'addr',rpedit3:'when'}[act]; RP.phase='idle'; go('rp',{hold:true}) }
 if(act==='rpapply'){ const v=(document.getElementById('rpcode').value||'').trim(); RP.code=v; if(!v){RP.cs='bad';rpRe();return} RP.cs='checking'; rpRe();
  later(()=>{ const u=v.toUpperCase(); RP.cs=u==='EXTRA25'?'ok':u==='OLD10'?'exp':'bad'; rpRe() },800) }
 if(act==='rpcrm'){ RP.cs='none'; RP.code=''; rpRe() }
 if(act==='rpplace'){ RP.placing=true; RP.fail=false; rpRe();
  later(()=>{
   const lines=rpLines(), ad=rpAddrList().find(x=>x.id===RP.addr), now=RP.when==='now';
   const ord={id:'n'+Date.now(),seg:'up',st:now?'search':'sched',when:now?t('rpNow'):rpWhenTxt(),addr:(ad?ad.a:''),items:lines.map(l=>[l.k,l.q,l.u,0]),total:rpTot(),vendor:''};
   (CORD[CH.profile]=CORD[CH.profile]||[]).unshift(ord);
   RP.placing=false; CH.fresh=false; CH.order=now?'search':null; CH.sheet=false; CH.phase='idle';
   go('chome',{hold:true}); toast(t(now?'rpPlaced':'rpPlacedS')) },1300) }
 if(act==='rpkyc')toast(t('rpGateToast'));
 if(act==='rpasHH'){ CH.profile='household'; rpStart(RP.from) }
});
