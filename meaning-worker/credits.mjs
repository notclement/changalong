import catalog from './catalog.mjs';
// Link credits only through the same Apple recording and artist in two storefronts.
const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·・.,，。'’!?！？-]+/g,'');
const han=s=>/\p{Script=Han}/u.test(s);
export function linkArtist(title,artist,local,international) {
  const found=[];
  for(const zh of local){
    if(!han(zh.artistName)||!zh.trackId||!zh.artistId||!(zh.trackTimeMillis>0))continue;
    const en=international.find(r=>r.trackId===zh.trackId && r.artistId===zh.artistId &&
      key(r.artistName)===key(artist) && Math.abs(r.trackTimeMillis-zh.trackTimeMillis)<=3000);
    if(!en || ![zh,en].some(r=>key(r.trackName)===key(title)))continue;
    found.push({zh:zh.artistName,artistId:zh.artistId,trackId:zh.trackId,duration:zh.trackTimeMillis/1000});
  }
  if(!found.length || found.some(r=>r.artistId!==found[0].artistId ||
    key(r.zh)!==key(found[0].zh)||Math.abs(r.duration-found[0].duration)>3))return null;
  return found[0];
}
// Seed the shared cache with verified recordings. Never settle a homonym
// or a materially different cut by the order of rows in this file.
const cacheId=(title,artist)=>'artist:'+JSON.stringify([key(title),key(artist)]);
const verified=new Map();
for(const [title,en,zh,artistId,trackId,ms] of catalog){
  const id=cacheId(title,en);
  const prev=verified.get(id);
  if(prev===null)continue;
  const duration=ms/1000;
  verified.set(id,prev && (prev.artistId!==artistId || prev.zh!==zh || Math.abs(prev.duration-duration)>3) ?
    null : {zh,artistId,trackId,duration});
}
async function resolve({title,artist,trackId}){
  const signal=AbortSignal.timeout(3200);
  async function get(path){
    const response=await fetch('https://itunes.apple.com/'+path,{signal,redirect:'manual'});
    if(!response.ok)throw Error('Catalogue HTTP '+response.status);
    const {results}=await response.json();
    if(!Array.isArray(results))throw Error('Invalid catalogue response');
    return results;
  }
  if(trackId) {
    const [tw,us]=await Promise.all(['TW','US'].map(country=>get('lookup?country='+country+'&id='+trackId)));
    return linkArtist(title,artist,tw.filter(r=>String(r.trackId)===trackId),us);
  }
  const rows=await get('search?'+new URLSearchParams({entity:'song',country:'TW',limit:15,term:title+' '+artist}));
  const local=rows.filter(r=>key(r.trackName)===key(title)&&han(r.artistName)&&Number.isSafeInteger(r.trackId));
  if(!local.length){
    const en=rows.filter(r=>key(r.artistName)===key(artist)&&key(r.trackName)===key(title)&&Number.isSafeInteger(r.trackId));
    if(!en.length)return null;
    const cn=await get('lookup?country=CN&id='+en.map(r=>r.trackId).join(','));
    return linkArtist(title,artist,cn,en);
  }
  const ids=local.map(r=>r.trackId).join(',');
  const us=await get('lookup?country=US&id='+ids);
  return linkArtist(title,artist,local,us);
}

export async function lookupCredit(service,input){
  const id=cacheId(input.title,input.artist);
  const known=verified.get(id);
  if(known)return Response.json(known,{headers:{'X-Meaning-Cache':'HIT'}});
  const hit=service.sql.exec('SELECT text FROM meanings WHERE id=? AND created>?',id,Date.now()-30*86400000).toArray()[0];
  if(hit)return Response.json(JSON.parse(hit.text),{headers:{'X-Meaning-Cache':'HIT'}});
  // Give the browser a fast path when the storefront rejects cloud traffic.
  if(service.pausedUntil>Date.now())return Response.json(null);
  if(!service.pending.has(id)){
    // Up to two Apple requests per lookup. One shared rolling budget.
    service.recent=(service.recent||[]).filter(t=>Date.now()-t<60000);
    if(service.recent.length>=9)return new Response(null,{status:429});
    service.recent.push(Date.now());
    const task=resolve(input).then(value=>{
      if(value)service.save(id,JSON.stringify(value));
      return value;
    }).finally(()=>service.pending.delete(id));
    service.pending.set(id,task);
  }
  try{return Response.json(await service.pending.get(id))}
  catch(error){
    if(error.message==='Catalogue HTTP 403' || error.message==='Catalogue HTTP 429'){
      service.pausedUntil=Date.now()+3600000;
      return Response.json(null);
    }
    console.warn('Artist catalog',input.trackId?'lookup':'search',/^Catalogue HTTP \d+$/.test(error.message)?error.message:error.name);
    return new Response(null,{status:503});
  }
}
