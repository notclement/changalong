import assert from 'node:assert/strict';
import {convert,lookupAml,getAml} from './amll.mjs';
import worker from './worker.mjs';
const xml='<tt><p begin="0:04.000" end="6">再见</p><p begin="00:01.250" end="00:03.000">'+
  '<span begin="1.25" end="1.5">你</span><span begin="2" end="3">好</span>'+
  '<span ttm:role="x-translation">hello</span><span ttm:role="x-bg"><span>啊</span></span></p></tt>';
assert.equal(convert(xml),'[00:01.250]<00:01.250>你<00:01.500><00:02.000>好<00:03.000>\n[00:04.000]再见');
assert.equal(convert('invalid'),'');
let reads=0;
globalThis.fetch=async url=>{
  if (url.endsWith('index.jsonl')) {
    reads++;
    return new Response(['a','b'].map(c=>JSON.stringify({metadata:[['musicName',['天上','Sky']],['artists',['歌手']]],
      rawLyricFile:'1700000000000-123-'+c.repeat(8)+'.ttml'})).join('\n'));
  }
  assert.ok(url.endsWith('/1700000000000-123-bbbbbbbb.ttml'));
  return new Response(xml);
};
const origin='https://sing.clement.sg';
const res=await worker.fetch(new Request('https://worker.invalid/amll?title=sky&title=天上',{headers:{Origin:origin}}),{APP_ORIGIN:origin});
assert.equal(res.status,200);
const rows=await res.json();
assert.equal(rows.length,1);
assert.equal(rows[0].id,'a1700000000000bbbbbbbb');
assert.equal((await getAml(rows[0].id)).syncedLyrics,convert(xml));
assert.deepEqual(await lookupAml(['天']),[]);
assert.equal(reads,1);
console.log('AMLL metadata, revisions, captions and word timing passed');
