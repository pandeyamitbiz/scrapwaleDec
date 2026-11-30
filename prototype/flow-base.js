/* ---------- text (English and Hindi) ---------- */
const S = {
 en:{
  checking:'Checking your account…', errT:"Can't connect right now", errB:'Check your internet and try again. Your account is safe.', retry:'Try again',
  skip:'Skip', next:'Next', back:'Back', cont:'Continue',
  o1t:'Scrap picked up in minutes', o1b:'Tell us what you have. A verified scrap shop near you comes to your door.',
  m1a:'Vendor on the way', m1b:'Arrives in 18 min', m1c:'Sharma Scrap Traders',
  o2t:'See the rates first', o2b:'Clear rates per kg before you book. The final price is set when your scrap is weighed.',
  paper:'Paper', iron:'Iron', plastic:'Plastic', kg:'/kg', est:'Est.', same:'No change',
  o3t:'Pick a time that suits you', o3b:'Need it now or later? Schedule a pickup for the day and slot you want.',
  today:'Today', tmrw:'Tomorrow', sat:'Sat', slot:'10 am – 12 pm',
  lt:'Choose your language', lb:'You can change this later in Account.', hi:'हिन्दी', hiSub:'Hindi', en:'English', enSub:'अंग्रेज़ी',
  wt:'Welcome to Scrapwale', wb:'Sign in to sell your scrap in a few taps.',
  p1:'KYC-verified scrap shops', p2:'Rates shown before you book', p3:'Pickup at your door',
  google:'Continue with Google', wa:'Continue with WhatsApp',
  legal:'By continuing you agree to our Terms and Privacy Policy.',
  gErrT:"Google sign-in didn't finish", gErrB:'Nothing was changed. Try again or use WhatsApp.',
  pt:'Enter your WhatsApp number', pl:'Mobile number', pph:'98765 43210', ph:"We'll send a 6-digit code on WhatsApp.",
  pErr:'Enter a 10-digit mobile number.', send:'Send code',
  sErrT:"We couldn't send the code", sErrB:'Check your number and connection, then try again.',
  ot:'Enter the code', ob:'We sent a 6-digit code on WhatsApp to {p}.', chg:'Change number',
  timer:'Resend code in {t}', resend:'Resend code', verify:'Verify',
  oIncomplete:'Enter all 6 digits.', oWrong:"That code doesn't match. {n} tries left.", oExp:'That code has expired. Request a new one.',
  lockT:'Too many tries', lockB:'For your safety, try again in 15 minutes or sign in with Google.', useGoogle:'Use Google instead',
  sent:'New code sent on WhatsApp',
  rt:'What are you selling scrap as?', rb:'You can add the other later from Account.',
  hh:'Household', hhS:'Old paper, iron, plastic and e-waste from home', ind:'Industry', indS:'Regular pickups for your business. Needs GST and PAN verification.',
  rErr:'Choose one to continue.',
  nt:'Tell us your name', nb:'Vendors see this name when they come to your door.', nl:'Your name', nph:'Ravi Sharma', nErr:'Enter your name to continue.', fin:'Finish setup',
  endH:"You're all set. Home is the next flow.", endI:'Next up: the Industry KYC flow.'
 },
 hi:{
  checking:'आपका अकाउंट जाँचा जा रहा है…', errT:'अभी कनेक्ट नहीं हो पा रहा', errB:'अपना इंटरनेट जाँचें और फिर कोशिश करें। आपका अकाउंट सुरक्षित है।', retry:'फिर कोशिश करें',
  skip:'छोड़ें', next:'आगे', back:'वापस', cont:'जारी रखें',
  o1t:'मिनटों में कबाड़ की पिकअप', o1b:'बताइए आपके पास क्या है। पास की वेरिफ़ाइड कबाड़ की दुकान आपके दरवाज़े पर आएगी।',
  m1a:'वेंडर रास्ते में है', m1b:'18 मिनट में पहुँचेंगे', m1c:'शर्मा स्क्रैप ट्रेडर्स',
  o2t:'पहले रेट देखें', o2b:'बुक करने से पहले प्रति किलो साफ़ रेट देखें। अंतिम कीमत तौल के बाद तय होती है।',
  paper:'कागज़', iron:'लोहा', plastic:'प्लास्टिक', kg:'/किलो', est:'अनुमानित', same:'कोई बदलाव नहीं',
  o3t:'अपने समय पर पिकअप चुनें', o3b:'अभी चाहिए या बाद में? अपनी पसंद का दिन और समय चुनें।',
  today:'आज', tmrw:'कल', sat:'शनि', slot:'सुबह 10 – दोपहर 12',
  lt:'अपनी भाषा चुनें', lb:'आप इसे बाद में अकाउंट में बदल सकते हैं।', hi:'हिन्दी', hiSub:'Hindi', en:'English', enSub:'अंग्रेज़ी',
  wt:'Scrapwale में आपका स्वागत है', wb:'कुछ ही टैप में अपना कबाड़ बेचने के लिए साइन इन करें।',
  p1:'KYC वेरिफ़ाइड कबाड़ की दुकानें', p2:'बुक करने से पहले रेट देखें', p3:'दरवाज़े से पिकअप',
  google:'Google से जारी रखें', wa:'WhatsApp से जारी रखें',
  legal:'जारी रखकर आप हमारी शर्तों और प्राइवेसी पॉलिसी से सहमत होते हैं।',
  gErrT:'Google साइन-इन पूरा नहीं हुआ', gErrB:'कुछ भी नहीं बदला। फिर कोशिश करें या WhatsApp इस्तेमाल करें।',
  pt:'अपना WhatsApp नंबर डालें', pl:'मोबाइल नंबर', pph:'98765 43210', ph:'हम WhatsApp पर 6 अंकों का कोड भेजेंगे।',
  pErr:'10 अंकों का मोबाइल नंबर डालें।', send:'कोड भेजें',
  sErrT:'कोड नहीं भेज सके', sErrB:'नंबर और इंटरनेट जाँचकर फिर कोशिश करें।',
  ot:'कोड डालें', ob:'हमने {p} पर WhatsApp में 6 अंकों का कोड भेजा है।', chg:'नंबर बदलें',
  timer:'{t} में कोड दोबारा भेजें', resend:'कोड दोबारा भेजें', verify:'वेरिफ़ाई करें',
  oIncomplete:'सभी 6 अंक डालें।', oWrong:'यह कोड मेल नहीं खाता। {n} कोशिशें बची हैं।', oExp:'यह कोड एक्सपायर हो गया है। नया कोड मँगवाएँ।',
  lockT:'बहुत बार कोशिश हो गई', lockB:'सुरक्षा के लिए 15 मिनट बाद कोशिश करें या Google से साइन इन करें।', useGoogle:'Google इस्तेमाल करें',
  sent:'WhatsApp पर नया कोड भेज दिया',
  rt:'आप किस रूप में कबाड़ बेच रहे हैं?', rb:'दूसरा आप बाद में अकाउंट से जोड़ सकते हैं।',
  hh:'घर', hhS:'घर का पुराना कागज़, लोहा, प्लास्टिक और ई-वेस्ट', ind:'इंडस्ट्री', indS:'आपके कारोबार के लिए नियमित पिकअप। GST और PAN वेरिफ़िकेशन ज़रूरी।',
  rErr:'आगे बढ़ने के लिए एक चुनें।',
  nt:'अपना नाम बताइए', nb:'वेंडर पिकअप पर आपका यही नाम देखेंगे।', nl:'आपका नाम', nph:'रवि शर्मा', nErr:'आगे बढ़ने के लिए अपना नाम डालें।', fin:'सेटअप पूरा करें',
  endH:'सब तैयार है। अगला फ़्लो होम है।', endI:'अगला: इंडस्ट्री KYC फ़्लो।'
 }
};
var AFTER_AUTH='role';
let lang='en', cur='splash', opts={}, timers=[];
const st={phone:'',tries:3,role:'',name:'',langPicked:'en'};
const t=(k,v={})=>S[lang][k].replace(/\{(\w+)\}/g,(_,x)=>v[x]);
const clearTimers=()=>{timers.forEach(clearTimeout);timers.forEach(clearInterval);timers=[]};
const later=(f,ms)=>timers.push(setTimeout(f,ms));

