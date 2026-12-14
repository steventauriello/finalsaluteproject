import {randomBytes,createHash} from 'node:crypto';
import jpeg from 'jpeg-js';

const week = 7*86400000;
const hash = value => createHash('sha256').update(value).digest('hex');
const esc = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const errors = status => Response.json({error:status},{status,headers:{'Cache-Control':'no-store'}});
function image(file) {
  if (!file.size || file.size>1250000 || file.type!=='image/jpeg') throw Error();
  return file.arrayBuffer().then(bytes=>{
    const {width,height,data}=jpeg.decode(Buffer.from(bytes),{maxResolutionInMP:2,maxMemoryUsageInMB:96,tolerantDecoding:false});
    // Re-encode pixels only, dropping EXIF, GPS, comments and original names.
    return Buffer.from(jpeg.encode({width,height,data},85).data).toString('base64');
  });
}

export async function submit(req,store,origin,key,send=fetch) {
  if(req.method!=='POST') return errors(405);
  if(!key) return errors(503);
  if(req.headers.get('origin')!==origin) return errors(403);
  let data,files,email,reference;
  try {
    const form=await req.formData();
    const read=(field,limit)=>{const s=(form.get(field)??'').trim();if(s.length>limit) throw Error();return s};
    const story=read('story',2500),branch=read('branch',50),choice=read('credit',40);
    const credit=choice==='Anonymous'?'Anonymous':choice==='First name and last initial'?read('byline',40):'';
    email=read('email',254);
    reference=read('reference',36);
    if(!story||!credit||!/^\S+@[^@\s]+\.\S+$/.test(email)||read('bot-field',200)||form.get('story-consent')!=='website-v1') throw Error();
    const photos=[...form.values()].filter(x=>typeof x!=='string'&&x.size);
    if(photos.length>2 || (photos.length && form.get('photo-consent')!=='website-v1')) throw Error();
    files=[];
    for(const file of photos) files.push(await image(file));
    data={story,branch,credit,count:files.length};
  }catch{return errors(400)}
  const token=randomBytes(32).toString('hex'),id=hash(token);
  const expires=Date.now()+week;
  for(const [i,content] of files.entries()) await store.set('image/'+id+'/'+i,content);
  await store.setJSON('pending/'+id,{data,email,reference,expires,consent:'website-v1',photoConsent:files.length>0});
  const buttons=['approve','deny'].map((action,i)=>
    '<a style="display:inline-block;margin:6px;padding:14px 18px;border-radius:8px;font-weight:bold;color:white;background:'+(i?'#853334':'#166044')+'" href="'+origin+'/review.html#'+token+'/'+action+'">'+(i?'Deny':'Approve &amp; Publish')+'</a>').join('');
  const html='<div style="font:17px/1.55 Arial;color:#142337;max-width:580px;margin:auto"><h2>Final Salute Project</h2><p>Public credit: '+esc(data.credit)+' · '+esc(data.branch)+'</p><p style="white-space:pre-wrap">'+esc(data.story)+'</p>'+
    files.map((_,i)=>'<img style="width:100%;max-width:520px" src="cid:photo'+i+'" alt="Submitted photo '+(i+1)+'">').join('')+
    '<p>Check names, faces and engravings before publishing. Contact (private): '+esc(email)+'</p>'+buttons+
    '<p>Netlify Forms reference: '+esc(reference)+'</p><p>Confirm on the next screen. Links expire in seven days. Keep this email private. Anyone with a link can decide.</p></div>';
  const result=await send('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify({
    from:'Final Salute Project <stories@notify.freedomcrateco.com>',to:['steven@freedomcrateco.com'],
    subject:(origin.includes('deploy-preview-')?'[Preview] ':'')+'Final Salute Project — Story for approval',
    html,attachments:files.map((content,i)=>({content,filename:'photo'+i+'.jpg',content_id:'photo'+i}))
  })});
  if(!result.ok) return errors(502);
  return Response.json({received:true},{status:201});
}

export async function review(req,store,origin) {
  if(req.method!=='POST')return errors(405);
  if(req.headers.get('origin')!==origin||!req.headers.get('content-type')?.startsWith('application/json'))return errors(403);
  const {token,action}=await req.json().catch(()=>({}))||{};
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||!['view','approve','deny'].includes(action))return errors(400);
  const id=hash(token),key='decision/'+id;
  if(await store.get(key))return errors(409);
  const record=await store.get('pending/'+id,{type:'json'});
  if(!record||record.expires<=Date.now())return errors(410);
  const {data}=record;
  if(action==='view'){
    const photos=[];
    for(let i=0;i<data.count;i++)photos.push(await store.get('image/'+id+'/'+i));
    return Response.json({...data,photos},{headers:{'Cache-Control':'no-store'}});
  }
  const value=action==='approve'?{published:Date.now(),...data}:{denied:true};
  const {modified}=await store.setJSON(key,value,{onlyIfNew:true});
  if(!modified)return errors(409);
  // A single immutable decision controls both the listing and image access.
  await store.delete('pending/'+id).catch(()=>{});
  if(action==='deny')for(let i=0;i<data.count;i++)await store.delete('image/'+id+'/'+i).catch(()=>{});
  return Response.json({action});
}

export async function gallery(req,store) {
  if(req.method!=='GET')return errors(405);
  const params=new URL(req.url).searchParams;
  const id=params.get('id'),i=params.get('photo');
  if(id!==null){
    if(!/^[a-f0-9]{64}$/.test(id)||!/^([01])$/.test(i))return errors(404);
    const item=await store.get('decision/'+id,{type:'json'});
    if(!item?.published||Number(i)>=item.count)return errors(404);
    const content=await store.get('image/'+id+'/'+i);
    if(!content)return errors(404);
    return new Response(Buffer.from(content,'base64'),{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=300'}});
  }
  const {blobs}=await store.list({prefix:'decision/'});
  const entries=await Promise.all(blobs.map(async({key})=>{
    const entry=await store.get(key,{type:'json'});
    if(!entry?.published)return null;
    const {published,credit,story,branch,count}=entry;
    return {published,credit,story,branch,photos:Array.from({length:count},(_,i)=>({
      src:'/.netlify/functions/story-gallery?id='+key.split('/')[1]+'&photo='+i,alt:'Story photo '+(i+1)
    }))};
  }));
  return Response.json(entries.filter(Boolean).sort((a,b)=>b.published-a.published),{headers:{'Cache-Control':'no-store'}});
}
