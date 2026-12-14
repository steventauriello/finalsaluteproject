(async()=>{
  const [token,action]=location.hash.slice(1).split('/');
  history.replaceState(null,'',location.pathname);
  const $=s=>document.querySelector(s);
  const confirm=$('#confirm'),cancel=$('#cancel'),status=$('#status');
  const approve=action==='approve';
  function finish(message){
    confirm.hidden=cancel.hidden=$('article').hidden=true;
    $('#heading').textContent='Story review';
    status.textContent=message;
    window.scrollTo(0,0);
  }
  async function request(decision){
    const res=await fetch('/.netlify/functions/story-review',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:decision})});
    if(res.status===409)throw Error('This story already has a decision. Nothing was changed.');
    if(res.status===410)throw Error('This link expired or is unavailable. Nothing was changed.');
    if(!res.ok)throw Error('Could not verify the decision. Reopen the email link to check.');
    return res.json();
  }
  if(!['approve','deny'].includes(action)||!/^[a-f0-9]{64}$/.test(token))return finish('Open the original link in your email.');
  try{
    const item=await request('view');
    $('#heading').textContent=approve?'Publish this story?':'Deny this story?';
    $('#credit').textContent=[item.credit,item.branch].filter(Boolean).join(' · ');
    $('#copy').textContent=item.story;
    for(const photo of item.photos){
      const img=new Image();
      img.src='data:image/jpeg;base64,'+photo;
      img.alt='Submitted story photo';
      await img.decode();
      $('figure').append(img);
    }
    $('article').hidden=confirm.hidden=cancel.hidden=false;
    status.textContent=approve?'Check the name, faces and engravings. Confirming makes the story and photos public.':'This keeps the story and photos off the site. This decision is final.';
    confirm.textContent=approve?'Confirm & publish':'Confirm denial';
    cancel.onclick=()=>finish('No changes made. You can reopen the email link.');
    confirm.onclick=async()=>{
      confirm.disabled=cancel.disabled=true;
      try{
        const result=await request(action);
        if(result.action!==action)throw Error();
        finish(approve?'Published. Refresh the Stories section to see it.':'Denied. This story stays off the website.');
      }catch(e){finish(e.message||'Check your email link again.')}
    };
  }catch(e){finish(e.message||'Unable to load this story.')}
})();
