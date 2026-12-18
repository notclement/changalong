import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Meanings} from './worker.mjs';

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
  const lyrics=JSON.parse(JSON.parse(options.body).messages[1].content).lyrics;
  assert.ok(lyrics.endsWith('ending') && lyrics.startsWith('start\na') && lyrics.length<6010);
  calls++;
  return Response.json({choices:[{finish_reason:'stop',message:{content:expected}}]});
};
assert.equal((await request('hello')).status,404);
assert.equal((await request(1,'https://another.invalid')).status,403);
const [first,second] = await Promise.all([request(1),request(1)]);
assert.equal((await first.json()).meaning,expected);
assert.equal((await second.json()).meaning,expected);
assert.equal((await request(1)).headers.get('X-Meaning-Cache'),'HIT');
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
