// Offline regression checks for Shortcut and manual recovery. No external calls.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const noop=()=>{}, nodes={};
const ctx=vm.createContext({console:{log:noop},innerWidth:390,location:{origin:'',pathname:''},
  URLSearchParams,DOMException,AbortController,addEventListener:noop,setTimeout,clearTimeout,
  document:{querySelector:id=>nodes[id]??={addEventListener:noop,querySelectorAll:()=>[]},querySelectorAll:()=>[],addEventListener:noop}});
ctx.window=ctx;
let calls=[], rows=[];
ctx.lookup=path=>{
  calls.push(path);
  const params=new URL(path,'https://lrclib.net').searchParams;
  return rows.filter(r=>params.get('track_name')===r.trackName &&
    (!params.has('artist_name')||params.get('artist_name')===r.artistName));
};
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
  'api=window.lookup;aiVariants=async()=>[];singerZh=async()=>null;localTitle=itunesFind=async()=>null;amllLyrics=async()=>[];searchSuggestions=async()=>"";'+
  'window.search={orderMatches,findByMeta,doSearch,results:()=>lastResults,regionalRetry};}',ctx);
const {findByMeta,doSearch,results,regionalRetry}=ctx.search;
const th={id:1,trackName:'คิดถึง',artistName:'ดาว',syncedLyrics:'[00:01]คิดถึงเธอมาก'};
const ko={id:2,trackName:'Star',artistName:'Band',syncedLyrics:'[00:01]사랑해요'};
(async()=>{
  for (const [title,r] of [['คิดถึง (Missing You)',th],['Star (feat. Guest)',ko],
    ['하늘 빛',{...ko,trackName:'하늘빛'}],['เเสง (Light)',{...th,trackName:'แสง'}]]) {
    calls=[];
    rows=[{...r,id:90,artistName:'Wrong'},{...r,id:91,albumName:'Live Concert'},
      {...r,id:92,syncedLyrics:'[00:01]Only English'},r];
    const list=await findByMeta(title,r.artistName);
    assert.deepEqual(Array.from(list,x=>x.id),[r.id],title);
    assert.equal(list.sure,false);
    assert.equal(calls.filter(x=>x.includes('track_name=')).length,2);
  }
  const compact=new Map();
  await regionalRetry(compact,'우리가꿈꾸는밤','Band',{failed:()=>false,check:noop,raw:async path=>{
    assert.equal(path,'/search?q=Band');
    return [{...ko,trackName:'우리가 꿈꾸는 밤'},{...ko,id:80,trackName:'꿈꾸는 밤'}];
  }});
  assert.deepEqual([...compact.keys()],[ko.id]);
  rows=[th];await doSearch('คิดถึง (Missing You)');
  assert.equal(results()[0].id,th.id);
  rows=[ko];const exact=await findByMeta('Star','Band');
  assert.equal(exact.sure,true);
  rows=[ko,{...ko,id:6},{...ko,id:7,duration:225}];
  rows=rows.map(r=>({duration:200,albumName:'조회수 100',...r}));
  assert(!(await findByMeta('Star','Band')).sure);
  const ranked=ctx.search.orderMatches;
  const native={...ko,duration:245};
  const latin={...native,id:100,syncedLyrics:'[00:00]saranghaeyo'};
  const versions=[latin,native,{...native,id:101}];
  assert.equal(ranked(versions,'Star',['Band'])[0].id,ko.id);
  assert.equal(ranked(versions.slice(0,2),'Star',['Band'])[0].id,100);
  const ost={...native,id:55,duration:185,albumName:'Drama OST',syncedLyrics:null,plainLyrics:'사랑해요'};
  assert(!ranked([native,ost],'Star',['Band']).sure);
  assert(ranked([native,ost],'Star',['Band'],245).sure);
  for(const t of ['Star (World Tour 2024)','Star (Japanese Ver.)','晴天 (Song)']){
    await regionalRetry(new Map(),t,'Band',{failed:()=>false,raw:()=>assert.fail(t)});
  }
  for (const t of ['Star (Live)','เพลง (แสดงสด)','하늘 (라이브)']) {
    const pool=new Map();
    const trackName=t.split(' ')[0];
    const studio={...ko,trackName};
    const live={...studio,id:3,albumName:'Live in Seoul 2025',syncedLyrics:t.startsWith('เพลง')?th.syncedLyrics:ko.syncedLyrics};
    await regionalRetry(pool,t,'Band',{failed:()=>false,raw:async()=>[studio,live],check:noop});
    assert.deepEqual([...pool.keys()],[3]);
    assert(pool.get(3).regionalHint);
  }
  rows=[{...ko,trackName:'Star (Live in Seoul 2023)'}];
  assert(!ctx.search.orderMatches(rows,'Star (Live in Tokyo 2025)',['Band']).sure);
  const pool=new Map();
  await assert.rejects(regionalRetry(pool,'Star (feat. Guest)','Band',{
    failed:()=>false,raw:async()=>[ko],check(){throw new DOMException('Superseded','AbortError')}
  }),{name:'AbortError'});
  assert.equal(pool.size,0);
  console.log('Thai and Korean lookup, manual choices, versions and cancellation passed');
})().catch(e=>{console.error(e);process.exitCode=1});
