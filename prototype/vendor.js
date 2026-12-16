/* Vendor app (Vendor Scrapwale) first-open flow. Extends flow-base.js (splash, onboarding, language, sign-in, WhatsApp code). */
AFTER_AUTH='serve';
const VS={
en:{
 wt:'Welcome to Vendor Scrapwale', wb:'Sign in to get pickup requests from customers near your shop.',
 p1:'Pickup requests near your shop', p2:'You set your own buying rates', p3:'No commission on any pickup',
 o1t:'Pickup requests near your shop', o1b:'Customers nearby ask for a pickup. Accept the ones that suit you.',
 vm1a:'New pickup request', vm1b:'Est. ₹420', vm1c:'1.2 km away · Paper, Iron', vm1d:'Offer ends in 0:45',
 o2t:'You set your buying rates', o2b:'Choose the price you pay for each scrap type. Customers see it before they book.', vm2:'Your rate',
 o3t:'One plan. No commission.', o3b:'You pay only the plan fee. We take no cut from any pickup.', vm3a:'Commission on pickups', vm3b:'Pickups this month',
 svT:'Who do you buy scrap from?', svB:'Pick the customers you want requests from.',
 svH:'Homes selling paper, iron, plastic and e-waste', svI:'Businesses with regular pickups. Needs GST details.', svBo:'Take requests from homes and businesses. Needs GST details.', both:'Both',
 step:'Step {n} of {m}',
 w1t:'Shop details', w1b:'Customers see your shop name when you accept a pickup.',
 shop:'Shop name', shopPh:'Sharma Scrap Traders', shopE:'Enter your shop name.',
 owner:'Owner name', ownerH:'Filled from your Google profile. You can edit it.', ownerE:"Enter the owner's name.",
 contact:'Contact number', contactH:'Customers and our team may call this number.',
 loc:'Shop location', locBtn:'Set shop location', locSet:'Change', locE:'Set your shop location on the map.',
 photo:'Shop photo', upHint:'Take a photo or choose from gallery', upDone:'Added. Tap to replace', upBusy:'Uploading…', photoE:'Add a photo of your shop front.',
 w2t:'What scrap do you buy?', w2b:'Select every type you accept. You set your rates after approval.',
 gH:'Household scrap', gI:'Industry scrap', sel:'Selected: {n}', catE:'Choose at least one type.',
 c_paper:'Paper', c_card:'Cardboard', c_plastic:'Plastic', c_iron:'Iron', c_alu:'Aluminium', c_copper:'Copper', c_ewaste:'E-waste', c_glass:'Glass', c_battery:'Batteries',
 c_imetal:'Industrial metal', c_pack:'Packaging waste', c_parts:'Machine parts', c_iplastic:'Factory plastic',
 w3t:'Identity and bank', w3b:'We check these once. Bank details are used to verify you and for any payouts or refunds.',
 idp:'Owner ID proof', idpH:'Aadhaar, driving licence or voter ID. All four corners must show.', idpE:'Add your ID proof.',
 bank:'Bank account', holder:'Account holder name', holderE:"Enter the account holder's name.", acc:'Account number', accE:'Enter a valid account number (9 to 18 digits).', ifsc:'IFSC code', ifscE:'Enter a valid IFSC code, like SBIN0001234.',
 w4t:'Business documents', w4b:'Needed because you buy from businesses.',
 biz:'Registered business name', bizPh:'Sharma Traders Pvt Ltd', bizE:'Enter the registered business name.',
 gst:'GST number', gstE:'Enter a valid 15-character GST number.', pan:'PAN number', panE:'Enter a valid PAN, like ABCDE1234F.',
 gstDoc:'GST certificate', panDoc:'PAN card', docE:'Add this document.',
 w5t:'Review and submit', w5b:'Check everything. Tap Edit to change a section.',
 sShop:'Shop', sCats:'Scrap you buy', sId:'Identity and bank', sBiz:'Business', edit:'Edit', fix:'Needs fix',
 serveL:'Serving', addr:'Address', idDone:'ID proof added', docDone:'Added', submit:'Submit for review', resubmit:'Resubmit', reviewTime:'We review within 1 business day and message you on WhatsApp.',
 pdT:'Your details are under review', pdB:'We check every shop before pickups start. This usually takes 1 business day.',
 n1:'We check your documents', n2:'We message you on WhatsApp with the result', n3:'You activate your account and start getting requests',
 check:'Check status', still:"Still under review. We'll message you.", help:'Get help on WhatsApp', helpT:'Opening WhatsApp support…',
 rjT:"We couldn't approve your details yet", rjB:'Fix the points below. Everything else you entered is saved.',
 r1:'The ID proof is hard to read. Upload a clearer photo.', r2:'The shop photo is blurry. Add a clear photo of the shop front.', r3:"The GST number doesn't match the certificate.", fixGo:'Fix and resubmit',
 apT:"You're approved", apBf:'Your shop is verified. One last step: choose a plan to start receiving pickup requests.', apBn:'Your shop is verified. You can start receiving pickup requests now.', plans:'Choose a plan', golive:'Go live',
 plT:'Choose your plan', plB:'No commission on any pickup. You pay only this fee.', mo:'Monthly', moS:'per month', yr:'Yearly', yrS:'per year', save:'Saves ₹989', pay:'Pay ₹{a}',
 payInfo:'Pay securely with UPI, card or net banking.', payFT:"Payment didn't go through", payFB:'Your plan is not active yet. Try again or use another payment method.',
 welH:'स्वागत है, राजेश जी!', welS:'Your shop is live. Pickup requests near {s} will show up here.', home:'Go to Home', endV:'Home is the next flow.',
 map:'Shop location', srch:'Search area or landmark', cur:'Use current location', hint:'Drag the pin to your shop door.', conf:'Confirm location', finding:'Finding your location…',
 offT:'Location is off', offB:'Search or drag the pin instead.', noT:'No places found', noB:'Try a nearby landmark or drag the pin.', ll:'Lat {a}, Long {b}'
},
hi:{
 wt:'Vendor Scrapwale में आपका स्वागत है', wb:'अपनी दुकान के पास के ग्राहकों से पिकअप रिक्वेस्ट पाने के लिए साइन इन करें।',
 p1:'आपकी दुकान के पास पिकअप रिक्वेस्ट', p2:'खरीद के रेट आप खुद तय करें', p3:'किसी भी पिकअप पर कमीशन नहीं',
 o1t:'आपकी दुकान के पास पिकअप रिक्वेस्ट', o1b:'आस-पास के ग्राहक पिकअप माँगते हैं। जो आपको ठीक लगे, उसे स्वीकार करें।',
 vm1a:'नया पिकअप रिक्वेस्ट', vm1b:'अनुमानित ₹420', vm1c:'1.2 किमी दूर · कागज़, लोहा', vm1d:'ऑफ़र 0:45 में खत्म',
 o2t:'खरीद के रेट आप तय करें', o2b:'हर कबाड़ के लिए अपना खरीद रेट चुनें। बुक करने से पहले ग्राहक इसे देखते हैं।', vm2:'आपका रेट',
 o3t:'एक प्लान। कोई कमीशन नहीं।', o3b:'आप सिर्फ़ प्लान की फ़ीस देते हैं। किसी भी पिकअप पर हमारा कोई हिस्सा नहीं।', vm3a:'पिकअप पर कमीशन', vm3b:'इस महीने की पिकअप',
 svT:'आप किससे कबाड़ खरीदते हैं?', svB:'जिन ग्राहकों से रिक्वेस्ट चाहिए, उन्हें चुनें।',
 svH:'कागज़, लोहा, प्लास्टिक और ई-वेस्ट बेचने वाले घर', svI:'नियमित पिकअप वाले बिज़नेस। GST जानकारी ज़रूरी।', svBo:'घर और बिज़नेस दोनों से रिक्वेस्ट लें। GST जानकारी ज़रूरी।', both:'दोनों',
 step:'चरण {n}/{m}',
 w1t:'दुकान की जानकारी', w1b:'पिकअप स्वीकार करने पर ग्राहक आपकी दुकान का नाम देखते हैं।',
 shop:'दुकान का नाम', shopPh:'शर्मा स्क्रैप ट्रेडर्स', shopE:'दुकान का नाम डालें।',
 owner:'मालिक का नाम', ownerH:'आपकी Google प्रोफ़ाइल से भरा गया। आप बदल सकते हैं।', ownerE:'मालिक का नाम डालें।',
 contact:'संपर्क नंबर', contactH:'ग्राहक और हमारी टीम इस नंबर पर कॉल कर सकते हैं।',
 loc:'दुकान की लोकेशन', locBtn:'दुकान की लोकेशन चुनें', locSet:'बदलें', locE:'नक्शे पर दुकान की लोकेशन चुनें।',
 photo:'दुकान की फ़ोटो', upHint:'फ़ोटो लें या गैलरी से चुनें', upDone:'जुड़ गई। बदलने के लिए दबाएँ', upBusy:'अपलोड हो रहा है…', photoE:'दुकान के सामने की फ़ोटो जोड़ें।',
 w2t:'आप कौन सा कबाड़ खरीदते हैं?', w2b:'जितने प्रकार खरीदते हैं, सब चुनें। रेट आप अप्रूवल के बाद तय करेंगे।',
 gH:'घरेलू कबाड़', gI:'इंडस्ट्री कबाड़', sel:'चुने गए: {n}', catE:'कम से कम एक प्रकार चुनें।',
 c_paper:'कागज़', c_card:'गत्ता', c_plastic:'प्लास्टिक', c_iron:'लोहा', c_alu:'एल्युमिनियम', c_copper:'तांबा', c_ewaste:'ई-वेस्ट', c_glass:'काँच', c_battery:'बैटरी',
 c_imetal:'इंडस्ट्रियल धातु', c_pack:'पैकेजिंग कचरा', c_parts:'मशीन के पुर्ज़े', c_iplastic:'फ़ैक्टरी प्लास्टिक',
 w3t:'पहचान और बैंक', w3b:'हम इन्हें एक बार जाँचते हैं। बैंक जानकारी आपकी पहचान और किसी भी भुगतान या रिफ़ंड के लिए है।',
 idp:'मालिक का ID प्रूफ़', idpH:'आधार, ड्राइविंग लाइसेंस या वोटर ID। चारों कोने दिखने चाहिए।', idpE:'अपना ID प्रूफ़ जोड़ें।',
 bank:'बैंक खाता', holder:'खाताधारक का नाम', holderE:'खाताधारक का नाम डालें।', acc:'खाता संख्या', accE:'सही खाता संख्या डालें (9 से 18 अंक)।', ifsc:'IFSC कोड', ifscE:'सही IFSC कोड डालें, जैसे SBIN0001234।',
 w4t:'बिज़नेस दस्तावेज़', w4b:'यह ज़रूरी है क्योंकि आप बिज़नेस से खरीदते हैं।',
 biz:'पंजीकृत बिज़नेस का नाम', bizPh:'शर्मा ट्रेडर्स प्रा. लि.', bizE:'पंजीकृत बिज़नेस का नाम डालें।',
 gst:'GST नंबर', gstE:'सही 15 अक्षर का GST नंबर डालें।', pan:'PAN नंबर', panE:'सही PAN डालें, जैसे ABCDE1234F।',
 gstDoc:'GST सर्टिफ़िकेट', panDoc:'PAN कार्ड', docE:'यह दस्तावेज़ जोड़ें।',
 w5t:'देखें और सबमिट करें', w5b:'सब कुछ जाँच लें। बदलने के लिए एडिट दबाएँ।',
 sShop:'दुकान', sCats:'आप जो कबाड़ खरीदते हैं', sId:'पहचान और बैंक', sBiz:'बिज़नेस', edit:'एडिट', fix:'ठीक करें',
 serveL:'किससे खरीदते हैं', addr:'पता', idDone:'ID प्रूफ़ जुड़ गया', docDone:'जुड़ गया', submit:'रिव्यू के लिए भेजें', resubmit:'दोबारा भेजें', reviewTime:'हम 1 कार्य दिवस में रिव्यू करके WhatsApp पर बताएँगे।',
 pdT:'आपकी जानकारी रिव्यू में है', pdB:'पिकअप शुरू होने से पहले हम हर दुकान जाँचते हैं। आमतौर पर 1 कार्य दिवस लगता है।',
 n1:'हम आपके दस्तावेज़ जाँचते हैं', n2:'नतीजा हम WhatsApp पर बताते हैं', n3:'आप अकाउंट चालू करते हैं और रिक्वेस्ट पाना शुरू करते हैं',
 check:'स्टेटस देखें', still:'अभी रिव्यू में है। हम आपको मैसेज करेंगे।', help:'WhatsApp पर मदद लें', helpT:'WhatsApp सपोर्ट खुल रहा है…',
 rjT:'हम अभी आपकी जानकारी अप्रूव नहीं कर सके', rjB:'नीचे दिए बिंदु ठीक करें। बाकी जो भरा है, वह सेव है।',
 r1:'ID प्रूफ़ पढ़ना मुश्किल है। साफ़ फ़ोटो डालें।', r2:'दुकान की फ़ोटो धुंधली है। दुकान के सामने की साफ़ फ़ोटो जोड़ें।', r3:'GST नंबर सर्टिफ़िकेट से मेल नहीं खाता।', fixGo:'ठीक करके दोबारा भेजें',
 apT:'आप अप्रूव हो गए', apBf:'आपकी दुकान वेरिफ़ाई हो गई। आख़िरी कदम: पिकअप रिक्वेस्ट पाने के लिए प्लान चुनें।', apBn:'आपकी दुकान वेरिफ़ाई हो गई। अब आप पिकअप रिक्वेस्ट पा सकते हैं।', plans:'प्लान चुनें', golive:'शुरू करें',
 plT:'अपना प्लान चुनें', plB:'किसी भी पिकअप पर कमीशन नहीं। आप सिर्फ़ यह फ़ीस देते हैं।', mo:'मासिक', moS:'हर महीने', yr:'सालाना', yrS:'हर साल', save:'₹989 की बचत', pay:'₹{a} चुकाएँ',
 payInfo:'UPI, कार्ड या नेट बैंकिंग से सुरक्षित भुगतान करें।', payFT:'भुगतान पूरा नहीं हुआ', payFB:'आपका प्लान अभी चालू नहीं है। फिर कोशिश करें या दूसरा तरीका चुनें।',
 welH:'स्वागत है, राजेश जी!', welS:'आपकी दुकान चालू है। {s} के पास की पिकअप रिक्वेस्ट यहाँ दिखेंगी।', home:'होम पर जाएँ', endV:'होम अगला फ़्लो है।',
 map:'दुकान की लोकेशन', srch:'इलाका या लैंडमार्क खोजें', cur:'मौजूदा लोकेशन इस्तेमाल करें', hint:'पिन को अपनी दुकान के दरवाज़े तक खींचें।', conf:'लोकेशन पक्की करें', finding:'आपकी लोकेशन ढूँढी जा रही है…',
 offT:'लोकेशन बंद है', offB:'खोजें या पिन खींचकर चुनें।', noT:'कोई जगह नहीं मिली', noB:'पास का लैंडमार्क खोजें या पिन खींचें।', ll:'अक्षांश {a}, देशांतर {b}'
}};
Object.assign(S.en,VS.en); Object.assign(S.hi,VS.hi);

