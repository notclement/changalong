// Exercise only the Shortcut picker. No network, songs or artist overrides.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const noop=()=>{},nodes={};
const el=k=>nodes[k]??={addEventListener:noop,querySelectorAll:()=>[]};
const c=vm.createContext({console:{log:noop},location:{origin:'',pathname:''},innerWidth:390,
  document:{querySelector:el,querySelectorAll:()=>[],addEventListener:noop},addEventListener:noop,setTimeout,clearTimeout});
c.window=c;
vm.runInContext(fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0]+
 'window.prioritize=prioritizeStudio;jsonp=async()=>({results:window.tracks});api=async()=>window.extra||[];}',c);
(async()=>{
 const artist='Sky', title='River (feat. Moon)';
 const anchor={artistId:1,artistName:artist,trackName:title,collectionName:title+' - Single',releaseDate:'2024-11-04',trackTimeMillis:219452};
 const single={...anchor,artistId:2,artistName:'Star',trackName:'River',collectionName:'River - Single',trackTimeMillis:219386};
 const album={...single,collectionName:'Night'};
 const other={...single,artistId:3,artistName:'Other',releaseDate:'2025-01-01'};
 const hit={id:1,artistName:'Star',trackName:'River',albumName:'River',duration:219,syncedLyrics:'[00:10]I know you'};
 const rival={...hit,id:2,artistName:'Other'};
 const catalog=[anchor,single,album,other];
 const order=async (rows,tracks=catalog,t=title)=>{
   c.tracks=tracks;
   const suggestion=await c.prioritize(rows,t,artist);
   assert.ok(!rows.sure);
   return suggestion;
 };
 const rows=[rival,{...hit,id:3,syncedLyrics:null,plainLyrics:'I know you'},hit];
 assert.equal(await order(rows),'Star');
 assert.deepEqual(rows.map(r=>r.id),[1,2,3]);
 c.extra=[rival,hit];
 const empty=[];
 assert.equal(await order(empty),'Star');
 assert.equal(empty[0].id,1);
 c.extra=[];
 for(const name of ['素敵な夜','비오는날','夜色','คืนดาว','Trời mây','River']){
   const releases=catalog.map(r=>({...r,trackName:name,collectionName:r===album?'Album':name+' - Single'}));
   const opts=[{...rival,trackName:name},{...hit,trackName:name,syncedLyrics:'[00:10]'+name}];
   assert.equal(await order(opts,releases,name),'Star',name);
   assert.equal(opts[0].id,1);
 }
 const negatives=[
   [[rival,hit],[]],[[rival,hit],[anchor,single]],[[rival,hit],[single,album]],
   [[rival,hit],[...catalog,{...other,releaseDate:anchor.releaseDate}]],
   [[rival,hit],[...catalog,{...other,releaseDate:'2020-01-01'}]],
   [[rival,hit],[{...anchor,trackTimeMillis:193000},single,album]],
   [[rival,hit],[{...anchor,releaseDate:null},single,album]],
   [[rival,hit,{...hit,artistName:artist}]],[[rival,hit,{...hit,artistName:'Sky & Moon'}]],[[rival,hit,{...hit,artistName:artist,trackName:title}]],
   [[rival,hit,{...hit,syncedLyrics:'[00:02]晴天'}]],
   ...['River (Live)','River (North Remix)','River (Japanese Version)','River (Cover)','River (Acoustic)'].map(t=>[[rival,hit],catalog,t]),
   ...[{artistName:'Star & Guest'},{artistName:'Starlet'},{duration:224},{albumName:'Live'},
     {albumName:'Remix'},{trackName:'River Moon'},{instrumental:true},{regionalHint:true}].map(change=>[[rival,{...hit,...change}]])
 ];
 for(const [list,tracks,t] of negatives){
   const original=[...list];
   assert.equal(await order(list,tracks,t),undefined);
   assert.deepEqual(list,original);
 }
 for(const key of ['matched','sure']){
   const list=[rival,hit];list[key]=true;
   assert.equal(await c.prioritize(list,title,artist),undefined);
   assert.equal(list[0].id,2);
 }
 console.log('Studio picker passed',negatives.length+2,'negative cases');
})().catch(e=>{console.error(e);process.exitCode=1});
