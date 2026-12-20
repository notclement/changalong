import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Meanings,creditStatus} from './worker.mjs';

const db = new DatabaseSync(':memory:');
const sql = {exec(query,...args){ const rows = db.prepare(query).all(...args); return {toArray:()=>rows}; }};
const env = {APP_ORIGIN:'https://sing.clement.sg', DAILY_LIMIT:'2', DEEPSEEK_API_KEY:'test-only'};
const service = new Meanings({storage:{sql}},env);
env.MEANINGS = {get:()=>service,idFromName:s=>s};
const request = (id,origin=env.APP_ORIGIN) => worker.fetch(new Request('https://test.invalid/meaning/'+id,{headers:{Origin:origin}}),env);
let calls=0, lookups=0;
const expected = 'The narrator is trying to say goodbye while grieving a lost relationship.';
globalThis.fetch = async (url,options) => {
  if(url.startsWith('https://lrclib.net/api/get/')){
    lookups++;
    assert.equal(options.headers,undefined);
    return Response.json({id:+url.split('/').pop(),syncedLyrics:'[00:01]start\n[00:02]start\n'+ 'a'.repeat(7000)+'\nending'});
  }
  assert.equal(options.headers.Authorization,'Bearer test-only');
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  const prompt=JSON.parse(options.body).messages[0].content;
  assert.match(prompt,/singular they/);
  assert.match(prompt,/vocalist, narrator, addressee/);
  assert.match(prompt,/僕/);
  assert.match(JSON.parse(options.body).messages[0].content,/60 to 80 words total/);
  const lyrics=JSON.parse(JSON.parse(options.body).messages[1].content).lyrics;
  assert.ok(lyrics.endsWith('ending') && lyrics.startsWith('start\na') && lyrics.length<6010);
  calls++;
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({meaning:expected,englishTitle:"The Moon"})}}]});
};
assert.equal((await request('hello')).status,404);
assert.equal((await request(1,'https://another.invalid')).status,403);
service.save('1','Legacy guess that should not reach any new or returning listener.');
const [first,second] = await Promise.all([request(1),request(1)]);
assert.equal((await first.json()).meaning,expected);
assert.equal((await second.json()).meaning,expected);
assert.equal((await request(1)).headers.get('X-Meaning-Cache'),'HIT');
const fresh=await worker.fetch(new Request('https://test.invalid/meaning-v3/1',{headers:{Origin:env.APP_ORIGIN}}),env);
assert.equal(fresh.headers.get('X-Meaning-Cache'),'HIT');
assert.deepEqual(await fresh.json(),{meaning:expected,englishTitle:"The Moon"});
assert.equal(lookups,1);
assert.equal((await request(5)).status,200);
assert.equal((await request(6)).status,429);
assert.equal((await request(1)).headers.get('X-Meaning-Cache'),'HIT');
assert.equal(calls,2);
assert.equal(lookups,2);
console.log('Worker tests passed');

const entry = {id:{$t:'test.post-1234567891234567890'},title:{$t:'Xu Jianqiu 徐剑秋 - Test 我的世界可以没有你【English】'},
  link:[{rel:'alternate',href:'https://www.lyricpinyin.com/2025/09/test.html'}],
  content:{$t:'<p>中文第一行<br>English<br>💞🎤歌词 Lyrics：💞<br>徐剑秋<br>我的世界可以没有你<br>作曲：作曲人<br>第一行<br>第二行<br><script>忽略这行</script>第三行<br>第四行</p>'}};