window.OB_MOCKS=()=>[
 `<div class="card"><div class="row"><div class="tile">${ic('truck',20)}</div><div class="grow"><div class="t-label">${t('vm1a')}</div><div class="t-caption muted">${t('vm1c')}</div></div></div><div class="t-display" style="margin-top:var(--space-2)">${t('vm1b')}</div><div class="t-caption muted">${t('vm1d')}</div></div>`,
 `<div class="card">${[['paper','13'],['iron','29'],['plastic','15']].map(r=>`<div class="row"><div class="tile">${ic('indian-rupee',16)}</div><div class="grow"><div class="t-label">${t(r[0])}</div><div class="t-caption muted">${t('vm2')}</div></div><span class="t-label">₹${r[1]}${t('kg')}</span></div>`).join('')}</div>`,
 `<div class="card"><div class="sumrow"><span class="t-body muted">${t('vm3a')}</span><span class="t-title">₹0.00</span></div><div class="sumrow"><span class="t-body muted">${t('vm3b')}</span><span class="t-title">42</span></div></div>`
];

/* ---------- data ---------- */
const V0=()=>({serve:'',shop:'',owner:'Rajesh Kumar',contact:'',addr:'',lat:0,lng:0,photo:false,cats:[],idp:false,holder:'',acc:'',ifsc:'',biz:'',gst:'',pan:'',gstDoc:false,panDoc:false,fee:true,plan:'m',ret:false,busy:'',fixes:[]});
let V=V0(); const errsOf={};
const sample=()=>Object.assign(V,{serve:V.serve||'both',shop:'Sharma Scrap Traders',owner:'Rajesh Kumar',contact:'9876543210',addr:'Sector 18, Noida, Uttar Pradesh 201301',lat:28.5708,lng:77.3262,photo:true,cats:['paper','iron','plastic','imetal'],idp:true,holder:'Rajesh Kumar',acc:'123456787890',ifsc:'SBIN0001234',biz:'Sharma Traders Pvt Ltd',gst:'07ABCDE1234F1Z5',pan:'ABCDE1234F',gstDoc:true,panDoc:true});
const prep=o=>{ if(o.clear)V=V0(); if(o.sample)sample(); if(o.serve)V.serve=o.serve; };
const steps=()=>['w1','w2','w5'];
const stepNo=s=>steps().indexOf(s)+1;

