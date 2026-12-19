const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const noop=()=>{},element=()=>({addEventListener:noop,querySelectorAll:()=>[]});
const ctx=vm.createContext({console:{log:noop},addEventListener:noop,location:{origin:'https://sing.clement.sg',pathname:'/'},innerWidth:390,document:{querySelector:element,querySelectorAll:()=>[],addEventListener:noop},URL,URLSearchParams,DOMException,AbortController,setTimeout,clearTimeout});
ctx.window=ctx;
for(const f of ['t2s','s2t','catalog','pop','vi'])vm.runInContext(fs.readFileSync('vendor/'+f+'.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
 'aiVariants=aiInitials=async()=>[]; searchSuggestions=async()=>"";artistCredit=async()=>null;jsonp=async()=>null;boundedApple=async()=>window.meta;window.find=findByMeta;window.lang=detectLang;window.check=checkScript;window.record=recordFromTrack;window.pid=providerId;}',ctx);
const lr={id:21544259,trackName:'不让我的眼泪陪我过夜',artistName:'孙楠&GAI',duration:263,albumName:'中国梦之声·我们的歌第二季 第3期',plainLyrics:'晚风吹来\n我在等待'};
const other={...lr,id:2,artistName:'齐秦',duration:271,syncedLyrics:'[00:01.00]晚风吹来\n[00:15.00]我在等待'};
let rows=[other,lr],calls=[],kg=[];
ctx.fetch=async url=>{
  const path=new URL(url).pathname;
  calls.push(path);
  return Response.json(path==='/kugou'?kg:path.endsWith('lrclib')||path.endsWith('/api/search')?rows:[]);
};
(async()=>{
  ctx.meta={duration:263,album:'我们的歌第二季 第3期',uniqueCut:true};
  const duet=()=>ctx.find(lr.trackName+' (Live)','Sun Nan & GAI');
  let list=await duet();
  assert.equal(list[0]?.id,lr.id);assert.equal(list.sure,true);assert(!calls.includes('/kugou'));
  ctx.meta.duration=300;assert(!(await duet()).sure);
  ctx.meta.duration=263;ctx.meta.album='我们的歌第二季 第4期';assert(!(await duet()).sure);
  ctx.meta=null;rows=[other];assert(!(await duet()).sure);
  rows=[lr];calls=[];assert((await ctx.find(lr.trackName,lr.artistName)).sure);assert(!calls.includes('/kugou'));
  rows=[];calls=[];kg=[{...other,id:'k12345',trackName:'她来听我的演唱会',artistName:'希林娜依高',duration:285.779,sourceUrl:'https://www.kugou.com/'}];
  const live=()=>ctx.find('她来听我的演唱会 (Live)','Curley G');
  ctx.meta={duration:285.749,uniqueCut:true};
  list=await live();assert.equal(list.sure,true);assert.equal(ctx.pid(ctx.record(list[0])),'k12345');
  assert.equal(calls.at(-1),'/kugou');
  ctx.meta=null;assert(!(await live()).sure);
  ctx.meta={duration:275,uniqueCut:true};assert(!(await live()).sure);
  for(let i=0;i<1000;i++){
    const make=(text,id)=>({id,artistName:'歌手'+i,trackName:'同名'+i,plainLyrics:text});
    const a=make('風が吹いている\n夜が明ける',1),b=make('窗外的風不停地吹\n繁星落在海面',2);
    for(const pair of [[a,b],[b,a]]){
      pair.sure=true;
      assert.equal(ctx.check(pair,a.trackName,a.artistName).sure,false);
    }
  }
  assert.equal(ctx.lang('风吹过海面・月光下・走过街道・听见歌声'),'zh');
  assert.equal(ctx.lang('明日も会いたい'),'ja');
  console.log('Live episodes, duet credits, fallback priority and 2,000 conflicting language orders passed');
})();
