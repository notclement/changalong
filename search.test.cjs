// Offline fixtures. Run with node search.test.cjs [git-revision].
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = process.argv[2] ? require('node:child_process').execFileSync('git', ['show', process.argv[2]+':app.js'], {encoding:'utf8'}) : fs.readFileSync('app.js','utf8');
const noop = () => {}, nodes = {};
const element = id => nodes[id] ||= {addEventListener(event,fn){this[event]=fn},focus:noop,querySelectorAll:()=>[],insertAdjacentHTML(pos,html){if(pos==='afterbegin') this.innerHTML=html+this.innerHTML}};
const ctx = vm.createContext({console:{log:noop},addEventListener:noop,location:{origin:"https://sing.clement.sg",pathname:"/"},innerWidth:390,
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener:noop}, URLSearchParams,DOMException,AbortController,setTimeout,clearTimeout});
ctx.window = ctx;
for (const f of ['pinyin-pro','t2s','s2t','catalog']) vm.runInContext(fs.readFileSync('vendor/'+f+'.js','utf8'),ctx);
let rows = [], requests = [], opened;
ctx.reply = path => { requests.push(path); return rows };
ctx.capture = r => opened=r;
vm.runInContext(source.split('/* ---------- boot')[0]+
  'if(typeof recoverTitle==="function")window.recover={recoverTitle,aiInitials,searchTerms}; api=window.reply; aiInitials=async()=>[]; window.realFind=itunesFind; itunesFind=async()=>null; singerZh=async()=>""; toast=()=>{}; openRecord=window.capture;'+
  'window.test={useApple:f=>{jsonp=f;itunesFind=window.realFind},lyricLang:typeof lyricLang==="function"?lyricLang:null,alternateLanguage:typeof alternateLanguage==="function"?alternateLanguage:null,sharedMeaning:typeof sharedMeaning==="function"?sharedMeaning:null,fromShortcut,matchLocal,findByMeta,prefs,doSearch,openFromMeta,results:()=>lastResults};}',ctx);
const {matchLocal,findByMeta,prefs,doSearch,openFromMeta,results} = ctx.test;
const catalog=ctx.KTV_CATALOG, tally={};
function check(group,ok,label) {
  const g=tally[group] ||= {pass:0,total:0};
  g.total++; if(ok) g.pass++; else if(process.env.DEBUG) console.log('Miss',group,label);
}
const row=(trackName,artistName,id=1)=>({id,trackName,artistName,syncedLyrics:'[00:01]test',duration:200});
async function match(group,t,a,expected,wrong) {
  rows=[wrong,expected]; const list=await findByMeta(t,a);
  check(group,list.sure && list[0].id===1,t);
}
async function main(){
  for(const [group,items] of [['Mandarin',catalog.slice(0,20)],['Cantonese',catalog.filter(x=>x[2]).slice(0,15)]])
    for(const [t,a] of items) check(group,matchLocal(t).some(e=>e.title===t&&e.artist===a),t);
  prefs.script='orig';
  for(const [t,a] of catalog.filter(([t])=>ctx.toTraditional(t)!==t).slice(0,15))
    check('Traditional',matchLocal(ctx.toTraditional(t)).some(e=>e.title===t),t);
  prefs.script='simp';
  for(const [alias,a] of Object.entries({'Jay Chou':'周杰伦','JJ Lin':'林俊杰','Eason Chan':'陈奕迅','Jacky Cheung':'张学友','G.E.M.':'邓紫棋','Mayday':'五月天','A-Lin':'黄丽玲','Faye Wong':'王菲','Andy Lau':'刘德华','Jolin Tsai':'蔡依林'}))
    await match('Aliases','歌曲',alias,row('歌曲',a),row('歌曲','其他',2));
  for(const [q,t] of Object.entries({'qing tian':'晴天',qingtian:'晴天',qilixiang:'七里香',daoxiang:'稻香',gaobaiqiqiu:'告白气球',yequ:'夜曲',qinghuaci:'青花瓷',anjing:'安静',jiangnan:'江南',shinian:'十年',nnmat:'你那么爱她',qt:'晴天',qlx:'七里香',gbqq:'告白气球',qhc:'青花瓷'}))
    check('Pinyin',matchLocal(q).some(e=>e.title===t),q);
  for(const [t,a] of catalog.filter(x=>x[1].includes(' ')).slice(0,10))
    await match('Duets',t,a.replace(' ',' & '),row(t,a),row(t,a.split(' ')[0],2));
  for(const [t,a] of catalog.slice(0,10))
    await match('Versions',t+' (Live)',a,row(t+' (Live)',a),row(t,a,2));
  for(const [t,a,b,c] of [['爱','莫文蔚','他不爱我','莫文蔚'],['红','张国荣','红颜白发','张国荣'],['晴天','周杰伦','晴天','其他'],['晴天','周杰伦','晴天 (Live)','周杰伦'],['晴天','周杰伦','晴天','周杰伦 & 其他']]){
    rows=[row(b,c)];check('No false open',!(await findByMeta(t,a)).sure,t);
  }
  console.table(tally);
  const total=Object.values(tally).reduce((n,g)=>n+g.pass,0);
  console.log(total+'/100 offline checks');
  if(process.argv[2]) return;
  assert.equal(total,100);
  await interactions();
}
main().catch(e=>{console.error(e);process.exitCode=1});