/* ---------- validation ---------- */
function validate(s){const e={};
 if(s==='w1'){ if(!V.shop.trim())e.shop='shopE'; if(!V.owner.trim())e.owner='ownerE'; if(V.contact.length!==10)e.contact='pErr';
  if(V.serve!=='household'){ if(!V.biz.trim())e.biz='bizE'; if(!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(V.gst))e.gst='gstE'; }
  if(!V.addr)e.loc='locE'; }
 if(s==='w2'&&!V.cats.length)e.cats='catE';
 return e;
}

/* ---------- parts ---------- */
const E=(o,k)=>o._e&&o._e[k]?fmsg(t(o._e[k])):'';
const fld=(o,key,labelKey,{ph='',pre=false,help='',max,up=false,mode='text',phKey}={})=>{
 const err=o._e&&o._e[key];
 return `<div class="field" style="margin-top:var(--space-4)"><label for="f-${key}">${t(labelKey)}</label><div class="input ${err?'err':''}">${pre?'<span class="prefix">+91</span>':''}<input id="f-${key}" data-bind="${key}" ${up?'data-up="1"':''} inputmode="${mode}" ${max?`maxlength="${max}"`:''} placeholder="${phKey?t(phKey):ph}" value="${V[key]||''}" ${err?'aria-invalid="true"':''}></div>${err?fmsg(t(err)):help?`<p class="help">${t(help)}</p>`:''}</div>`;
};
const upl=(o,key,labelKey,hintKey)=>{
 const done=V[key]&&V.busy!==key, busy=V.busy===key, err=o._e&&o._e[key];
 return `<div style="margin-top:var(--space-4)"><div class="t-label" style="margin-bottom:var(--space-2)">${t(labelKey)}</div>
 <button class="opt" role="checkbox" aria-checked="${!!done}" data-act="upl" data-k="${key}" style="${err?'border-color:var(--color-danger);box-shadow:0 0 0 1px var(--color-danger)':''}"><div class="tile">${ic('camera',20)}</div><div><div class="t-body ${done?'':'muted'}">${busy?t('upBusy'):done?t('upDone'):t(hintKey||'upHint')}</div></div><span class="tick">${ic('check',16)}</span></button>
 ${err?fmsg(t(err)):''}</div>`;
};
const wiz=(s,o,body,btnLabel,act)=>{
 const n=stepNo(s), m=steps().length, prev=V.ret?'w5':(n===1?'serve':steps()[n-2]);
 return `<div class="bar">${back(prev)}<span class="t-caption muted" style="padding-right:var(--space-4)">${t('step',{n,m})}</span></div>
 <div class="prog" role="progressbar" aria-valuemin="1" aria-valuemax="${m}" aria-valuenow="${n}"><span style="width:${n/m*100}%"></span></div>
 <div class="content" id="wbody">${body}</div>
 <div class="footer">${btn(btnLabel,'btn-primary '+(o.loading?'loading':''),`data-act="${act}" data-s="${s}"`)}</div>`;
};
const head=(tk,bk)=>`<h1 class="t-title-lg">${t(tk)}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t(bk)}</p>`;
const catsFor=()=>({
 h:['paper','card','plastic','iron','alu','copper','ewaste','glass','battery'],
 i:['imetal','pack','parts','iplastic']
});