globalThis.fetch = async url=>{
  assert.ok(url.startsWith('https://www.lyricpinyin.com/feeds/posts/'));
  return Response.json(url.includes('summary')?{feed:{entry:[entry]}}:{entry});
};
const lyrics = title=>worker.fetch(new Request('https://test.invalid/lyrics?title='+encodeURIComponent(title),{headers:{Origin:env.APP_ORIGIN}}),env);
const tracks=await (await lyrics('我的世界可以没有你')).json();
assert.equal(tracks.length,1);
assert.equal(tracks[0].id,'p1234567891234567890');
assert.equal(tracks[0].artistName,'徐剑秋');
assert.equal(tracks[0].plainLyrics,'第一行\n第二行\n第三行\n第四行');
assert.deepEqual(await (await lyrics('我的世界')).json(),[]);
assert.deepEqual(await (await lyrics('https://example.org')).json(),[]);
assert.equal(calls,2);
console.log('LyricPinyin feed checks passed');
const search = (params,origin=env.APP_ORIGIN)=>worker.fetch(new Request('https://test.invalid/search?'+new URLSearchParams(params),{headers:{Origin:origin}}),env);
const input={title:'Those Were the Days',artist:'JJ Lin'};
let searches=0;
globalThis.fetch=async(url,opts)=>{
  searches++;
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  const data=JSON.parse(opts.body);
  assert.equal(data.model,'deepseek-flash');
  const fields=JSON.parse(data.messages[1].content);
  return Response.json({choices:[{finish_reason:'stop',message:{content:fields.initials?'UNKNOWN':'那些你很冒险的梦|那些你很冒險的夢|林俊杰'}}]});
};
assert.equal((await search(input)).status,503);
env.SEARCH_DAILY_LIMIT='2';
assert.equal((await search(input,'https://other.invalid')).status,403);
for(const q of [{title:''},{title:'x'.repeat(101)},{initials:'!!!'},{...input,prompt:'other'}]) assert.equal((await search(q)).status,400);
const pair=await Promise.all([search(input),search(input)]);
for(const r of pair) assert.match((await r.json()).suggestions,/林俊杰/);
assert.equal(searches,1);
assert.equal((await search({initials:'abcdef'}).then(r=>r.json())).suggestions,'');
assert.equal((await search({initials:'abcdef'})).headers.get('X-Meaning-Cache'),'HIT');
assert.equal((await search({title:'another'})).status,429);
assert.equal((await search(input)).status,200);
assert.equal((await request(1)).status,200);
assert.equal(searches,2);
console.log('Separate search quota and cache passed');

db.prepare('UPDATE meanings SET created=? WHERE id=?').run(Date.now()-360*86400000,'meaning:v3:1');
service.lastCleanup=0;
service.save('meaning:v3:2',JSON.stringify({meaning:expected,englishTitle:''}));
assert.equal((await request(1)).headers.get('X-Meaning-Cache'),'HIT');
db.prepare('UPDATE meanings SET created=? WHERE id=?').run(Date.now()-375*86400000,'meaning:v3:1');
assert.equal((await request(1)).headers.get('X-Meaning-Cache'),'STALE');
assert.equal(calls,2);
assert.equal(creditStatus({is_available:false}),'low');
assert.equal(creditStatus({is_available:true,balance_infos:[{currency:'CNY',total_balance:'13'}]}),'ok');
assert.equal(creditStatus({is_available:true,balance_infos:[{currency:'USD',total_balance:'0.07'}]}),'low');
assert.equal(creditStatus({}),'unknown');
const artist=(params)=>worker.fetch(new Request('https://test.invalid/artist?'+new URLSearchParams(params),{headers:{Origin:env.APP_ORIGIN}}),env);
const r={trackName:'测试歌曲',artistName:'房東的貓',trackId:1,artistId:19,trackTimeMillis:350000};
let apple=0;
globalThis.fetch=async (url,opts)=>{
  apple++;
  assert.equal(opts.headers,undefined);
  return Response.json({results:[url.includes('/search?')?r:{...r,artistName:"The Landlord's Cats"}]});
};
const a={title:r.trackName,artist:"The Landlord's Cats"};
assert.equal((await artist({initials:'aa'})).status,400);
for(const res of await Promise.all([artist(a),artist(a)]))assert.equal((await res.json()).zh,r.artistName);
assert.equal((await artist({...a,artist:'The Landlord’s Cats'})).headers.get('X-Meaning-Cache'),'HIT');
assert.equal(apple,2);
for(const x of [{artistId:3},{trackId:4},{trackTimeMillis:355000},{artistName:'Other'}]){
  const {linkArtist}=await import('./credits.mjs');
  assert.equal(linkArtist(a.title,a.artist,[r],[{...r,artistName:a.artist,...x}]),null);
}
assert.equal((await artist({...a,title:'测试歌曲 (Live)'}).then(r=>r.json())),null);
assert.equal(apple,3);
console.log('Artist verification, cache lifetime and operator diagnostics passed');

