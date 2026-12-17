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
form.onsubmit=async e=>{
 e.preventDefault();submit.disabled=true;msg.textContent='Saving…';
 const params=new URLSearchParams(location.search);
 const tags=Object.fromEntries(['utm_campaign','utm_source','utm_medium','utm_content','utm_term'].map(k=>[k,(params.get(k)||'').slice(0,100)]));
 try{
 await register(form.querySelector('input').value.trim(),{...tags,page:variant||'home',placement});
 form.hidden=true;modal.querySelector('h2').textContent='You’re on the list!';msg.textContent='We’ll email you when Pickleball App launches on Android.';
 }catch{msg.textContent='We couldn’t save your email. Please try again later.'}finally{submit.disabled=false}
};
form.querySelector('input').disabled=true;
submit.disabled=true;
submit.style.opacity='.6';
msg.textContent='Preview only. Email collection is off.';