/* ---------- small parts ---------- */
const btn=(label,cls,attrs='')=>`<button class="btn ${cls}" ${attrs}><span class="lbl">${label}</span></button>`;
const back=(to)=>`<button class="icon-btn" data-go="${to}" aria-label="${t('back')}">${ic('arrow-left')}</button>`;
const fmsg=(m)=>`<div class="fmsg" role="alert">${ic('circle-alert',16)}<span>${m}</span></div>`;
const msg=(kind,icon,title,body,extra='')=>`<div class="msg ${kind}" role="alert">${ic(icon,20)}<div><div class="mt">${title}</div><div class="mb">${body}</div>${extra}</div></div>`;
const dots=(n)=>`<div class="dots" aria-hidden="true">${[0,1,2,3].map(i=>`<span class="${i===n?'on':''}"></span>`).join('')}</div>`;
const wordmark=`<div class="wm" aria-label="Scrapwale">Scrap<i>wale</i><sup>TM</sup></div>`;
const maskPhone=()=>`+91 ${st.phone.slice(0,2)}••••• ${st.phone.slice(7)||'210'}`;
function toast(m){const p=document.getElementById('phone');p.querySelector('.toast')?.remove();const d=document.createElement('div');d.className='toast';d.setAttribute('role','status');d.textContent=m;p.appendChild(d);setTimeout(()=>d.remove(),4000)}

