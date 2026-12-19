// Run before publishing. Only store title/artist pairs, never lyrics or audio.
const fs=require('node:fs'),path=require('node:path');
async function chart(country){
 const res=await fetch('https://rss.marketingtools.apple.com/api/v2/'+country+'/music/most-played/100/songs.json');
 if(!res.ok)throw Error(res.status);
 const {feed}=await res.json();
 if(feed.results.length<90)throw Error('Incomplete chart');
 return feed.results;
}
(async()=>{
 const kr=await chart('kr'),sg=await chart('sg'),vn=await chart('vn');
 const res=await fetch('https://itunes.apple.com/lookup?country=us&id='+kr.map(r=>r.id).join(','));
 if(!res.ok)throw Error(res.status);
 const {results}=await res.json();
 const rows=new Map();
 for(const r of [...kr,...sg,...vn]){
   const local=results.find(t=>String(t.trackId)===r.id && String(t.artistId)===r.artistId);
   const alt=local && (local.trackName!==r.name || local.artistName!==r.artistName);
   if(!rows.has(r.id))rows.set(r.id,alt?[local.trackName,local.artistName,r.name,r.artistName]:[r.name,r.artistName]);
 }
 fs.writeFileSync(path.join(__dirname,'../vendor/pop.js'),'// Apple Music KR + SG + VN chart snapshot '+new Date().toISOString().slice(0,10)+'\nwindow.POP_CHART='+JSON.stringify([...rows.values()])+';\n');
})()
