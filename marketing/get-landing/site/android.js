const modal=document.querySelector('dialog'),form=modal.querySelector('form'),msg=modal.querySelector('[role=status]'),submit=form.querySelector('.submit');
if(/Android/i.test(navigator.userAgent)||new URLSearchParams(location.search).get("platform")==="android"){
 document.body.classList.add('android');
 document.querySelector('.intro .kicker').innerHTML='Android coming soon';
 document.querySelector('nav .cta').outerHTML='<button class="cta" data-open>Notify me</button>';
 document.querySelector('.steps li').innerHTML='<b>1</b><h3>Get notified</h3><p>Join the list for an email when the Android app launches.</p>';
 for(const el of document.querySelectorAll('.join span'))el.innerHTML='<small>Android</small>Notify me';
}
let placement;
for(const el of document.querySelectorAll('[data-open]'))el.onclick=()=>{
 placement=el.closest('nav')?'header':el.closest('main')?'hero':el.closest('details')?'faq':'bottom';
 modal.showModal();if(!form.hidden)form.querySelector('input').focus()
};
modal.querySelector('.close').onclick=()=>modal.close();
const WAITLIST_URL='https://fbzetvkbhneptvfruilw.supabase.co/rest/v1/rpc/join_android_waitlist',
 WAITLIST_KEY='sb_publishable_v56ifu8hqGA_hPqI1yuB4g_6bgxy6P3';
async function register(email,meta){
 const r=await fetch(WAITLIST_URL,{method:'POST',headers:{'Content-Type':'application/json',apikey:WAITLIST_KEY},
  body:JSON.stringify({p_email:email,p_page:meta.page,p_placement:meta.placement,p_utm_campaign:meta.utm_campaign,
   p_utm_source:meta.utm_source,p_utm_medium:meta.utm_medium,p_utm_content:meta.utm_content,p_utm_term:meta.utm_term,
   p_website:form.querySelector('[name=website]').value})});
 if(!r.ok){let m='';try{m=(await r.json()).message}catch{}throw new Error(m||'failed')}
}
form.onsubmit=async e=>{
 e.preventDefault();submit.disabled=true;msg.textContent='Saving…';
 const params=new URLSearchParams(location.search);
 const tags=Object.fromEntries(['utm_campaign','utm_source','utm_medium','utm_content','utm_term'].map(k=>[k,(params.get(k)||'').slice(0,100)]));
 try{
 await register(form.querySelector('input').value.trim(),{...tags,page:variant||'home',placement});
 form.hidden=true;modal.querySelector('h2').textContent='You’re on the list!';msg.textContent='We’ll email you when Pickleball App launches on Android.';
 }catch(err){msg.textContent=err.message==='invalid_email'?'Please check your email address.':err.message==='rate_limited'?'Too many sign-ups right now. Please try again in a little while.':'We couldn’t save your email. Please try again later.'}finally{submit.disabled=false}
};
