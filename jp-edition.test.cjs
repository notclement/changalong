// Realistic metadata shape with a fictional artist. No network or dictionary needed.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const nodes={},el=id=>nodes[id]??={addEventListener(){},setAttribute(){},querySelector(){return {value:0,setAttribute(){}}},style:{setProperty(){}},dataset:{},classList:{contains:()=>false}};
const c=vm.createContext({document:{querySelector:el,querySelectorAll:()=>[],addEventListener(){}},location:{origin:'https://test.invalid'},localStorage:{getItem(){return null},setItem(){}},innerWidth:390,addEventListener(){},URLSearchParams,console});
c.window=c;
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
  'window.entries=entryChoices;window.display=s=>{song=s;showEdition(s,window.english)};window.discover=s=>{song=s;searchSuggestions=async()=>window.hint;jsonp=async url=>({results:url.includes("limit=200")?window.catalog||[]:window.jpRows});return findEdition(s)};window.run=(s,started,prefer)=>{song=s;mode=started?"run":"wait";running=started;cur=started?2:-1;follow=true;base=0;jaReader={};openRecord=r=>window.opened=r;itunesFind=async()=>window.meta;jsonp=async()=>window.jp;api=async()=>window.rows;loadJapanese=()=>Promise.resolve(null);return japaneseEdition(s,prefer)};}',c);
