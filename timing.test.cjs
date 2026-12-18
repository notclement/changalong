// Run with node timing.test.cjs. No network or real-time waits required.
const vm=require('node:vm'), fs=require('node:fs'), assert=require('node:assert/strict');
const noop=()=>{}, nodes={}, saved=new Map();
const element=id=>nodes[id]??={setAttribute:noop,children:[],addEventListener:noop,
  classList:{add:noop,remove:noop,toggle:noop},querySelectorAll:()=>[]};
let ms=0;
const ctx=vm.createContext({console:{log:noop},innerWidth:390,location:{origin:'',pathname:''},
  performance:{now:()=>ms},requestAnimationFrame:noop,addEventListener:noop,
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener:noop},
  localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
ctx.window=ctx;
for(const f of ['pinyin-pro','t2s','s2t']) vm.runInContext(fs.readFileSync('vendor/'+f+'.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
  'renderStage=applyPrefs=show=renderLists=setLine=showSingerZh=toast=()=>{};'+
  'window.apiTest={openRecord,tick,syncToLine,recordFromTrack,manualChoices,'+
  'setJsonp:f=>jsonp=f,setApple:f=>itunesFind=f,state:()=>({song,cur,mode,paused})};}',ctx);
const {openRecord,tick,syncToLine,state,setApple,manualChoices}=ctx.apiTest;
const choose=v=>nodes['#segAuto'].onclick({target:{closest:()=>({dataset:{v}})}});
const fixture={key:'p1',title:'星',artist:'月亮',sourceUrl:'https://www.lyricpinyin.com/test',
  lrc:Array.from({length:40},(_,i)=>'星'.repeat(2+i%10)).join('\n'),dur:220};
function verify(song) {
  assert(song.estimated && song.timed);
  song.lines.forEach((l,i)=>assert(l.t>0 && l.t<l.end && l.end<(song.lines[i+1]?.t??song.dur)));
}
async function test(){
  openRecord(fixture);
  const s=state().song;
  verify(s);
  assert.equal(s.tags[1],'LyricPinyin');
  assert.equal(s.dur,220);
  assert.equal(state().mode,'wait');
  nodes['#bTap'].onclick();
  ms+=1000*(s.lines[4].t-s.lines[0].t)+5;
  tick();
  assert.equal(state().cur,4);
  nodes['#bPause'].onclick();
  ms+=20000; tick();
  assert.equal(state().cur,4);
  nodes['#bPause'].onclick();
  syncToLine(5);
  assert(s.speed>1 && s.speed<1.38);
  choose('manual');
  ms+=100000; tick();
  assert.equal(state().cur,5);
  nodes['#bTap'].onclick();
  assert.equal(state().cur,6);
  manualChoices.clear();
  openRecord(fixture);
  assert.equal(state().mode,'tap');
  nodes['#bTap'].onclick();
  choose('auto');
  assert.equal(state().cur,1);
  assert.equal(state().mode,'run');
  let resolve;
  setApple(()=>new Promise(r=>resolve=r));
  openRecord({...fixture,key:'p2',dur:0});
  verify(state().song);
  syncToLine(7);
  resolve({duration:260});
  await new Promise(setImmediate); tick();
  assert.equal(state().cur,7);
  assert.equal(state().song.dur,260);
  openRecord({...fixture,key:'p3',dur:0});
  openRecord({...fixture,key:'l4',lrc:'[00:01]星\n[00:08]月'});
  resolve({duration:300});
  await new Promise(setImmediate);
  assert.equal(state().song.dur,220);
  assert.equal(state().song.lines[1].t,8);
  assert(!state().song.canEstimate);
  assert.equal(state().song.tags[1],'LRCLIB');
  openRecord({...fixture,key:'a1700000000000abcdef12',lrc:'[00:01]星\n[00:08]月'});
  assert.equal(state().song.tags[1],'AMLL');
  console.log('Timing, pause, corrections, manual mode, late responses and synced tracks passed');
}
if(require.main===module) test().catch(e=>{console.error(e);process.exitCode=1});
module.exports={...ctx.apiTest,verify};