/* ---------- screens ---------- */
const VSC={
 serve:(o)=>{ prep(o); const opts=[['household','hh','svH','house'],['industry','ind','svI','package'],['both','both','svBo','truck']];
  return `<div class="content" style="padding-top:var(--space-12)">${head('svT','svB')}
  <div role="radiogroup" aria-label="${t('svT')}" class="stack-3" style="margin-top:var(--space-6)">
  ${opts.map(([v,a,b,i])=>`<button class="opt" role="radio" aria-checked="${V.serve===v}" data-act="serve" data-v="${v}" style="align-items:flex-start"><div class="tile">${ic(i,24)}</div><div><div class="t-label-lg opt-title">${t(a)}</div><div class="t-body muted">${t(b)}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('')}</div>
  ${o.err?fmsg(t('rErr')):''}</div><div class="footer">${btn(t('cont'),'btn-primary','data-act="servego"')}</div>`; },

 w1:(o)=>{ prep(o); if(o.errs)o._e=validate('w1');
  const locBlock=V.addr?`<div class="card" style="margin-top:var(--space-2)"><div class="row" style="align-items:flex-start"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-body">${V.addr}</div><div class="t-caption muted">${t('ll',{a:V.lat.toFixed(4),b:V.lng.toFixed(4)})}</div></div>${btn(t('locSet'),'btn-text','data-act="loc" style="height:var(--space-10);padding:0 var(--space-2)"')}</div></div>`
   :`<button class="opt" data-act="loc" style="margin-top:var(--space-2);${o._e&&o._e.loc?'border-color:var(--color-danger);box-shadow:0 0 0 1px var(--color-danger)':''}"><div class="tile">${ic('map-pin',20)}</div><div class="t-label">${t('locBtn')}</div></button>`;
  return wiz('w1',o,`${head('w1t','w1b')}
  ${fld(o,'shop','shop',{phKey:'shopPh'})}${fld(o,'owner','owner',{help:'ownerH'})}${fld(o,'contact','contact',{pre:true,max:10,mode:'numeric',ph:'98765 43210',help:'contactH'})}
  <div style="margin-top:var(--space-4)"><div class="t-label">${t('loc')}</div>${locBlock}${E(o,'loc')}</div>${upl(o,'photo','photo')}`,t(V.ret?'cont':'next'),'wnext'); },

 w2:(o)=>{ prep(o); if(o.errs)o._e=validate('w2'); const c=catsFor();
  const grp=(title,list)=>`<div class="sec" style="margin-top:var(--space-6)"><div class="t-label" style="margin-bottom:var(--space-3)">${t(title)}</div><div class="chips">${list.map(k=>{const on=V.cats.includes(k);return `<button class="chip ${on?'sel':''}" aria-pressed="${on}" data-act="cat" data-k="${k}">${on?ic('check',16):''}${t('c_'+k)}</button>`}).join('')}</div></div>`;
  return wiz('w2',o,`${head('w2t','w2b')}${V.serve!=='industry'?grp('gH',c.h):''}${V.serve!=='household'?grp('gI',c.i):''}<p class="t-caption muted" id="selc" style="margin-top:var(--space-4)">${t('sel',{n:V.cats.length})}</p>${E(o,'cats')}`,t(V.ret?'cont':'next'),'wnext'); },

 w3:(o)=>{ prep(o); if(o.errs)o._e=validate('w3');
  return wiz('w3',o,`${head('w3t','w3b')}${upl(o,'idp','idp','upHint')}<p class="help">${t('idpH')}</p>
  <div class="sec"><h2 class="t-title">${t('bank')}</h2>${fld(o,'holder','holder')}${fld(o,'acc','acc',{mode:'numeric',max:18,ph:'1234567890'})}${fld(o,'ifsc','ifsc',{up:true,max:11,ph:'SBIN0001234'})}</div>`,t(V.ret?'cont':'next'),'wnext'); },

 w4:(o)=>{ prep(o); if(o.errs)o._e=validate('w4');
  return wiz('w4',o,`${head('w4t','w4b')}${fld(o,'biz','biz',{phKey:'bizPh'})}${fld(o,'gst','gst',{up:true,max:15,ph:'07ABCDE1234F1Z5'})}${fld(o,'pan','pan',{up:true,max:10,ph:'ABCDE1234F'})}${upl(o,'gstDoc','gstDoc')}${upl(o,'panDoc','panDoc')}`,t(V.ret?'cont':'next'),'wnext'); },

 w5:(o)=>{ prep(o); const fx=k=>V.fixes.includes(k)?`<span class="schip">${ic('circle-alert',16)}${t('fix')}</span>`:'';
  const sec=(title,step,rows,fk)=>`<div class="card" style="margin-top:var(--space-3)"><div class="chead"><div class="t-title" style="display:flex;gap:var(--space-2);align-items:center">${t(title)} ${fx(fk)}</div>${btn(t('edit'),'btn-text',`data-act="edit" data-s="${step}"`)}</div>${rows.map(([k,v])=>`<div class="sumrow t-body"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}</div>`;
  const hasBiz=V.serve!=='household', serveName={household:t('hh'),industry:t('ind'),both:t('both')}[V.serve]||'';
  const catsTxt=V.cats.map(k=>t('c_'+k)).join(', ');
  const tick=`${ic('circle-check',16)}`;
  return `<div class="bar">${back('w'+(hasBiz?'4':'3'))}<span class="t-caption muted" style="padding-right:var(--space-4)">${t('step',{n:steps().length,m:steps().length})}</span></div>
  <div class="prog"><span style="width:100%"></span></div>
  <div class="content">${head('w5t','w5b')}
  ${sec('sShop','w1',[[t('shop'),V.shop],[t('owner'),V.owner],[t('contact'),'+91 '+V.contact],[t('addr'),V.addr],[t('photo'),t('docDone')]],'photo')}
  ${sec('sCats','w2',[[t('serveL'),serveName],[t('sCats'),catsTxt]],'cats')}
  ${sec('sId','w3',[[t('idp'),t('idDone')],[t('holder'),V.holder],[t('acc'),'XXXXXXXX'+V.acc.slice(-4)],[t('ifsc'),V.ifsc]],'idp')}
  ${hasBiz?sec('sBiz','w4',[[t('biz'),V.biz],[t('gst'),V.gst],[t('pan'),V.pan],[t('gstDoc'),t('docDone')],[t('panDoc'),t('docDone')]],'gst'):''}
  <div style="margin-top:var(--space-4)">${msg('info','info','',t('reviewTime')).replace('<div class="mt"></div>','')}</div></div>
  <div class="footer">${btn(t(V.fixes.length?'resubmit':'submit'),'btn-primary '+(o.loading?'loading':''),'data-act="submit"')}</div>`; },

 pending:(o)=>`<div class="content" style="padding-top:var(--space-12)"><div class="bigtile wait">${ic('clock',32)}</div>
  <h1 class="t-title-lg" style="margin-top:var(--space-6)">${t('pdT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('pdB')}</p>
  <ol class="stepn" style="margin-top:var(--space-6)">${['n1','n2','n3'].map(k=>`<li class="t-body">${t(k)}</li>`).join('')}</ol></div>
  <div class="footer">${btn(t('check'),'btn-primary '+(o.loading?'loading':''),'data-act="check"')}${btn(`${ic('message-circle',20)}${t('help')}`,'btn-text','data-act="help" style="width:100%"')}</div>`,

 rejected:(o)=>{ prep({sample:true,...o}); V.fixes=['idp','photo',...(V.serve!=='household'?['gst']:[])];
  const rs=['r1','r2',...(V.serve!=='household'?['r3']:[])];
  return `<div class="content" style="padding-top:var(--space-12)"><div class="bigtile no">${ic('triangle-alert',32)}</div>
  <h1 class="t-title-lg" style="margin-top:var(--space-6)">${t('rjT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('rjB')}</p>
  <div class="stack-2" style="margin-top:var(--space-6)">${rs.map(k=>`<div class="msg error" role="alert">${ic('circle-alert',20)}<div class="mb">${t(k)}</div></div>`).join('')}</div></div>
  <div class="footer">${btn(t('fixGo'),'btn-primary','data-act="resubmit"')}${btn(`${ic('message-circle',20)}${t('help')}`,'btn-text','data-act="help" style="width:100%"')}</div>`; },

 approved:(o)=>{ prep({sample:true,...o}); return `<div class="content" style="padding-top:var(--space-12)"><div class="bigtile ok">${ic('circle-check',32)}</div>
  <h1 class="t-title-lg" style="margin-top:var(--space-6)">${t('apT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t(V.fee?'apBf':'apBn')}</p></div>
  <div class="footer">${btn(t(V.fee?'plans':'golive'),'btn-primary','data-act="approvedgo"')}</div>`; },

 plan:(o)=>{ const pl=[['m','mo','moS','₹499',499],['y','yr','yrS','₹4,999',4999]]; const amt=V.plan==='m'?499:4999;
  return `<div class="bar">${back('approved')}<span></span></div><div class="content">${head('plT','plB')}
  <div role="radiogroup" aria-label="${t('plT')}" class="stack-3" style="margin-top:var(--space-6)">${pl.map(([v,a,b,p])=>`<button class="opt plan" role="radio" aria-checked="${V.plan===v}" data-act="plan" data-v="${v}"><div style="display:flex;align-items:center;gap:var(--space-3);width:100%"><div class="grow"><div class="t-label-lg opt-title">${t(a)}</div><div class="t-caption muted">${t(b)}</div>${v==='y'?`<span class="delta" style="margin-top:var(--space-1)">${t('save')}</span>`:''}</div><div class="t-display">${p}</div><span class="tick" style="margin-left:0">${ic('check',16)}</span></div></button>`).join('')}</div>
  ${o.failed?`<div style="margin-top:var(--space-4)">${msg('error','circle-alert',t('payFT'),t('payFB'))}</div>`:`<div style="margin-top:var(--space-4)">${msg('info','shield-check','',t('payInfo')).replace('<div class="mt"></div>','')}</div>`}</div>
  <div class="footer">${btn(t('pay',{a:amt.toLocaleString('en-IN')}),'btn-primary '+(o.loading?'loading':''),'data-act="pay"')}</div>`; },

 welcome:(o)=>{ prep({sample:true,...o}); return `<div class="hero full"><span class="da"></span><span class="db"></span><div class="z"><h1 class="t-title-lg" lang="hi">${S.hi.welH}</h1><p class="t-body" style="margin-top:var(--space-2)">${t('welS',{s:V.shop})}</p>${btn(t('home'),'','data-act="home"')}</div></div><div style="height:var(--space-6)"></div>`; },

 map:(o)=>{ const m=window.MAPS; if(o.locating)m.reset(); const loc=V.addr?m.state:m.state;
  return `<div class="bar">${back('w1')}<span class="t-label" style="padding-right:var(--space-4)">${t('map')}</span></div>
  <div class="map" id="map"><div class="blk park"></div><div class="blk water"></div>
   <div class="map-search"><div class="input"><span style="padding-left:var(--space-4);display:flex">${ic('search',20)}</span><input id="q" placeholder="${t('srch')}" aria-label="${t('srch')}" autocomplete="off"></div><div id="sug"></div></div>
   <button class="chip sel cur" data-act="gps">${ic('map-pin',16)}${t('cur')}</button>
   <div class="pin" id="pin" style="left:${m.state.x*100}%;top:${m.state.y*100}%">${ic('map-pin',24)}</div>
   ${o.locating?`<div class="scrimmed" role="status"><div class="spinner"></div><span class="t-label">${t('finding')}</span></div>`:''}</div>
  <div class="sheet"><div class="handle"></div>
   ${o.off?`<div style="margin-bottom:var(--space-3)">${msg('warning','triangle-alert',t('offT'),t('offB'))}</div>`:''}
   ${o.nores?`<div style="margin-bottom:var(--space-3)">${msg('info','info',t('noT'),t('noB'))}</div>`:''}
   <div class="row" style="align-items:flex-start;min-height:0"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-body" id="maddr">${m.addr()}</div><div class="t-caption muted" id="mll">${m.ll()}</div></div></div>
   <p class="help">${t('hint')}</p><div style="margin-top:var(--space-3)">${btn(t('conf'),'btn-primary','data-act="confirmloc"')}</div></div>`; }
};

/* map model: pin as fraction of the map, fake reverse geocode for the prototype (build uses Google Places + Geocoding) */
window.MAPS={state:{x:.5,y:.5},
 reset(){this.state={x:.5,y:.5}},
 zone(){const x=this.state.x; return x<.34?'Lajpat Nagar, New Delhi, Delhi 110024':x<.67?'Sector 18, Noida, Uttar Pradesh 201301':'Sector 29, Gurugram, Haryana 122001'},
 addr(){return this.zone()},
 lat(){return 28.6139+(.5-this.state.y)*.12}, lng(){return 77.2090+(this.state.x-.5)*.3},
 ll(){return t('ll',{a:this.lat().toFixed(4),b:this.lng().toFixed(4)})}};
const PLACES=[['Lajpat Nagar Market, New Delhi',.2,.4],['Sector 18 Market, Noida',.5,.55],['Cyber Hub, Gurugram',.8,.45],['Karol Bagh, New Delhi',.15,.7]];

Object.assign(SC,VSC);
Object.keys(VSC).forEach(k=>MAP[k]=[k]);
GROUPS=[...GROUPS.slice(0,4),
 ['Who you buy from',[['serve','Household, Industry or Both'],['serve','Nothing chosen',{err:true,clear:true}]]],
 ['Step 1: Shop',[['w1','Shop details',{clear:true}],['w1','Shop: missing fields',{clear:true,errs:true}],['w1','Shop: filled',{sample:true}],['map','Map picker'],['map','Map: finding location',{locating:true}],['map','Map: location off',{off:true}],['map','Map: no results',{nores:true}]]],
 ['Step 2: Categories',[['w2','Categories (Both)',{clear:true,serve:'both'}],['w2','Categories (Household)',{clear:true,serve:'household'}],['w2','Categories: none chosen',{clear:true,serve:'both',errs:true}]]],
 ['Step 3: Identity and bank',[['w3','Identity and bank',{clear:true,serve:'both'}],['w3','Identity: missing fields',{clear:true,serve:'both',errs:true}]]],
 ['Step 4: Business docs',[['w4','Business documents',{clear:true,serve:'both'}],['w4','Business: missing fields',{clear:true,serve:'both',errs:true}]]],
 ['Step 5: Review',[['w5','Review (Both)',{sample:true,serve:'both'}],['w5','Review (Household)',{sample:true,serve:'household'}],['w5','Review: submitting',{sample:true,serve:'both',loading:true}]]],
 ['After submit',[['pending','Under review'],['pending','Checking status',{loading:true}],['rejected','Rejected (Both)',{serve:'both'}],['rejected','Rejected (Household)',{serve:'household'}],['approved','Approved, fee required',{fee:true}],['plan','Choose a plan'],['plan','Payment processing',{loading:true}],['plan','Payment failed',{failed:true}],['welcome','Welcome moment']]]
];

/* ---------- behaviour ---------- */
const baseAfter=after;
after=function(name,o){
 baseAfter(name,o);
 document.querySelectorAll('[data-bind]').forEach(el=>el.addEventListener('input',()=>{ let v=el.value; if(el.dataset.up){v=v.toUpperCase();el.value=v} if(el.dataset.bind==='contact'||el.dataset.bind==='acc'){v=v.replace(/\D/g,'');el.value=v} V[el.dataset.bind]=v; }));
 if(name==='map') initMap(o);
 if(name==='pending'||name==='rejected'||name==='approved'||name==='plan'||name==='welcome'){}
};
function initMap(o){
 const map=document.getElementById('map'), pin=document.getElementById('pin'), q=document.getElementById('q'), sug=document.getElementById('sug'), M=MAPS;
 const upd=()=>{pin.style.left=M.state.x*100+'%';pin.style.top=M.state.y*100+'%';document.getElementById('maddr').textContent=M.addr();document.getElementById('mll').textContent=M.ll()};
 const pos=e=>{const r=map.getBoundingClientRect();M.state.x=Math.min(.98,Math.max(.02,(e.clientX-r.left)/r.width));M.state.y=Math.min(.98,Math.max(.12,(e.clientY-r.top)/r.height));upd()};
 let drag=false; map.addEventListener('pointerdown',e=>{if(e.target.closest('.map-search,.cur'))return;drag=true;map.setPointerCapture(e.pointerId);pos(e)});
 map.addEventListener('pointermove',e=>{if(drag)pos(e)}); map.addEventListener('pointerup',()=>drag=false);
 q.addEventListener('input',()=>{const v=q.value.trim().toLowerCase(); if(!v){sug.innerHTML='';return}
  const hits=PLACES.filter(p=>p[0].toLowerCase().includes(v));
  sug.innerHTML=`<div class="sug">${hits.length?hits.map((p,i)=>`<button data-place="${PLACES.indexOf(p)}">${ic('map-pin',16)}<span>${p[0]}</span></button>`).join(''):`<div class="t-body muted" style="padding:var(--space-3) var(--space-4)">${t('noT')}</div>`}</div>`;
  sug.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{const p=PLACES[b.dataset.place];M.state.x=p[1];M.state.y=p[2];sug.innerHTML='';q.value=p[0];upd()});
 });
 if(o.locating) later(()=>go('map',{}),1400);
}
const upload=(k)=>{V.busy=k;go(cur,opts);later(()=>{V[k]=true;V.busy='';if(opts._e)delete opts._e[k];go(cur,opts)},700)};
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a) return; const act=a.dataset.act;
 if(act==='serve'){V.serve=a.dataset.v;go('serve')}
 if(act==='servego'){ if(!V.serve)go('serve',{err:true}); else {V.ret=false;go('w1')} }
 if(act==='upl'){ if(a.getAttribute('aria-checked')==='true'&&!V.busy){V[a.dataset.k]=false} upload(a.dataset.k) }
 if(act==='loc') go('map');
 if(act==='gps'){ go('map',{locating:true}) }
 if(act==='confirmloc'){V.addr=MAPS.addr();V.lat=MAPS.lat();V.lng=MAPS.lng();go('w1')}
 if(act==='cat'){const k=a.dataset.k,i=V.cats.indexOf(k);i<0?V.cats.push(k):V.cats.splice(i,1);const on=V.cats.includes(k);a.classList.toggle('sel',on);a.setAttribute('aria-pressed',on);a.innerHTML=(on?ic('check',16):'')+t('c_'+k);document.getElementById('selc').textContent=t('sel',{n:V.cats.length})}
 if(act==='wnext'){ const s=a.dataset.s, er=validate(s); if(Object.keys(er).length){go(s,{_e:er});return}
   if(V.ret){V.ret=false;go('w5')} else {const st2=steps(); go(st2[st2.indexOf(s)+1])} }
 if(act==='edit'){V.ret=true;go(a.dataset.s)}
 if(act==='submit'){ a.classList.add('loading'); later(()=>go(V.fixes.length?'pending':'pending'),1100); }
 if(act==='check'){ a.classList.add('loading'); later(()=>{go('pending');toast(t('still'))},1000) }
 if(act==='help') toast(t('helpT'));
 if(act==='resubmit'){V.ret=true;go('w5',{})}
 if(act==='approvedgo'){ go(V.fee?'plan':'welcome') }
 if(act==='plan'){V.plan=a.dataset.v;go('plan')}
 if(act==='pay'){ a.classList.add('loading'); later(()=>go('welcome'),1200) }
 if(act==='home') go('home',{set:{phase:'loading',online:false,sub:'active'}});
});
/* fee-required switch in the review panel */
(function(){const p=document.querySelector('.panel'); p.querySelector('h2').textContent='Vendor app: first-open flow';
 const h=document.createElement('h3');h.textContent='Admin flag: fee required';const d=document.createElement('div');d.className='seg';
 const draw=()=>{d.innerHTML='';[[true,'Yes'],[false,'No']].forEach(([v,l])=>{const c=document.createElement('button');c.className='chip'+(V.fee===v?' sel':'');c.innerHTML=(V.fee===v?ic('check',16):'')+l;c.onclick=()=>{V.fee=v;draw();if(cur==='approved')go('approved')};d.appendChild(c)})};draw();
 p.insertBefore(h,document.getElementById('jumps'));p.insertBefore(d,document.getElementById('jumps'));
 const n=document.createElement('p');n.className='t-caption muted';n.style.marginTop='var(--space-2)';n.textContent='Plan prices and the 1-day review time are example values until admin settings define them.';p.insertBefore(n,document.getElementById('jumps'));})();

/* ================= revision 2 (vendor spec: onboarding, auth, wizard) ================= */
Object.assign(S.en,{
 wt:'Welcome to Vendor Scrapwale', wb:'Enter your mobile number to sign in or create your account.',
 o1t:'Get nearby pickup leads instantly', o1b:'Customers around your shop ask for pickups. Accept the ones that suit you.',
 o2t:'Set your own prices', o2b:'Choose what you pay for each scrap type. Customers see it before they book.',
 o3t:"Grow your shop's reach", o3b:'More customers near you find your shop and book pickups with you.', vm3a:'Customers within 5 km',
 svT:'What do you operate?', svB:'Choose who you buy scrap from. This decides which details we ask for next.',
 w1b:'Tell us about your shop and where it is.', ownerH:"The shop owner's full name.", contactH:'Filled from your sign-in number. You can change it.',
 bizSec:'Business details', loc:'Shop address', locBtn:'Pick address on map', locE:'Pick your shop address on the map.', map:'Shop address',
 r1:'The pin is not on your shop. Move it to your shop door.', r2:'The shop name looks incomplete. Use the full name on your board.',
 sessionOn:'Signed in. Onboarding and sign-in are skipped. Home is the next flow.', obLabel:'Onboarding'
});
Object.assign(S.hi,{
 wt:'Vendor Scrapwale में आपका स्वागत है', wb:'साइन इन करने या अकाउंट बनाने के लिए अपना मोबाइल नंबर डालें।',
 o1t:'पास की पिकअप रिक्वेस्ट तुरंत पाएँ', o1b:'आपकी दुकान के आस-पास के ग्राहक पिकअप माँगते हैं। जो ठीक लगे, उसे स्वीकार करें।',
 o2t:'अपने रेट खुद तय करें', o2b:'हर कबाड़ के लिए आप जो दाम देते हैं, वह चुनें। बुक करने से पहले ग्राहक उसे देखते हैं।',
 o3t:'अपनी दुकान की पहुँच बढ़ाएँ', o3b:'आपके पास के और ग्राहक आपकी दुकान ढूँढते हैं और आपके साथ पिकअप बुक करते हैं।', vm3a:'5 किमी में ग्राहक',
 svT:'आप किस तरह का काम करते हैं?', svB:'चुनें कि आप किससे कबाड़ खरीदते हैं। इससे तय होता है कि आगे कौन सी जानकारी माँगी जाएगी।',
 w1b:'अपनी दुकान और उसकी लोकेशन के बारे में बताइए।', ownerH:'दुकान के मालिक का पूरा नाम।', contactH:'आपके साइन-इन नंबर से भरा गया। आप बदल सकते हैं।',
 bizSec:'बिज़नेस की जानकारी', loc:'दुकान का पता', locBtn:'नक्शे पर पता चुनें', locE:'नक्शे पर अपनी दुकान का पता चुनें।', map:'दुकान का पता',
 r1:'पिन आपकी दुकान पर नहीं है। इसे अपनी दुकान के दरवाज़े पर ले जाएँ।', r2:'दुकान का नाम अधूरा लगता है। अपने बोर्ड पर लिखा पूरा नाम डालें।',
 sessionOn:'साइन इन है। ऑनबोर्डिंग और साइन-इन छोड़ दिए गए। होम अगला फ़्लो है।', obLabel:'ऑनबोर्डिंग'
});
{const _m=window.OB_MOCKS; window.OB_MOCKS=()=>{const a=_m(); a[2]=a[2].replace('₹0.00','128'); return a}}
try{const l=localStorage.getItem('ts_vendor_lang'); if(l==='hi'||l==='en'){lang=l;document.documentElement.lang=l}}catch(e){}
let SESSION=false, curOb=0;

const R2={
 ob:(i)=>{ const mocks=window.OB_MOCKS(), P=[['o1t','o1b'],['o2t','o2b'],['o3t','o3b']];
  return `<div class="bar"><span></span>${btn(t('skip'),'btn-text','data-go="lang"')}</div>
  <div class="track" id="track" role="region" aria-roledescription="carousel" aria-label="${t('obLabel')}">${P.map(([a,b],k)=>`<section class="pn" aria-label="${k+1} / 3"><div class="hero" aria-hidden="true"><span class="da"></span><span class="db"></span><div class="mock">${mocks[k]}</div></div><div class="ptxt"><h1 class="t-title-lg">${t(a)}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t(b)}</p></div></section>`).join('')}</div>
  <div id="dotsw">${dots(i)}</div><div class="footer">${btn(t('next'),'btn-primary','data-act="obnext"')}</div>`; },
 phone:(o)=>`<div class="bar">${back('lang')}<span></span></div>
  <div class="content"><div>${wordmark}</div><h1 class="t-title-lg" style="margin-top:var(--space-6)">${t('wt')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('wb')}</p>
  <div class="field" style="margin-top:var(--space-6)"><label for="ph">${t('pl')}</label><div class="input ${o.err?'err':''}"><span class="prefix">+91</span><input id="ph" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="${t('pph')}" value="${st.phone}" ${o.err?'aria-invalid="true"':''}></div>${o.err?fmsg(t('pErr')):`<p class="help">${t('ph')}</p>`}</div>
  ${o.failed?`<div style="margin-top:var(--space-4)">${msg('error','circle-alert',t('sErrT'),t('sErrB'))}</div>`:''}<div class="grow"></div>
  <p class="t-caption muted" style="text-align:center">${t('legal')}</p></div>
  <div class="footer">${btn(t('send'),'btn-primary '+(o.loading?'loading':''),'data-act="sendcode"')}</div>`,
 w1:(o)=>{ prep(o); if(!V.contact&&st.phone)V.contact=st.phone; if(o.errs)o._e=validate('w1'); const biz=V.serve!=='household';
  const locBlock=V.addr?`<div class="card" style="margin-top:var(--space-2)"><div class="row" style="align-items:flex-start"><div class="tile">${ic('map-pin',16)}</div><div class="grow"><div class="t-body">${V.addr}</div><div class="t-caption muted">${t('ll',{a:V.lat.toFixed(4),b:V.lng.toFixed(4)})}</div></div>${btn(t('locSet'),'btn-text','data-act="loc" style="height:var(--space-10);padding:0 var(--space-2)"')}</div></div>`
   :`<button class="opt" data-act="loc" style="margin-top:var(--space-2);${o._e&&o._e.loc?'border-color:var(--color-danger);box-shadow:0 0 0 1px var(--color-danger)':''}"><div class="tile">${ic('map-pin',20)}</div><div class="t-label">${t('locBtn')}</div></button>`;
  return wiz('w1',o,`${head('w1t','w1b')}${fld(o,'shop','shop',{phKey:'shopPh'})}${fld(o,'owner','owner',{help:'ownerH'})}${fld(o,'contact','contact',{pre:true,max:10,mode:'numeric',ph:'98765 43210',help:'contactH'})}
  ${biz?`<div class="sec"><h2 class="t-title">${t('bizSec')}</h2><p class="t-body muted" style="margin-top:var(--space-1)">${t('w4b')}</p>${fld(o,'biz','biz',{phKey:'bizPh'})}${fld(o,'gst','gst',{up:true,max:15,ph:'07ABCDE1234F1Z5'})}</div>`:''}
  <div class="sec"><div class="t-title">${t('loc')}</div>${locBlock}${E(o,'loc')}</div>`,t(V.ret?'cont':'next'),'wnext'); },
 w5:(o)=>{ prep(o); const fx=ks=>ks.some(k=>V.fixes.includes(k))?`<span class="schip">${ic('circle-alert',16)}${t('fix')}</span>`:'';
  const sec=(title,step,rows,ks)=>`<div class="card" style="margin-top:var(--space-3)"><div class="chead"><div class="t-title" style="display:flex;gap:var(--space-2);align-items:center;flex-wrap:wrap">${t(title)} ${fx(ks)}</div>${btn(t('edit'),'btn-text',`data-act="edit" data-s="${step}"`)}</div>${rows.map(([k,v])=>`<div class="sumrow t-body"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}</div>`;
  const biz=V.serve!=='household', serveName={household:t('hh'),industry:t('ind'),both:t('both')}[V.serve]||'';
  return `<div class="bar">${back('w2')}<span class="t-caption muted" style="padding-right:var(--space-4)">${t('step',{n:3,m:3})}</span></div><div class="prog"><span style="width:100%"></span></div>
  <div class="content">${head('w5t','w5b')}
  ${sec('sShop','w1',[[t('shop'),V.shop],[t('owner'),V.owner],[t('contact'),'+91 '+V.contact],[t('addr'),V.addr]],['loc','shop'])}
  ${biz?sec('bizSec','w1',[[t('biz'),V.biz],[t('gst'),V.gst]],['gst']):''}
  ${sec('sCats','w2',[[t('serveL'),serveName],[t('sCats'),V.cats.map(k=>t('c_'+k)).join(', ')]],['cats'])}
  <div style="margin-top:var(--space-4)">${msg('info','info','',t('reviewTime')).replace('<div class="mt"></div>','')}</div></div>
  <div class="footer">${btn(t(V.fixes.length?'resubmit':'submit'),'btn-primary '+(o.loading?'loading':''),'data-act="submit"')}</div>`; },
 rejected:(o)=>{ prep({sample:true,...o}); V.fixes=['loc','shop',...(V.serve!=='household'?['gst']:[])]; const rs=['r1','r2',...(V.serve!=='household'?['r3']:[])];
  return `<div class="content" style="padding-top:var(--space-12)"><div class="bigtile no">${ic('triangle-alert',32)}</div>
  <h1 class="t-title-lg" style="margin-top:var(--space-6)">${t('rjT')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('rjB')}</p>
  <div class="stack-2" style="margin-top:var(--space-6)">${rs.map(k=>`<div class="msg error" role="alert">${ic('circle-alert',20)}<div class="mb">${t(k)}</div></div>`).join('')}</div></div>
  <div class="footer">${btn(t('fixGo'),'btn-primary','data-act="resubmit"')}${btn(`${ic('message-circle',20)}${t('help')}`,'btn-text','data-act="help" style="width:100%"')}</div>`; }
};
Object.assign(SC,R2); delete SC.w3; delete SC.w4; delete MAP.w3; delete MAP.w4; MAP.login=['phone'];

GROUPS=[
 ['Start',[['splash','Splash'],['splashError','Splash: no connection']]],
 ['Onboarding (swipe)',[['ob1','Panel 1: nearby leads'],['ob2','Panel 2: your prices'],['ob3','Panel 3: shop reach'],['lang','Language choice']]],
 ['Mobile sign-in',[['phone','Mobile number'],['phone','Invalid number',{err:true}],['phone','Sending code',{loading:true}],['phone','Could not send',{failed:true}]]],
 ['Code',[['otp','OTP'],['otp','OTP: wrong code',{variant:'wrong'}],['otp','OTP: expired',{variant:'expired'}],['otp','OTP: locked',{variant:'locked'}],['otp','OTP: verifying',{variant:'ok',loading:true}]]],
 ['What do you operate?',[['serve','Household, Industry or Both',{clear:true}],['serve','Nothing chosen',{err:true,clear:true}]]],
 ['Step 1: Shop and business',[['w1','Both or Industry',{clear:true,serve:'both'}],['w1','Both: missing fields',{clear:true,serve:'both',errs:true}],['w1','Household (no GST)',{clear:true,serve:'household'}],['w1','Filled',{sample:true}],['map','Map picker'],['map','Map: finding location',{locating:true}],['map','Map: location off',{off:true}],['map','Map: no results',{nores:true}]]],
 ['Step 2: Scrap categories',[['w2','Categories (Both)',{clear:true,serve:'both'}],['w2','Categories (Household)',{clear:true,serve:'household'}],['w2','None chosen',{clear:true,serve:'both',errs:true}]]],
 ['Step 3: Review',[['w5','Review (Both)',{sample:true,serve:'both'}],['w5','Review (Household)',{sample:true,serve:'household'}],['w5','Submitting',{sample:true,serve:'both',loading:true}]]],
 ['After submit',[['pending','Under review'],['pending','Checking status',{loading:true}],['rejected','Rejected (Both)',{serve:'both'}],['rejected','Rejected (Household)',{serve:'household'}],['approved','Approved',{}],['plan','Choose a plan'],['plan','Payment processing',{loading:true}],['plan','Payment failed',{failed:true}],['welcome','Welcome moment']]]
];

const after2=after;
after=function(name,o){
 after2(name,o);
 if(name==='login'){document.getElementById('ph').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'');st.phone=e.target.value})}
 try{localStorage.setItem('ts_vendor_lang',lang)}catch(e){}
 if(name==='splash'&&SESSION){clearTimers();later(()=>go('home',{set:{phase:'loading',online:false,sub:'active'}}),900)}
 if(/^ob\d$/.test(name)){
  const tr=document.getElementById('track'), w=()=>tr.clientWidth; curOb=+name.slice(2)-1; tr.scrollLeft=curOb*w(); document.getElementById('dotsw').innerHTML=dots(curOb);
  let sx=0,sl=0,d=false;
  tr.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')return;d=true;sx=e.clientX;sl=tr.scrollLeft;tr.style.scrollSnapType='none';tr.setPointerCapture(e.pointerId)});
  tr.addEventListener('pointermove',e=>{if(d)tr.scrollLeft=sl-(e.clientX-sx)});
  const end=()=>{if(!d)return;d=false;tr.style.scrollSnapType='';tr.scrollTo({left:Math.round(tr.scrollLeft/w())*w(),behavior:'smooth'})};
  tr.addEventListener('pointerup',end);tr.addEventListener('pointercancel',end);
  tr.addEventListener('scroll',()=>{const i=Math.round(tr.scrollLeft/w());if(i!==curOb){curOb=i;document.getElementById('dotsw').innerHTML=dots(i)}});
 }
};
document.addEventListener('click',e=>{const a=e.target.closest('[data-act="obnext"]'); if(!a)return; const tr=document.getElementById('track'); if(curOb<2)tr.scrollTo({left:(curOb+1)*tr.clientWidth,behavior:'smooth'}); else go('lang');});
(function(){const p=document.querySelector('.panel'), anchor=document.getElementById('jumps'); const h=document.createElement('h3');h.textContent='Returning vendor (session exists)';const d=document.createElement('div');d.className='seg';
 const draw=()=>{d.innerHTML='';[[false,'No'],[true,'Yes']].forEach(([v,l])=>{const c=document.createElement('button');c.className='chip'+(SESSION===v?' sel':'');c.innerHTML=(SESSION===v?ic('check',16):'')+l;c.onclick=()=>{SESSION=v;draw();go('splash')};d.appendChild(c)})};draw();p.insertBefore(h,anchor);p.insertBefore(d,anchor);})();
