// Public StreetVoice song pages only. No playback or private API calls.
const root='https://streetvoice.com';
const pathPattern=/^\/([a-zA-Z0-9_.-]{1,64})\/songs\/([1-9]\d{0,11})\/$/;
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·・.,，。'’!?！？-]+/g,'');
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function text(html) {
  return html.replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi,(_,name)=>{
    if(name[0]!=='#')return entities[name.toLowerCase()];
    const n=Number(name.slice(1).replace(/^x/i,'0x'));
    return n>0 && n<=0x10ffff ? String.fromCodePoint(n) : '';
  }).trim();
}
async function read(path,signal) {
  const r=await fetch(root+path,{redirect:'manual',signal,headers:{'Accept-Language':'zh-TW','User-Agent':'ChangAlong/1.3.17 (https://sing.clement.sg)'}});
  if(r.status===404)return '';
  if(!r.ok)throw Error('StreetVoice HTTP '+r.status);
  return r.text();
}
export function parseSong(html,path) {
  const m=path.match(pathPattern);
  if(!m || m[1]==='.' || m[1]==='..')return null;
  let data;
  for(const block of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {data=JSON.parse(block[1])} catch {continue}
    if(data?.['@type']==='MusicRecording')break;
  }
  if(data?.['@type']!=='MusicRecording'||!data.name||!data.byArtist?.name||
    !html.includes('itemprop="url" content="'+root+path+'"'))return null;
  const section=html.match(/<h2[^>]*>\s*(?:歌詞|歌词|Lyrics)\s*(?:<span[\s\S]*?)?<\/h2>\s*<div[^>]*class="[^"]*text-read[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if(!section)return null;
  const lines=[...section[1].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .flatMap(p=>p[1].split(/<br\s*\/?>/i)).map(text).filter(Boolean);
  if(lines.length<2 || lines.length>500 || lines.join('').length>30000)return null;
  const d=data.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  const duration=d ? (+d[1]||0)*3600+(+d[2]||0)*60+(+d[3]||0) : 0;
  // A dynamic-lyrics badge by itself is not timing data.
  const stamp=/^\[(\d{1,3}):([0-5]\d(?:\.\d{1,3})?)\]/;
  const times=lines.map(l=>l.match(stamp)).map(t=>t?Number(t[1])*60+Number(t[2]):null);
  const timed=times.every((t,i)=>t!=null && (!i || t>=times[i-1]) && (!duration || t<=duration+3)) && new Set(times).size>=3;
  return {id:'s'+m[2]+'_'+m[1],sourceUrl:root+path,trackName:data.name,artistName:data.byArtist.name,duration,
    plainLyrics:lines.map(l=>l.replace(/^(?:\[\d{1,3}:\d\d(?:\.\d+)?\])+\s*/,'')).join('\n'),
    syncedLyrics:timed?lines.join('\n'):null};
}
export async function getStreet(id,signal=AbortSignal.timeout(6000)) {
  const m=id.match(/^s([1-9]\d{0,11})_([a-zA-Z0-9_.-]{1,64})$/);
  if(!m || m[2]==='.' || m[2]==='..')return null;
  const path='/'+m[2]+'/songs/'+m[1]+'/';
  return parseSong(await read(path,signal),path);
}
export async function lookupStreet(titles,artists) {
  const signal=AbortSignal.timeout(6500);
  const names=new Set(titles.map(normalize).filter(Boolean));
  const performers=new Set(artists.map(normalize).filter(Boolean));
  if(!names.size || titles.some(t=>t.length>120))return [];
  const seen=new Set();
  for(const title of titles) {
    const html=await read('/search/?'+new URLSearchParams({q:title,type:'song'}),signal);
    const ids=[];
    for(const card of html.split('class="work-item-info"').slice(1,31)) {
      const header=card.slice(0,2500);
      const link=header.match(/<h4[^>]*>\s*<a href="([^"]+)">([\s\S]*?)<\/a>/i);
      const artist=header.match(/<h5[^>]*>\s*<a [^>]*>([\s\S]*?)<\/a>/i);
      const path=link?.[1].match(pathPattern);
      if(!path || !artist || !names.has(normalize(text(link[2]))) ||
        (performers.size && !performers.has(normalize(text(artist[1])))))continue;
      const id='s'+path[2]+'_'+path[1];
      if(!seen.has(id))ids.push(id);
      seen.add(id);
      if(seen.size>=3)break;
    }
    if(!ids.length)continue;
    const fetched=await Promise.allSettled(ids.map(id=>getStreet(id,signal)));
    const rows=fetched.map(x=>x.value).filter(r=>r && names.has(normalize(r.trackName)) &&
      (!performers.size || performers.has(normalize(r.artistName))));
    if(rows.length || seen.size>=3)return rows;
  }
  return [];
}
