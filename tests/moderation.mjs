import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {submit,review,gallery} from '../netlify/lib/moderate.mjs';

const origin='https://deploy-preview-5--finalsaluteproject.netlify.app';
async function setup(consent=true){
  const map=new Map();
  const store={
    get:async key=>map.get(key),
    set:async (key,value)=>map.set(key,value),
    setJSON:async (key,value,opts)=>{
      if(opts?.onlyIfNew&&map.has(key))return {modified:false};
      map.set(key,value);return {modified:true};
    },
    delete:async key=>map.delete(key),
    list:async ({prefix})=>({blobs:[...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})
  };
  const body=new FormData();
  for(const [k,v] of Object.entries({story:'A <test> story',credit:'Anonymous',byline:'Private',email:'test@example.com','story-consent':'website-v1'}))body.set(k,v);
  if(consent)body.set('photo-consent','website-v1');
  const bytes=jpeg.encode({data:Buffer.alloc(64),width:4,height:4}).data;
  for(const i of [1,2])body.set('photo'+i,new Blob([bytes],{type:'image/jpeg'}),'test.jpg');
  let mail;
  const res=await submit(new Request(origin,{method:'POST',headers:{origin},body}),store,origin,'fake',async (_,opts)=>{
    mail=JSON.parse(opts.body);return {ok:true};
  });
  if(!consent){assert.equal(res.status,400);assert.equal(mail,undefined);return}
  assert.equal(res.status,201);
  assert.equal(mail.attachments.length,2);
  assert.ok(!mail.html.includes('<test>'));
  const token=mail.html.match(/#([a-f0-9]{64})\/approve/)[1];
  assert.ok(mail.html.includes('#'+token+'/deny'));
  const decide=(action,key=token)=>review(new Request(origin,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token:key,action})}),store,origin);
  const list=async()=> (await gallery(new Request(origin),store)).json();
  const photo=()=>gallery(new Request(origin+'/?id='+[...map.keys()].find(k=>k.startsWith('image/'))?.split('/')[1]+'&photo=0'),store);
  assert.equal((await review(new Request(origin),store,origin)).status,405);
  assert.equal((await decide('view')).status,200);
  assert.equal((await photo()).status,404);
  assert.deepEqual(await list(),[]);
  return {map,decide,list,photo};
}
test('approval includes two images and excludes contact and hidden byline',async()=>{
  const {decide,list,photo}=await setup();
  assert.equal((await decide('approve')).status,200);
  assert.equal((await decide('deny')).status,409);
  const items=await list();
  assert.equal(items[0].photos.length,2);
  assert.doesNotMatch(JSON.stringify(items),/example.com|Private/);
  assert.equal((await photo()).status,200);
});
test('denial stays private and blocks reuse',async()=>{
  const {decide,list}=await setup();
  assert.equal((await decide('deny')).status,200);
  assert.equal((await decide('approve')).status,409);
  assert.deepEqual(await list(),[]);
});
test('expired and unknown links cannot publish',async()=>{
  const {decide,map,list}=await setup();
  for(const [k,v] of map)if(k.startsWith('pending/'))v.expires=0;
  assert.equal((await decide('approve')).status,410);
  assert.equal((await decide('approve','1'.repeat(64))).status,410);
  assert.deepEqual(await list(),[]);
});
test('concurrent decisions only accept the first',async()=>{
  const {decide}=await setup();
  assert.deepEqual((await Promise.all([decide('approve'),decide('deny')])).map(r=>r.status).sort(),[200,409]);
});
test('photo consent required',()=>setup(false));
