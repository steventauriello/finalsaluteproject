import {getStore} from '@netlify/blobs';

export function endpoint(handle){
  return async (request,context)=>{
    const url=new URL(request.url);
    const production=context.deploy.context==='production' && url.hostname==='finalsaluteproject.org';
    const preview=context.deploy.context==='deploy-preview' && /^deploy-preview-\d+--finalsaluteproject\.netlify\.app$/.test(url.hostname);
    if(url.protocol!=='https:'||url.port||(!production&&!preview))return new Response(null,{status:403});
    const store=getStore({name:production?'published-stories':'stories-'+url.hostname.split('--')[0],consistency:'strong'});
    try{return await handle(request,store,url.origin,Netlify.env.get('STORY_MAIL_KEY'))}
    catch{return new Response(null,{status:503})}
  };
}
