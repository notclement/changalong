// Run with node thai.test.cjs. No network or paid calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const noop=()=>{},nodes={};
const element=id=>nodes[id]??={setAttribute:noop,children:[],addEventListener:noop,
  classList:{add:noop,remove:noop,toggle:noop},querySelectorAll:()=>[]};
async function test(){
  const reader=await import('./thai.js');
  for(const [text,reading] of [
    ['ฉันรักเธอ','chǎn rák thoe'],['ไม่เป็นไร','mâi pen rai'],['จบ','jòp'],
    ['คิดถึงมากๆ','khít thǔeng mâak mâak'],['รัก Baby','rák Baby'],['เเต่','tàe']
  ])assert.equal(reader.title(text),reading);
  for(const text of ['สวัสดีครับ','🎵 ฉันรักเธอ! Baby 123','ค่ำนี้', 'ๆ','ไทย ABC (ไทย) ฯ','คํา','รักนะ','ฉัน...รักเธอ']){
    assert.equal(reader.pieces(text).map(x=>x.h).join(''),text);
  }
  assert.equal(reader.compact('ด ว ง อ า ท ิ ต ย ์'),'ดวงอาทิตย์');
  assert.equal(reader.compact('นะ A B C D เธอ อยู่'),'นะ A B C D เธอ อยู่');
  const c=vm.createContext({console:{log:noop},innerWidth:390,location:{origin:'',pathname:''},
    performance,requestAnimationFrame:noop,addEventListener:noop,reader,
    document:{querySelector:element,querySelectorAll:()=>[],addEventListener:noop}});
  c.window=c;
  vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
    'renderStage=applyPrefs=show=renderLists=setLine=showSingerZh=toast=()=>{};'+
    'window.test={openRecord,detectLang,titleReading,tick,syncToLine,state:()=>({song,mode,cur}),loader:f=>{loadThai=f}};}',c);
  const {openRecord,detectLang,titleReading,syncToLine,state,loader}=c.test;
  for(const [text,lang] of [['รักเธอ Baby','th'],['你好','zh'],['한글','ko'],['こんにちは','ja'],['hello','other']]){
    assert.equal(detectLang(text),lang);
  }
  const rec={key:'l100',title:'ฉันรักเธอ',artist:'ดาว',dur:80,lrc:'[00:01]<00:01>ฉัน<00:02>รัก<00:03>เธอ<00:04> Baby<00:05>\n[00:06]คิดถึงมากๆ'};
  let done,calls=0;
  loader(()=>{calls++;return new Promise(resolve=>{done=resolve})});
  const race=openRecord(rec);
  openRecord({...rec,key:'l101',lrc:'[00:01]你好'});
  done(reader);await race;
  assert.equal(state().song.key,'l101');
  assert.equal(calls,1);
  loader(async()=>null);
  await openRecord(rec);
  assert(state().song.tags.includes('Thai'));
  assert.equal(state().song.lines[0].u[0].h,'ฉันรักเธอ');
  loader(async()=>reader);
  await openRecord(rec);
  const {song,mode}=state();
  assert.equal(mode,'wait');
  assert(song.timed && song.wordSync && song.tags.includes('Thai · romanised'));
  assert.equal(titleReading(song.title,song.lang),'chǎn rák thoe');
  const line=song.lines[0];
  assert.deepEqual(Array.from(line.u,x=>x.p),['chǎn','rák','thoe','']);
  assert.deepEqual(Array.from(line.u,x=>Array.from(x.tm)),[[1,2],[2,3],[3,4],[4,5]]);
  assert.equal(line.u.at(-1).h,'Baby');
  syncToLine(1);
  assert.equal(state().mode,'run');
  openRecord({...rec,lrc:'[00:01]<00:01>ฉ ั น <00:02>ร ั ก <00:03>เ ธ อ<00:04> Baby<00:05>'});
  const spaced=state().song.lines[0].u;
  assert.deepEqual(Array.from(spaced,x=>x.h),['ฉัน','รัก','เธอ','Baby']);
  assert.deepEqual(Array.from(spaced,x=>Array.from(x.tm)),[[1,2],[2,3],[3,4],[4,5]]);
  loader(()=>{throw Error('Loaded twice')});
  openRecord({...rec,lrc:'ฉันรักเธอ\nคิดถึงมากๆ'});
  assert.equal(state().mode,'tap');
  assert.equal(state().cur,0);
  nodes['#bTap'].onclick();
  assert.equal(state().cur,1);
  console.log('Thai readings, scripts, loader race, fallback, mixed text, timing and manual Next passed');
}
test().catch(e=>{console.error(e);process.exitCode=1});