const base={title:'Moon',artist:'Sky',lang:'other',lrc:'I know you are here with me and the rain',key:'l1',dur:200};
const local={artistName:'Sky',trackName:'月',trackId:21,artistId:35,trackTimeMillis:200100};
const lyrics=t=>Array.from({length:19},(_,i)=>'[0'+Math.floor(i/6)+':'+String((i%6)*10).padStart(2,'0')+']'+t+i).join('\n');
Object.assign(base,{timed:true,lrc:lyrics("I know you are here with me and the rain")});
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
 const current={...base,title:'Moon (English Version)',lrc:lyrics('I know you are here with me and the rain'),record:{dur:200},timed:true};
 const related={...row,trackName:'Moon',syncedLyrics:lyrics('하늘이 아름답다')};
 const check=async(records,expected,extra={})=>{
   const track={...current,...extra};
   c.rows=records;
   c.meta={artistId:35,trackId:2,duration:200};
   c.hint='月|ja';c.jpRows=[local];
   await c.discover(track);
   assert.equal(track.languageOption?.id,expected);
 };
 await check([related],88);
 await check([row],88);
 await check([{...row,artistName:'Wrong'}],undefined);
 await check([{...row,albumName:'Live'}],undefined);
 await check([{...row,duration:215}],undefined);
 await check([{...row,syncedLyrics:lyrics('月亮在天空')}],undefined);
 await check([{...row,trackName:'Other'}],undefined);
 await check([row],undefined,{title:'Moon (Live)'});
 await check([{...row,trackName:'たぶん',artistName:'YOASOBI'}],undefined,{artist:'YOASOBI',title:"Haven’t (English Version)"});
 // Two plausible same-length tracks with different names. Only the timing matches.
 const timed=(word,interval)=>Array.from({length:40},(_,i)=>{
   const t=i*interval;
   return '['+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+']'+word+i;
 }).join('\n');
 const linked={...current,lrc:timed('I know you are here with me and the rain',5)};
 c.catalog=[local,{...local,trackId:23,trackName:'朝'}];
 const alt={...row,syncedLyrics:timed('月がきれい',5)};
 const unrelated={...row,id:89,trackName:'朝',syncedLyrics:timed('朝は寒い',4)};
 c.rows=[unrelated,alt];c.hint='';

 const probe=async(records,expected)=>{
   const active={...linked};c.rows=records;
   await c.discover(active);
   assert.equal(active.languageOption?.id,expected);
 };
 await probe([unrelated,alt],88);
 await probe([unrelated],undefined);
 c.hint='月|ja'; // A suggestion cannot break a timing tie.
 await probe([alt,{...unrelated,syncedLyrics:timed('朝は寒い',5)}],undefined);
 c.hint='';
 c.catalog=[{...local,artistId:99}];
 await probe([alt],undefined);

 // Reverse discovery with localized metadata, an unrelated title and identical duration.
 c.meta={artistId:35,trackId:21,duration:200,genre:'日本流行樂',jp:[]};
 const english={...row,id:92,trackName:linked.title,syncedLyrics:linked.lrc};
 c.catalog=[{...local,trackId:22,trackName:linked.title}];
 const native={...linked,title:'月',lang:'ja',lrc:alt.syncedLyrics};
 for(const [candidate,ok] of [[english,true],[{...english,artistName:'Other'},false],
   [{...english,syncedLyrics:timed('I know you are here with me and the rain',4)},false],
   [{...english,albumName:'Live'},false],[{...english,duration:211},false],
   [{...english,syncedLyrics:timed('kimi wa koko ni',5)},false]]){
   c.rows=[candidate];c.english=candidate;
   c.display(native);
   assert.equal(el('#toggleLanguage').hidden,!ok);
   assert.equal(el('#infoLanguage').hidden,!ok);
   const active={...native,languageOption:null};
   await c.discover(active);
   assert.equal(active.languageOption?.id,ok?92:undefined);
 }

 // A crowded catalogue and an unmarked English edition, with distinct release IDs.
 const letter={...english,trackName:'Night Sky'};
 const testPair=async(original,rows,expected)=>{
   c.rows=rows;
   const active={...original,languageOption:null};
   await c.discover(active);
   assert.equal(active.languageOption?.id,expected);
 };
 c.catalog=[local,...['Night Sky','朝','雲','夕日','星'].map((trackName,i)=>({...local,trackId:22+i,trackName}))];
 c.jpRows=[{...local,trackName:'nightsky'}];
 c.hint='';
 await testPair(native,[letter],92);
 c.meta={...c.meta,trackId:22,jp:[[22,200100]]};
 const international={...linked,title:'Night Sky'};
 await testPair(international,[alt],88);
 await testPair(international,[{...alt,syncedLyrics:unrelated.syncedLyrics}],undefined);
 c.jpRows=[{...local,trackName:'nightsky',artistId:99}];
 await testPair(international,[alt],undefined);
 c.jpRows=[{...local,trackName:'nightsky'},{...local,trackId:23,trackName:'Night Sky'}];
 await testPair(international,[alt],undefined);

 // Multiple same-artist uploads, including unsynced lyrics, are manual choices.
 const manual={...native,alts:[alt,alt,{...alt,id:111,syncedLyrics:null,plainLyrics:'Words'},
   {...alt,id:112,artistName:'A cover'}, {...alt,id:113,trackName:'月光'}, {...alt,id:114,instrumental:true}]};
 assert.deepEqual(Array.from(c.entries(manual),r=>r.id),[1,88,111]);
 c.english=null;
 c.display(manual);
 assert.equal(el('#toggleLanguage').title,'Lyric versions');
 assert.equal(el('#toggleLanguage').hidden,false);
 const duo={...manual,artist:'Sky & Moon',alts:[{...alt,artistName:'Sky; Moon'},{...alt,id:119,artistName:'Sky'}]};
 assert.deepEqual(Array.from(c.entries(duo),r=>r.id),[1,88]);
 c.english=english;
 c.display(native);
 assert.equal(el('#toggleLanguage').title,'Languages and lyric versions');
 vm.runInContext(fs.readFileSync('vendor/vi.js','utf8'),c);
 for(const [lang,label,phrase] of [['ja','Japanese','月がきれい'],['ko','Korean','사랑하는 나의 하늘'],
   ['th','Thai','รักเธอมากที่สุด'],['vi','Vietnamese','Tình yêu của em và anh trong những ngày mưa']]){
   const original={...row,trackName:'Moon ('+label+' Version)',syncedLyrics:timed(phrase,5)};
   const intl={...linked,alts:[original]};
   await c.discover(intl);
   assert.equal(intl.languageOption?.id,88,label);
   const back={...linked,title:original.trackName,lang,lrc:original.syncedLyrics,alts:[english]};
   await c.discover(back);
   assert.equal(back.languageOption?.id,92,label);
   const wrong={...linked,alts:[{...original,albumName:'Live'}]};
   c.rows=[];c.catalog=[];c.jpRows=[];
   await c.discover(wrong);
   assert.ok(!wrong.languageOption);
 }
 console.log('Language selector, artist, live, duration, credits and alternate script checks passed');

})();
