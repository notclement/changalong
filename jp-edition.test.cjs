// Realistic metadata shape with a fictional artist. No network or dictionary needed.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const nodes={},el=id=>nodes[id]??={addEventListener(){},classList:{contains:()=>false}};
const c=vm.createContext({document:{querySelector:el,querySelectorAll:()=>[],addEventListener(){}},location:{origin:'https://test.invalid'},localStorage:{getItem(){return null},setItem(){}},innerWidth:390,addEventListener(){},URLSearchParams,console});
c.window=c;
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
  'window.run=(s,started,prefer)=>{song=s;mode=started?"run":"wait";running=started;cur=started?2:-1;follow=true;base=0;jaReader={};openRecord=r=>window.opened=r;itunesFind=async()=>window.meta;jsonp=async()=>window.jp;api=async()=>window.rows;loadJapanese=()=>Promise.resolve(null);return japaneseEdition(s,prefer)};}',c);
const base={title:'Moon',artist:'Sky',lang:'other',key:'l1',dur:200};
const local={artistName:'Sky',trackName:'月',trackId:21,artistId:35,trackTimeMillis:200100};
const lyrics=t=>Array.from({length:10},(_,i)=>'[00:'+String(i*4).padStart(2,'0')+']'+t+i).join('\n');
const row={...local,id:88,duration:200,syncedLyrics:lyrics('月がきれい')};
async function run({record,apple,hit,started=false,prefer=true}={}){
 c.opened=null;el('#bLanguage').hidden=true;
 c.meta={artistId:35,jp:[[21,200100]]};c.jp={results:[{...local,...apple}]};c.rows=[{...row,...hit}];
 await c.run({...base,...record},started,prefer);
}
(async()=>{
 await run();assert.equal(c.opened.title,'月');
 for(const x of [{started:true},{prefer:false}]){
   await run(x);assert.equal(c.opened,null);assert.equal(el('#bLanguage').hidden,false);
 }
 for(const x of [{record:{lang:'zh'}},{record:{title:'Moon (English Version)'}},{apple:{trackId:55}},{apple:{artistId:1}},{hit:{artistName:'Different'}},{hit:{duration:211}},{hit:{albumName:'Live'}},{hit:{syncedLyrics:lyrics('天上的月亮')}}]){
   await run(x);assert.equal(c.opened,null);assert.equal(el('#bLanguage').hidden,true);
 }
 console.log('Japanese alternate, delayed playback, edition and identity checks passed');
})();

