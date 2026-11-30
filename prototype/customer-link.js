/* Linking: Industry sign-up lands on Home with the KYC prompt (KYC screens are a later flow) */
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]'); if(!a||a.dataset.act!=='rolego'||cur!=='role'||st.role!=='industry')return;
 e.stopImmediatePropagation(); a.classList.add('loading');
 later(()=>go('chome',{set:{phase:'loading',profile:'industry',both:false,kyc:'none',order:null,fresh:true,sheet:false}}),900);
},true);