const cache=new Map();
globalThis.caches={default:{
  async match(request){return cache.get(request.url)?.clone()},
  async put(request,r){cache.set(request.url,r)}
}};
const edge=async (params,origin=env.APP_ORIGIN)=>{
  const pending=[];
  const response=await worker.fetch(new Request('https://test.invalid/lrclib?'+new URLSearchParams(params),
    {headers:{Origin:origin}}),env,{waitUntil:p=>pending.push(p)});
  await Promise.all(pending);
  return response;
};
let count=0;
globalThis.fetch=async (url,opts)=>{
  assert.equal(new URL(url).origin,'https://lrclib.net');
  assert(!opts.headers.Authorization);
  count++;
  return Response.json([{id:11,syncedLyrics:'[00:00]test'}]);
};
assert.equal((await edge({track_name:'如常',artist_name:'房东的猫'})).headers.get('X-Lyrics-Cache'),'MISS');
assert.equal((await edge({artist_name:'房东的猫',track_name:'如常'})).headers.get('X-Lyrics-Cache'),'HIT');
assert.equal((await edge({artist_name:'房东的猫',track_name:'如常'},'https://example.org')).status,403);
assert.equal((await edge({q:'如常',url:'x'})).status,400);
assert.equal(count,1);
globalThis.fetch=async()=>Response.json([]);
assert.equal((await edge({q:'new song'})).headers.get('Cache-Control'),'no-store');
globalThis.fetch=async()=>new Response(null,{status:429,headers:{'Retry-After':'30'}});
assert.equal((await edge({q:'new song'})).headers.get('Retry-After'),'30');
assert.equal(cache.size,1);
console.log('Edge cache hits, origin, empty results and backoff passed');

assert.equal((await artist({...a,trackId:'abc'})).status,400);
globalThis.fetch=async url=>Response.json({results:[{...r,trackId:3,trackName:'云烟成雨',
  artistName:url.includes('country=TW')?r.artistName:a.artist}]});
const next={...a,title:'云烟成雨'};
assert.equal(await artist({...next,trackId:2}).then(r=>r.json()),null);
assert.equal((await artist({...next,trackId:3}).then(r=>r.json())).zh,r.artistName);
assert.equal((await artist(next)).headers.get('X-Meaning-Cache'),'HIT');
console.log('Independent catalog ID verification passed');

const seed=await artist({title:'如常',artist:"The Landlord’s Cats"});
assert.equal((await seed.json()).trackId,1767297052);
let failures=0;
globalThis.fetch=async()=>{failures++;return new Response(null,{status:403})};
assert.equal(await artist({...a,title:'未收录歌名'}).then(r=>r.json()),null);
assert.equal(await artist({...a,title:'另一个歌名'}).then(r=>r.json()),null);
assert.equal(failures,1);
console.log('Preverified recording catalog and provider cooldown passed');

const translation=(id,origin=env.APP_ORIGIN)=>worker.fetch(new Request('https://test.invalid/translation/'+id,{headers:{Origin:origin}}),env);
assert.equal((await translation('1?lyrics=x')).status,404);
assert.equal((await translation('1','https://example.org')).status,403);
assert.equal((await translation('1')).status,429);
env.DAILY_LIMIT='5';
let translations=0;
globalThis.fetch=async(url,opts)=>{
  if(url.startsWith('https://lrclib.net/api/get/'))return Response.json({id:Number(url.split('/').pop()),
    syncedLyrics:'[00:00]作詞：作者\n[00:01]<00:01>星星\n[00:02]月亮\n[00:03]星星'});
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  const body=JSON.parse(opts.body);
  assert.deepEqual(JSON.parse(body.messages[1].content),{0:'星星',1:'月亮'});
  ++translations;
  return Response.json({choices:[{finish_reason:'stop',message:{content:translations===1?'{"0":"Stars"}':'{"0":"Stars","1":"Moon"}'}}]});
};
assert.equal((await translation(2)).status,502);
const pairRequests=await Promise.all([translation(2),translation(2)]);
for(const r of pairRequests)assert.deepEqual((await r.json()).translation,[['星星','Stars'],['月亮','Moon']]);
assert.equal(translations,2);
assert.equal((await request(2)).headers.get('X-Meaning-Cache'),'HIT');
assert.equal((await translation(3)).status,200);
assert.equal((await request(9)).status,429);
assert.equal((await translation(2)).headers.get('X-Meaning-Cache'),'HIT');
console.log('Translation validation, coalescing, separate cache keys and shared daily cap passed');
env.SEARCH_DAILY_LIMIT='10';
let editionCalls=0;
globalThis.fetch=async(url,opts)=>{
  editionCalls++;
  const input=JSON.parse(JSON.parse(opts.body).messages[1].content);
  assert.equal(input.edition,'en');
  return Response.json({choices:[{finish_reason:'stop',message:{content:input.artist==='YOASOBI'?'たぶん|ja':'Guess|en'}}]});
};
const english={title:"Haven't (English Version)",artist:'YOASOBI',edition:'en'};
assert.equal((await search({...english,edition:'bad'})).status,400);
assert.equal((await (await search(english)).json()).suggestions,'たぶん|ja');
assert.equal((await search(english)).headers.get('X-Meaning-Cache'),'HIT');
assert.equal((await (await search({...english,artist:'Other'})).json()).suggestions,'');
assert.equal(editionCalls,2);
