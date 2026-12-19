import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {lookupKugou} from './kugou.mjs';
const app='https://sing.clement.sg';
const title='测试歌曲',artist='歌手甲 & 歌手乙';
const entry={song:title,singer:'歌手乙、歌手甲',duration:263,id:'12345',accesskey:'test-only'};
let entries=[entry],stored,requests=0;
const env={APP_ORIGIN:app,MEANINGS:{idFromName:()=>1,get:()=>({fetch:async r=>{stored=await r.json();return new Response()}})}};
const req=params=>new Request('https://example.test/kugou?'+new URLSearchParams(params),{headers:{Origin:app}});
const text=Array.from({length:18},(_,i)=>'[0'+Math.floor(i/4)+':'+String(i%4*15).padStart(2,'0')+'.00]这是模拟测试'+i).join('\n');
let lrc=text;
global.fetch=async (url,options)=>{
  assert.equal(options.redirect,'manual');
  requests++;
  assert.equal(new URL(url).hostname,'lyrics.kugou.com');
  return Response.json(url.includes('/search?')?{candidates:entries}:{content:Buffer.from(lrc).toString('base64')});
};
for(const extra of [{seconds:-1},{seconds:10,url:'https://example.test'},{seconds:''}]){
  assert.equal((await worker.fetch(req({title,artist,...extra}),env)).status,400);
}
assert.equal(requests,0);
const response=await worker.fetch(req({title,artist,seconds:263}),env);
assert.equal(response.status,200);
const rows=await response.json();
assert.deepEqual(rows,[stored]);assert.equal(stored.id,'k12345');assert(!JSON.stringify(rows).includes(entry.accesskey));
entries=[{...entry,duration:263000}];
assert.equal((await lookupKugou(title,artist,263))[0].duration,263);
for(const change of [{duration:290},{song:title+'现场'},{singer:'歌手甲'},{singer:'歌手甲 & 歌手丙'}]){
  entries=[{...entry,...change}];assert.deepEqual(await lookupKugou(title,artist,263),[]);
}
entries=[entry,{...entry,duration:287}];assert.deepEqual(await lookupKugou(title,artist),[]);
entries=[entry];
for(lrc of [text.slice(0,50),text.replace(/\[\d+:[\d.]+\]/g,'[00:01]'),text+'\n[09:00]测试']){
  assert.deepEqual(await lookupKugou(title,artist,263),[]);
}
console.log('KuGou fallback validation, performer set, duration units, timestamps and cache passed');