/* ---------- screens ---------- */
const SC={
 splash:()=>`<div class="center"><div class="stack-6">${wordmark}<div style="display:flex;justify-content:center"><div class="spinner" role="status" aria-label="${t('checking')}"></div></div><p class="t-caption muted">${t('checking')}</p></div></div>`,
 splashError:()=>`<div class="center"><div class="stack-6">${wordmark}${msg('error','triangle-alert',t('errT'),t('errB'))}${btn(t('retry'),'btn-primary','data-act="retry"')}</div></div>`,

 ob:(i)=>{
  const mocks=window.OB_MOCKS?window.OB_MOCKS():[
   `<div class="card"><div class="row"><div class="tile">${ic('truck',20)}</div><div class="grow"><div class="t-label">${t('m1a')}</div><div class="t-caption muted">${t('m1c')}</div></div></div><div class="t-display" style="margin-top:var(--space-2)">${t('m1b')}</div></div>`,
   `<div class="card">${[['paper','12–14','+₹1',0],['iron','28–31','',1],['plastic','14–16','+₹1',0]].map(r=>`<div class="row"><div class="tile">${ic('indian-rupee',16)}</div><div class="grow"><div class="t-label">${t(r[0])}</div><div class="t-caption muted">${t('est')} ₹${r[1]}${t('kg')}</div></div><span class="delta ${r[3]?'flat':''}">${r[2]||t('same')}</span></div>`).join('')}</div>`,
   `<div class="card"><div style="display:flex;gap:var(--space-2);flex-wrap:wrap"><span class="chip sel">${ic('check',16)}${t('today')}</span><span class="chip">${t('tmrw')}</span><span class="chip">${t('sat')}</span></div><div class="row" style="margin-top:var(--space-2)"><div class="tile">${ic('clock',16)}</div><div class="t-label">${t('slot')}</div></div></div>`
  ];
  const ttl=['o1t','o2t','o3t'][i], bd=['o1b','o2b','o3b'][i];
  return `<div class="bar"><span></span>${btn(t('skip'),'btn-text','data-go="lang"')}</div>
  <div class="content"><div class="hero" aria-hidden="true"><span class="da"></span><span class="db"></span><div class="mock">${mocks[i]}</div></div>
  ${dots(i)}<h1 class="t-title-lg">${t(ttl)}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t(bd)}</p></div>
  <div class="footer">${btn(t('next'),'btn-primary',`data-go="${i<2?'ob'+(i+2):'lang'}"`)}</div>`;
 },
 lang:()=>`<div class="bar">${back('ob3')}<span></span></div>
  <div class="content">${dots(3)}<h1 class="t-title-lg">${t('lt')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('lb')}</p>
  <div role="radiogroup" aria-label="${t('lt')}" class="stack-3" style="margin-top:var(--space-6)">
   ${[['hi','hi','hiSub'],['en','en','enSub']].map(([c,a,b])=>`<button class="opt" role="radio" aria-checked="${lang===c}" data-act="lang" data-v="${c}"><div class="grow"><div class="t-label-lg opt-title" lang="${c}">${t(a)}</div><div class="t-caption muted">${t(b)}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('')}
  </div></div>
  <div class="footer">${btn(t('cont'),'btn-primary','data-go="login"')}</div>`,

 login:(o)=>`<div class="content" style="padding-top:var(--space-12)"><div>${wordmark}</div>
  <h1 class="t-title-lg" style="margin-top:var(--space-8)">${t('wt')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('wb')}</p>
  <ul class="stack-3" style="list-style:none;margin-top:var(--space-6)">${[['shield-check','p1'],['indian-rupee','p2'],['truck','p3']].map(([i,k])=>`<li class="row" style="min-height:var(--space-10)"><div class="tile">${ic(i,16)}</div><span class="t-body">${t(k)}</span></li>`).join('')}</ul>
  <div class="grow"></div>
  ${o.error?`<div style="margin-bottom:var(--space-3)">${msg('error','circle-alert',t('gErrT'),t('gErrB'))}</div>`:''}</div>
  <div class="footer">
   <button class="btn btn-secondary ${o.loading?'loading':''}" data-act="google"><span class="lbl"><span style="display:inline-flex;align-items:center;justify-content:center;width:var(--space-6);height:var(--space-6);border-radius:var(--radius-full);background:var(--color-surface-sunken);font:var(--t-label);margin-right:var(--space-2)">G</span>${t('google')}</span></button>
   <button class="btn btn-secondary" data-go="phone"><span class="lbl" style="display:inline-flex;align-items:center;gap:var(--space-2)">${ic('message-circle',20)}${t('wa')}</span></button>
   <p class="t-caption muted" style="text-align:center;margin-top:var(--space-2)">${t('legal')}</p></div>`,

 phone:(o)=>`<div class="bar">${back('login')}<span></span></div>
  <div class="content"><h1 class="t-title-lg">${t('pt')}</h1>
  <div class="field" style="margin-top:var(--space-6)"><label for="ph">${t('pl')}</label>
   <div class="input ${o.err?'err':''}"><span class="prefix">+91</span><input id="ph" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="${t('pph')}" value="${st.phone}" ${o.err?'aria-invalid="true"':''}></div>
   ${o.err?fmsg(t('pErr')):`<p class="help">${t('ph')}</p>`}</div>
  ${o.failed?`<div style="margin-top:var(--space-4)">${msg('error','circle-alert',t('sErrT'),t('sErrB'))}</div>`:''}</div>
  <div class="footer">${btn(t('send'),'btn-primary '+(o.loading?'loading':''),'data-act="sendcode"')}</div>`,

 otp:(o)=>{
  const locked=o.variant==='locked', err=o.variant==='wrong'||o.variant==='expired'||o.variant==='incomplete';
  const m=o.variant==='wrong'?t('oWrong',{n:st.tries}):o.variant==='expired'?t('oExp'):o.variant==='incomplete'?t('oIncomplete'):'';
  return `<div class="bar">${back('phone')}<span></span></div>
  <div class="content"><h1 class="t-title-lg">${t('ot')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('ob',{p:maskPhone()})}</p>
  <div style="margin-top:var(--space-2)">${btn(t('chg'),'btn-text','data-go="phone" style="padding:0"')}</div>
  <div class="field" style="margin-top:var(--space-4)"><div class="otp" id="otp" role="group" aria-label="${t('ot')}">${[0,1,2,3,4,5].map(i=>`<div class="input ${err?'err':''} ${locked?'dis':''}"><input inputmode="numeric" maxlength="1" aria-label="${i+1}/6" ${locked?'disabled':''} ${err?'aria-invalid="true"':''}></div>`).join('')}</div>
  ${err?`<div style="display:flex;justify-content:center">${fmsg(m)}</div>`:''}</div>
  ${locked?`<div style="margin-top:var(--space-6)">${msg('warning','triangle-alert',t('lockT'),t('lockB'))}</div>`:`<p class="t-caption muted" style="text-align:center;margin-top:var(--space-6)" id="timer"></p><div style="display:flex;justify-content:center">${btn(t('resend'),'btn-text','id="resend" data-act="resend" hidden')}</div>`}</div>
  <div class="footer">${locked?btn(t('useGoogle'),'btn-primary','data-go="login"'):btn(t('verify'),'btn-primary '+(o.loading?'loading':''),'data-act="verify"')}</div>`;
 },

 role:(o)=>`<div class="content" style="padding-top:var(--space-12)"><h1 class="t-title-lg">${t('rt')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('rb')}</p>
  <div role="radiogroup" aria-label="${t('rt')}" class="stack-3" style="margin-top:var(--space-6)">
   ${[['household','hh','hhS','house'],['industry','ind','indS','package']].map(([v,a,b,i])=>`<button class="opt" role="radio" aria-checked="${st.role===v}" data-act="role" data-v="${v}" style="align-items:flex-start"><div class="tile">${ic(i,24)}</div><div><div class="t-label-lg opt-title">${t(a)}</div><div class="t-body muted">${t(b)}</div></div><span class="tick">${ic('check',16)}</span></button>`).join('')}
  </div>${o.err?fmsg(t('rErr')):''}</div>
  <div class="footer">${btn(t('cont'),'btn-primary','data-act="rolego"')}</div>`,

 household:(o)=>`<div class="bar">${back('role')}<span></span></div>
  <div class="content"><h1 class="t-title-lg">${t('nt')}</h1><p class="t-body-lg muted" style="margin-top:var(--space-2)">${t('nb')}</p>
  <div class="field" style="margin-top:var(--space-6)"><label for="nm">${t('nl')}</label>
   <div class="input ${o.err?'err':''}"><input id="nm" autocomplete="name" placeholder="${t('nph')}" value="${st.name}" ${o.err?'aria-invalid="true"':''}></div>
   ${o.err?fmsg(t('nErr')):''}</div></div>
  <div class="footer">${btn(t('fin'),'btn-primary '+(o.loading?'loading':''),'data-act="finish"')}</div>`
};

/* ---------- navigation ---------- */
const MAP={
 splash:['splash'], splashError:['splashError'], ob1:['ob',0], ob2:['ob',1], ob3:['ob',2], lang:['lang'], login:['login'], phone:['phone'], otp:['otp'], role:['role'], household:['household']
};
function go(name,o={}){
  clearTimers(); cur=name; opts=o;
  const [fn,arg]=MAP[name]; const phone=document.getElementById('phone');
  phone.querySelector('.toast')?.remove();
  phone.innerHTML=`<div class="screen">${SC[fn](fn==='ob'?arg:o)}</div>`;
  after(name,o); jumps();
}
function after(name,o){
  if(name==='splash') later(()=>go('ob1'),1800);
  if(name==='otp'&&o.variant!=='locked'){
    const boxes=[...document.querySelectorAll('#otp input')];
    boxes.forEach((b,i)=>{
      b.addEventListener('input',e=>{b.value=b.value.replace(/\D/g,'').slice(-1);if(b.value&&boxes[i+1])boxes[i+1].focus()});
      b.addEventListener('keydown',e=>{if(e.key==='Backspace'&&!b.value&&boxes[i-1]){boxes[i-1].focus()}});
      b.addEventListener('paste',e=>{e.preventDefault();const d=(e.clipboardData.getData('text')||'').replace(/\D/g,'').slice(0,6);d.split('').forEach((c,k)=>boxes[k].value=c);(boxes[Math.min(d.length,5)]).focus()});
    });
    boxes[0].focus();
    let left=o.variant==='expired'?0:30; const tm=document.getElementById('timer'),rs=document.getElementById('resend');
    const tick=()=>{ if(left<=0){tm.hidden=true;rs.hidden=false;return false} tm.textContent=t('timer',{t:'0:'+String(left).padStart(2,'0')});left--;return true };
    if(tick()) timers.push(setInterval(()=>{if(!tick())clearTimers()},1000));
  }
  if(name==='phone') document.getElementById('ph').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'');st.phone=e.target.value});
  if(name==='household') document.getElementById('nm').addEventListener('input',e=>st.name=e.target.value);
}
const setLoading=(sel)=>document.querySelector(sel)?.classList.add('loading');

document.addEventListener('click',e=>{
  const g=e.target.closest('[data-go]'); if(g){go(g.dataset.go);return}
  const a=e.target.closest('[data-act]'); if(!a) return;
  const act=a.dataset.act;
  if(act==='retry'){go('splash')}
  if(act==='lang'){lang=a.dataset.v;document.documentElement.lang=lang;go('lang');seg()}
  if(act==='google'){a.classList.add('loading');later(()=>go(AFTER_AUTH),1200)}
  if(act==='sendcode'){
    if(st.phone.length!==10){go('phone',{err:true});return}
    a.classList.add('loading'); later(()=>{st.tries=3;go('otp',{variant:'ok'})},1000);
  }
  if(act==='resend'){toast(t('sent'));go('otp',{variant:'ok'});toast(t('sent'))}
  if(act==='verify'){
    const code=[...document.querySelectorAll('#otp input')].map(i=>i.value).join('');
    if(code.length<6){go('otp',{variant:'incomplete'});return}
    a.classList.add('loading');
    later(()=>{ if(code==='123456'){go(AFTER_AUTH)} else { st.tries--; go('otp',{variant:st.tries<=0?'locked':'wrong'}) } },900);
  }
  if(act==='role'){st.role=a.dataset.v;go('role')}
  if(act==='rolego'){ if(!st.role){go('role',{err:true})} else if(st.role==='household'){go('household')} else {toast(t('endI'))} }
  if(act==='finish'){
    if(!st.name.trim()){go('household',{err:true});return}
    a.classList.add('loading'); later(()=>{go('household');toast(t('endH'))},900);
  }
});

/* ---------- review panel ---------- */
let GROUPS=[
 ['Start',[['splash','Splash (loading)'],['splashError','Splash: no connection']]],
 ['Onboarding',[['ob1','Panel 1: pickup'],['ob2','Panel 2: rates'],['ob3','Panel 3: schedule'],['lang','Language choice']]],
 ['Sign in',[['login','Sign in'],['login',  'Sign in: Google failed',{error:true}],['login','Sign in: Google loading',{loading:true}]]],
 ['WhatsApp code',[['phone','Phone number'],['phone','Phone: invalid number',{err:true}],['phone','Phone: sending',{loading:true}],['phone','Phone: could not send',{failed:true}],['otp','OTP'],['otp','OTP: wrong code',{variant:'wrong'}],['otp','OTP: expired',{variant:'expired'}],['otp','OTP: locked',{variant:'locked'}],['otp','OTP: verifying',{variant:'ok',loading:true}]]],
 ['Profile setup',[['role','Household or Industry'],['role','Role: nothing chosen',{err:true}],['household','Household name'],['household','Name: missing',{err:true}],['household','Name: saving',{loading:true}]]]
];
function jumps(){
  const el=document.getElementById('jumps'); el.innerHTML='';
  GROUPS.forEach(([title,items])=>{
    const h=document.createElement('h3');h.textContent=title;el.appendChild(h);
    items.forEach(([n,label,o])=>{
      const b=document.createElement('button');b.className='jump';b.textContent=label;
      b.setAttribute('aria-current',String(n===cur&&JSON.stringify(o||{})===JSON.stringify(opts)));
      b.onclick=()=>{if(n==='phone'&&o&&o.failed)st.phone=st.phone||'9876543210';if(n==='otp'&&!st.phone)st.phone='9876543210';st.tries=o&&o.variant==='wrong'?2:3;go(n,o||{})};
      el.appendChild(b);
    });
  });
}
function seg(){
  const mk=(id,items,cur,fn)=>{const e=document.getElementById(id);e.innerHTML='';items.forEach(([v,l])=>{const c=document.createElement('button');c.className='chip'+(v===cur?' sel':'');c.innerHTML=(v===cur?ic('check',16):'')+l;c.onclick=()=>fn(v);e.appendChild(c)})};
  mk('seg-lang',[['en','English'],['hi','हिन्दी']],lang,v=>{lang=v;document.documentElement.lang=v;seg();go(cur,opts)});
  const th=document.documentElement.dataset.theme||'light';
  mk('seg-theme',[['light','Light'],['dark','Dark']],th,v=>{document.documentElement.dataset.theme=v;seg()});
}
document.documentElement.dataset.theme='light';
function boot(){seg(); go('splash');}