async function interactions(){
  const mix='River (North Remix)';
  const plain={...row(mix,'Sky',401),syncedLyrics:null,plainLyrics:'River'};
  const synced=row(mix,'sky; North',402);
  rows=[plain,synced];
  const chosen=await findByMeta(mix,'Sky');
  assert.ok(chosen.sure);
  assert.equal(chosen[0].id,402);
  rows=[{...synced,trackName:'River - North Remix',artistName:'North, Sky'}];
  assert.ok((await findByMeta(mix,'Sky')).sure);
  for(const other of [
    {...synced,artistName:'Other; North'}, {...synced,artistName:'Sky; Guest'},
    {...synced,artistName:'Sky; North; Guest'}, {...synced,artistName:'Sky',trackName:'River (South Remix)'},
    {...synced,artistName:'Sky',trackName:'River (Remix)'}, {...synced,duration:223},
    {...synced,trackName:'River',albumName:'River (South Remix)'}
  ]){
    rows=[other,plain];
    assert.equal((await findByMeta(mix,'Sky'))[0].id,401);
  }
  rows=[synced];
  assert.ok(!(await findByMeta('River','Sky')).sure);

  rows = [row('Hello','Adele'),row('Hello Again','Other',2),row('Hello','Adele',3)];
  requests = [];
  await doSearch('Hello');
  assert.equal(results()[0].artistName,'Adele');
  assert.equal(requests.length,1);
  assert.equal(results().length,3);
  assert.equal(nodes['#results'].innerHTML.match(/data-id=/g).length,2);
  for(const q of ['晴天 Jay Chou','Jay Chou 晴天','周杰倫 晴天','晴天 周杰伦','qing tian']){
    rows = [row('晴天','周杰伦'),row('晴天','Other',2)];
    await doSearch(q);
    assert.equal(results()[0]?.artistName,'周杰伦',q);
  }
  rows=[row('晴天','Other')];
  await openFromMeta({title:'晴天',artist:'周杰伦'});
  assert.equal(opened,undefined);
  rows=[row('晴天','周杰伦')];
  await openFromMeta({title:'晴天',artist:'Jay Chou'});
  assert.equal(opened.artist,'周杰伦');
  rows=[row('晴天','周杰伦'),{...row('晴天','周杰伦',2),duration:240}];
  assert.equal((await findByMeta('晴天','周杰伦')).sure,false);
  {
    const saved=rows;
    const other=row('如常','草東沒有派對',20);
    rows=[other,{...row('如常','房东的猫',21),duration:349.8},{...row('如常','房東的貓',22),duration:350}];
    for (const artist of ["The Landlord's Cats",'The Landlord’s Cats','房東的貓']) {
      const picks=await findByMeta('如常',artist);
      assert(picks.sure && [21,22].includes(picks[0].id));
    }
    rows=[other];
    assert(!(await findByMeta('如常',"The Landlord's Cats")).sure);
    rows=[row('云烟成雨','房东的猫')];
    assert((await findByMeta('云烟成雨',"The Landlord's Cats")).sure);
    rows=saved;
  }
  assert.equal((await findByMeta('晴天','周杰伦',null,240))[0].id,2);
  rows.push(row('晴天','周杰伦',3));
  assert.equal((await findByMeta('晴天','周杰伦')).sure,true);
  let resolve, reject;
  const delayed=()=>{rows=new Promise((res,rej)=>{resolve=res;reject=rej});return doSearch('旧歌')};
  const old=delayed();
  rows=[row('新歌','歌手')];
  await doSearch('新歌');
  resolve([row('旧歌','歌手')]); await old;
  assert.equal(results()[0].trackName,'新歌');
  const late=delayed();
  nodes['#bClear'].onclick(); reject(Error('offline')); await late;
  assert.equal(nodes['#results'].innerHTML,'');
  requests=[]; rows=[];
  await doSearch('找不到的歌曲');
  assert.match(nodes['#results'].innerHTML,/No lyrics/);
  assert.equal(new Set(requests).size,requests.length);
  ctx.history = {replaceState:noop};
  ctx.location.search = '?title=%E6%99%B4%E5%A4%A9&artist=Jay%20Chou';
  rows = [row('晴天','周杰伦',7920568)];
  opened = undefined;
  requests = [];
  await ctx.test.fromShortcut();
  assert.equal(opened?.title,'晴天');
  assert.equal(opened?.artist,'周杰伦');
  assert.equal(requests.length,1);
  assert.equal(new URLSearchParams(requests[0].split('?')[1]).get('artist_name'),'周杰伦');
  console.log('Shazam Shortcut title and artist passed');
  const meaning = 'The narrator remembers childhood and longs to see a lost love again.';
  ctx.fetch = async (url,options) => {
    assert.equal(url,'https://changalong-meanings.clement-392.workers.dev/meaning-v3/7920568');
    assert.equal(options.credentials,'omit');
    return Response.json({meaning});
  };
  assert.equal(await ctx.test.sharedMeaning(opened),meaning);
  ctx.fetch = async () => new Response(null,{status:429});
  assert.equal(await ctx.test.sharedMeaning(opened),null);
  console.log('Shared meaning and quota fallback passed');
  const title='我的世界可以没有你', artist='徐剑秋';
  const backup={id:'p957539441938323334',trackName:title,artistName:artist,plainLyrics:'第一行\n第二行',
    sourceUrl:'https://www.lyricpinyin.com/2025/09/test.html'};
  let fallback=0, amllCalls=0;
  ctx.fetch=async url=>{
    if(url.includes('/amll?')){amllCalls++;return Response.json([])}
    if(url.includes('/streetvoice?')||url.includes('/kugou?'))return Response.json([]);
    fallback++;return Response.json([backup])
  };
  rows=[];
  await doSearch(title);
  assert.equal(results()[0]?.id,backup.id);
  ctx.location.search='?'+new URLSearchParams({title,artist:'Jianqiu Xu'});
  opened=undefined;
  await ctx.test.fromShortcut();
  assert.equal(opened?.key,backup.id);
  assert.equal(opened?.lrc,backup.plainLyrics);
  assert.equal(opened?.sourceUrl,backup.sourceUrl);
  await openFromMeta({title,artist:'其他歌手'});
  assert.match(nodes['#results'].innerHTML,/LyricPinyin/);
  assert.equal(fallback,3);
  const duet=row('飛蛾與蝴蝶 - Netflix影集《如果我不曾見過太陽》片尾曲_晝夜版','C.Y 蔡承祐, ZORN',36462298);
  rows=[duet];
  await doSearch('C.Y 蔡承祐 X Zorn【飛蛾與蝴蝶 Chasing the Light');
  assert.equal(results()[0]?.id,duet.id);
  ctx.location.search='?'+new URLSearchParams({title:'Chasing the Light',artist:'C.Y & ZORN'});
  await ctx.test.fromShortcut();
  assert.equal(opened?.key,'l36462298');
  assert.equal(fallback,3);
  console.log('LyricPinyin and synced duet checks passed');
  assert.equal(amllCalls,3);
  // Synthetic songs keep version matching independent of any artist catalogue.
  const eng={id:101,artistName:'Guest',trackName:'Cloud (English Vers.)',duration:202,
    plainLyrics:'中文中文中文中文中文\n'+'An English line with some Chinese credits. '.repeat(8)};
  const cn={...row('Cloud (云朵)','Original',102),duration:202,syncedLyrics:'[00:02]白云\n[00:06]蓝天'};
  const findCloud=()=>findByMeta(eng.trackName,eng.artistName);
  rows=[eng,cn];
  let list=await findCloud();
  assert.equal(list[0].id,102);
  assert(list.sure);
  assert.equal(ctx.test.alternateLanguage({title:cn.trackName,artist:cn.artistName,dur:cn.duration,lang:'zh',key:'l102',alts:list}),null);
  assert.equal(ctx.test.lyricLang(eng),'other');
  assert.equal((await findByMeta('Cloud','Guest'))[0].id,102);
  assert.equal(ctx.test.alternateLanguage({title:eng.trackName,artist:eng.artistName,dur:202,lang:'other',key:'l101',alts:list}),null); // Different artist and no matching timestamps.
  for(const other of [{...cn,duration:240},{...cn,trackName:'Cloud'},{...cn,albumName:'Live'}]){
    rows=[eng,other];
    assert.equal((await findCloud())[0].id,101);
  }
  rows=[eng,cn,{...cn,id:103,artistName:'Another'}];
  assert.equal((await findCloud())[0].id,101);
  rows=[{...eng,trackName:'Cloud'}, {...cn,trackName:'Cloud',artistName:'Guest'}];
  assert.equal((await findByMeta('Cloud','Guest'))[0].id,102);
  rows=[{...eng,trackName:'Cloud'},cn];
  assert.equal((await findByMeta('Cloud','Guest'))[0].id,101);
  const amll={...cn,id:'a1745497818341b3a0c7ee',trackName:title,artistName:artist,
    sourceUrl:'https://github.com/amll-dev/amll-ttml-db/blob/main/raw-lyrics/example.ttml'};
  const providers=[];
  ctx.fetch=async url=>{providers.push(url.split('?')[0].split('/').pop());return Response.json([amll])};
  rows=[{id:104,trackName:title,artistName:artist,plainLyrics:'第一行\n第二行'}];
  assert.equal((await findByMeta(title,artist))[0].id,amll.id);
  await doSearch(title);
  assert.equal(results()[0].id,amll.id);
  rows=Promise.reject(Error('outage'));
  assert.equal((await findByMeta(title,artist))[0].id,amll.id);
  assert.deepEqual(providers,['amll','amll','amll']);
  ctx.fetch=async url=>url.includes('/amll?') ? new Response(null,{status:502}) : Response.json([backup]);
  rows=[];
  assert.equal((await findByMeta(title,artist))[0].id,backup.id);
  console.log('Language preference, version safeguards and AMLL failover passed');
  const localRow={...row('海闊天空','Beyond',772),duration:326,syncedLyrics:'[00:01]天空\n[00:02]海洋'};
  rows=[{...localRow,id:771,duration:240},localRow];
  const original={artistName:'Beyond',trackName:'Hold On To My Dream',trackTimeMillis:326000,trackId:17};
  ctx.test.useApple(async url=>({results:[url.includes('lookup?') ? {...original,trackName:'海闊天空'} : original]}));
  ctx.location.search='?'+new URLSearchParams({title:original.trackName,artist:'Beyond'});
  opened=null;
  await ctx.test.fromShortcut();
  assert.equal(opened?.key,'l772');
  assert.equal(opened?.title,'海闊天空');
  assert.equal(opened?.englishTitle,original.trackName);
  await doSearch('Hold On To My Dream Beyond');
  assert.equal(results()[0].id,772);
  ctx.test.useApple(async url=>({results:[url.includes('lookup?') ? {...original,trackName:'海闊天空',trackId:99} : original]}));
  assert.equal((await findByMeta(original.trackName,'Beyond')).sure,false);
  rows=[{...localRow,trackName:'夏至未至',artistName:'胡夏'}];
  opened=null;
  ctx.location.search='?'+new URLSearchParams({title:'夏至未至 (Live)',artist:'希林娜依·高'});
  await ctx.test.fromShortcut();
  assert.equal(opened,null);
  assert.match(nodes['#results'].innerHTML,/No matching live recording/);
  console.log('Verified titles, mismatched Apple IDs and live recording guards passed');
  if (!ctx.recover) return;
  const {recoverTitle,aiInitials,searchTerms}=ctx.recover;
   let count=0, suggestion='晴天|晴天|周杰伦';
   ctx.fetch=async url=>{
     if (!url.includes('/search?')) return Response.json([]);
     count++;
     return suggestion===null ? new Response(null,{status:429}) : Response.json({suggestions:suggestion});
   };
   const candidates=Object.assign(async title=>[row(title,'周杰伦')],{check:noop,failed:()=>false});
   const recovered=await recoverTitle('Qing Tian','Jay Chou',[],candidates);
   assert.equal(recovered[0].trackName,'晴天');
   assert.equal(recovered.sure,false);
   await recoverTitle('Qing Tian','Jay Chou',Object.assign([],{sure:true}),candidates);
   await recoverTitle('Qing Tian (Live)','Jay Chou',[],candidates);
   assert.equal(count,1);
   assert.equal((await recoverTitle('Different Title','Jay Chou',[],candidates)).length,0);
   assert.equal((await recoverTitle('Qing Tian','JJ Lin',[],candidates)).length,0);
   suggestion='晴天|周杰伦|Mandarin';
   assert.equal((await aiInitials('qt')).length,1);
   assert.equal((await aiInitials('other')).length,0);
   suggestion=null;
   assert.equal((await recoverTitle('Qing Tian','Jay Chou',[],candidates)).length,0);
   const tagged='难解 (没赶上今生 我就等轮回)';
   assert.equal(searchTerms(tagged+' 陆承宇',[]).title,tagged);
   const prior=count;
   const chorus=await recoverTitle(tagged,'陆承宇',[],candidates);
   assert.equal(chorus.hint,'难解');
   assert.equal(chorus.length,0);
   assert.equal(count,prior);
   assert.equal((await recoverTitle(tagged,'周杰伦',[],candidates)).sure,false);
   console.log('DeepSeek fallback, manual selection, chorus and quota checks passed');
   const storage=new Map([['pk.zhname.Example Singer','"其他歌手"'],['pk.itname.Example Singer','"其他歌手"']]);
   ctx.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
   const sample=(t,a,id,duration)=>({...row(t,a,id),duration,syncedLyrics:'[00:01]一个人的星空\\n[00:02]漫长的旅程'});
   let credits=0;
   ctx.fetch=async url=>{
     if(url.includes('/artist?')){
       credits++;
       return Response.json(new URL(url).searchParams.get('title')==='未来' ?
         {zh:'測試歌手',artistId:777,trackId:111,duration:212}:null);
     }
     if(url.includes('/search?'))return Response.json({suggestions:'星空|星空|测试歌手'});
     return Response.json([]);
   };
   ctx.test.useApple(async()=>({results:[]}));
   rows=[sample('未来','其他歌手',901,212),sample('未来','测试歌手',902,212)];
   const resolved=await findByMeta('未来','Example Singer');
   assert.equal(resolved.sure,true);
   assert.equal(resolved[0].id,902);
   rows=[sample('未来','测试歌手',903,235)];
   assert.equal((await findByMeta('未来','Example Singer')).sure,false);
   rows=[sample('未来','测试歌手',904,0)];
   assert.equal((await findByMeta('未来','Example Singer')).sure,false);
   assert.equal(credits,1);
   rows=[sample('星空','其他歌手',905,212),sample('星空','测试歌手',906,212)];
   const hint=await findByMeta('星空','Example Singer');
   assert.equal(credits,2);
   assert.equal(hint.sure,false);
   assert.equal(hint[0].id,906);
   rows=[sample('星空','测试歌手',906,212)];
   assert.equal((await findByMeta('星空 (Live)','Example Singer')).sure,false);
   console.log('Per-recording credits, duration, legacy guesses, AI and live guards passed');
   rows=[sample('银河','星星樂隊 (Sky Stars)',907,212)];
   assert.equal((await findByMeta('银河','Sky Stars')).sure,true);
   assert.equal((await findByMeta('银河','Sky')).sure,false);
   rows=[sample('银河','星星樂隊 (Sky Stars) & 朋友',908,212)];
   assert.equal((await findByMeta('银河','Sky Stars')).sure,false);
   rows=[sample('银河','其他歌手 (JJ Lin)',909,212)];
   assert.equal((await findByMeta('银河','JJ Lin')).sure,false);
   rows=[sample('银河','阿杜',910,212)];
   assert.equal((await findByMeta('银河','Ado')).sure,false);
   assert.equal((await findByMeta('银河','A-Do')).sure,true);
   const localCredit={trackName:'山海',artistName:'星河乐队',trackId:444,artistId:73,trackTimeMillis:212000};
   ctx.fetch=async()=>new Response(null,{status:503});
   const catalog=(id)=>ctx.test.useApple(async url=>({results:[url.includes('country=US') ?
     {...localCredit,artistName:'Sky Song',artistId:id}:localCredit]}));
   rows=[sample('山海','星河乐队',920,212)];
   catalog(72);
   assert.equal((await findByMeta('山海','Sky Song')).sure,false);
   catalog(73);
   assert.equal((await findByMeta('山海','Sky Song')).sure,true);
   const soundtrack={...localCredit,trackName:'星河 (电影《日落》主题曲)',artworkUrl100:'https://is1.mzstatic.com/a/100x100bb.jpg'};
   ctx.test.useApple(async url=>{
     if(url.includes('/search?'))assert.equal(new URL(url).searchParams.get('term'),'星河 Sky Song');
     if(url.includes('country=US'))return {results:[]};
     return {results:[url.includes('/lookup?country=SG')?{...soundtrack,artistName:'Sky Song'}:soundtrack]};
   });
   assert.equal((await ctx.realFind('星河 - 电影《日落》主题曲','Sky Song')).art,soundtrack.artworkUrl100);
   assert.equal(await ctx.realFind('星河 - 电影《日出》主题曲','Sky Song'),null);
   catalog(73);
   // A previous release may still be open in the tab that ran Listen.
   ctx.history.length=1;
   ctx.close=()=>assert.fail('must keep the new callback open');
   ctx.location.search='?'+new URLSearchParams({title:'如常',artist:"The Landlord's Cats"});
   rows=[sample('如常','房东的猫',931,350)];
   for(const version of [null,'1.3.13']) {
     storage.set('pk.listenAt',JSON.stringify(version ? 0 : Date.now()));
     storage.set('pk.shortcutRequest',JSON.stringify(version && {id:'older',version,at:Date.now()}));
     opened=null;
     await ctx.test.fromShortcut();
     assert.equal(opened?.key,'l931');
     assert.equal(storage.has('pk.pending'),false);
   }
   console.log('Legacy and mismatched Shortcut tabs passed');
   rows=[];
   const sv={id:'s573777_fangdongdemao',artistName:'房东的猫',trackName:'蝴蝶之夏',
     sourceUrl:'https://streetvoice.com/fangdongdemao/songs/573777/',duration:230,plainLyrics:'甲乙\\n丙丁'};
   const seen=[];
   ctx.fetch=async url=>{
     seen.push(url);
     return Response.json(url.includes('/streetvoice?')?[sv]:[]);
   };
   const summer=await findByMeta(sv.trackName,"The Landlord's Cats");
   assert.equal(summer.sure,true);
   assert.equal(summer[0].id,sv.id);
   assert(seen.at(-1).includes('/streetvoice?'));
   assert.equal(new URL(seen.at(-1)).searchParams.get('artist'),'房东的猫');
   assert(!(await findByMeta(sv.trackName,'其他歌手')).sure);
   assert(!(await findByMeta(sv.trackName+' (Live)',sv.artistName)).sure);
   seen.length=0;
   rows=[sample(sv.trackName,sv.artistName,941,230)];
   assert.equal((await findByMeta(sv.trackName,sv.artistName))[0].id,941);
   assert(!seen.some(url=>url.includes('/streetvoice?')));
   console.log('StreetVoice fallback, version guards and provider priority passed');
   ctx.fetch=async()=>Response.json([]);
   const trio='Sky, Moon & Sun';
   async function partial(t, overrides={}, extra=[], other=[], credit=trio, unavailable=false){
     const track={trackName:t,artistName:credit,collectionName:t+' - Single',trackTimeMillis:200000,trackId:44};
     ctx.test.useApple(async()=>unavailable ? null : {results:[track,...extra.map(x=>({...track,...x}))]});
     rows=[{...row(t,'Sky',616),albumName:t,...overrides},...other.map(x=>({...row(t,'Sky',617),albumName:t,...x}))];
     return findByMeta(t,credit);
   }
   for(const t of ['별빛','แสงดาว','星の光','Ánh Sao','星光','Clear Skies']){
     const found=await partial(t);
     assert.ok(found.sure,t);
     assert.equal(found[0].artistName,trio);
     assert.equal(found[0].id,616);
   }
   const plainCut={duration:315,syncedLyrics:null,plainLyrics:'Rain'};
   const reissue={artistName:'Sky, Moon, Sun & Label',trackTimeMillis:315264};
   const rain='Rainfall';
   ctx.test.useApple(async()=>({results:[{artistName:trio,trackTimeMillis:321081},reissue]
     .map(x=>({...x,trackName:rain,collectionName:rain+' - Single',trackId:42}))}));
   rows=[{...row(rain,'Sky'),albumName:rain,...plainCut}];
   const words=await findByMeta(rain,trio);
   assert.ok(words.sure && !words[0].syncedLyrics);
   rows[0].syncedLyrics='[00:02]Rain';
   assert.ok(!(await findByMeta(rain,trio)).sure);
   for(const args of [
     ['Solo',{},[{artistName:'Sky',collectionName:'Another'}]],
     ['Night (MV)'],['Night (Live)'],['Night (Acoustic)'],['Night (Remix)'],
     ['Wrong lead',{artistName:'Cloud'}],['Guest only',{artistName:'Moon'}],
     ['Extra guest',{artistName:'Sky & Cloud'}],['Different duration',{duration:212}],
     ['Missing length',{duration:0}],['Missing album',{albumName:''}],
     ['Different album',{albumName:'Collection'}],['Different cut',{albumName:'Live'}],
     ['Other remix',{trackName:'Other remix (DJ Remix)'}],['Another language',{trackName:'Another language (English Version)'}],
     ['Competing cut',{},[{trackTimeMillis:220000}]],['Conflicting lyrics',{},[],[{syncedLyrics:'[00:10]different'}]],
     ['No catalogue',{},[],[],trio,true],['Other singer',{},[],[{artistName:'Sky & Rain'}]],
     ['Lead substring',{artistName:'Skylar'}],['One artist',{artistName:'Sky'},[],[],'Skylar']
   ])assert.ok(!(await partial(...args)).sure,args[0]);
   console.log('Partial credits, competing recordings and catalogue outage passed');
   console.log('Search interactions passed');
}
