// Offline checks for the optional Shortcut link, artist order and reading cues.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const noop=()=>{},ctx={console,location:{origin:'',pathname:''},innerWidth:390,URL,URLSearchParams,
  document:{querySelector:()=>({addEventListener:noop}),querySelectorAll:()=>[],addEventListener:noop},addEventListener:noop};
const storage=new Map();ctx.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};ctx.window=ctx;
for(const f of ['t2s','vi','pop','ko-artists'])vm.runInNewContext(fs.readFileSync('vendor/'+f+'.js','utf8'),ctx);
vm.runInNewContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
  'jsonp=(...args)=>window.lookup(...args);window.expose={sameSong,orderMatches,shortcutDuration,detectLang,toWords,popResults,popTerms};}',ctx);
const {shortcutDuration,detectLang,toWords,popResults,popTerms}=ctx.expose;
const vi='Em đi cùng anh. Trời xanh như mơ.';
assert.equal(detectLang(vi),'vi');
assert.equal(detectLang(vi.normalize('NFD')),'vi');
assert.equal(detectLang('No rain, no sunshine'),'other');
assert.equal(toWords(vi,null,'vi')[1].p,'dee');
assert.equal(toWords('cùng',[[1,2],[2,3],[3,4],[4,5]],'vi')[0].tm.join(','),'1,5');
for(const [title,artist,native] of [['LILAC','IU','라일락'],['Summer Moon','Novel Ensemble 37','여름달']]){
 const row={trackName:title+' ('+native+')',artistName:artist,syncedLyrics:'[00:01]가나다',duration:214};
 const clip={...row, duration:3};
 for(const query of [title+' '+artist,artist+' '+title,native+' '+artist]){
   const q=query.toLowerCase();
   const results=popResults(q,[clip,{...row,artistName:'Other'},row]);
   assert.equal(results[0],row);
   assert.equal(popResults(q,[{...row,artistName:'Other'}]),undefined);
 }
}
(async()=>{
 let calls=0;
 ctx.lookup=async url=>{calls++;assert.equal(url,'https://itunes.apple.com/lookup?country=sg&id=1614975392');
 return {results:[{kind:'song',trackId:1614975392,trackName:'莫问归期',artistName:'蒋雪儿Snow.J',trackTimeMillis:219429}]}};
 const url='https://music.apple.com/sg/album/example/1614975378?i=1614975392';
 const lookup=(url,a='蒋雪儿Snow.J')=>shortcutDuration(url,'莫问归期',a);
 assert.equal(await lookup(url.split('?')[0]),undefined);
 assert.equal(await lookup('https://example.org/sg/song/title/1614975392'),undefined);
 assert.equal(calls,0);
 assert.equal(await lookup(url),219.429);
 assert.equal(await lookup(url,'Unknown'),undefined);
 assert.equal(await lookup('https://music.apple.com/sg/song/title/1614975392'),219.429);
 assert.equal(await lookup('1614975392'),219.429);
 assert.equal(calls,1);
 console.log('Shortcut track verification, bilingual K-pop and Vietnamese cues passed');
})().catch(e=>{console.error(e);process.exitCode=1});

const {sameSong,orderMatches}=ctx.expose;
for(const [title,credit] of [['小幸運','電影《我的少女時代》主題曲'],['夜空','電視劇《新的故事》片尾曲']]){
 const input=title+' ('+credit+')';
 const row={trackName:title+' - '+credit,artistName:'Example',duration:265,syncedLyrics:'[00:01]你好'};
 assert.equal(orderMatches([row],input,['Example']).sure,true);
 assert.equal(orderMatches([row],input,['Other']).sure,false);
 assert.equal(orderMatches([row],input+' (Live)',['Example']).sure,false);
 assert.equal(sameSong(row,input.replace('《','「').replace('》','」')),true);
 assert.equal(sameSong(row,input.replace(/《.*》/,'《其他》')),false);
 assert.equal(sameSong(row,input.replace(/主題曲|片尾曲/,'插曲')),false);
}
