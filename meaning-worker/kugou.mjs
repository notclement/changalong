// Unofficial, best-effort last resort. Never expose provider download credentials.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const artists=s=>s.split(/\s*(?:&|,|，|、|\/|\bfeat\.?|\band\b)\s*/i).map(norm).filter(Boolean).sort().join('|');
const base='https://lyrics.kugou.com/';
async function request(path,params,signal){
  const res=await fetch(base+path+'?'+new URLSearchParams({ver:1,client:'pc',...params}),{redirect:'manual',signal});
  if(!res.ok)throw Object.assign(Error('KuGou unavailable'),{status:res.status});
  return res.json();
}
export async function lookupKugou(title,artist,seconds=0){
  if(!norm(title)||!artists(artist)||title.length>120||artist.length>120)return [];
  const signal=AbortSignal.timeout(4800);
  const data=await request('search',{man:'yes',keyword:artist+' '+title,duration:Math.round(seconds*1000),hash:''},signal);
  const matches=[];
  for(const c of data.candidates||[]){
    if(!/^[1-9]\d{0,14}$/.test(c.id)||!c.accesskey||norm(c.song)!==norm(title)||artists(c.singer)!==artists(artist))continue;
    const duration=c.duration>1000?Number(c.duration)/1000:Number(c.duration);
    if(!(duration>=45 && duration<=900) || (seconds && Math.abs(seconds-duration)>3))continue;
    matches.push({...c,duration});
  }
  if(!matches.length || Math.max(...matches.map(x=>x.duration))-Math.min(...matches.map(x=>x.duration))>3)return [];
  for(const c of matches.slice(0,2)){
    const data=await request('download',{fmt:'lrc',charset:'utf8',id:c.id,accesskey:c.accesskey},signal);
    if(!data.content || data.content.length>120000)continue;
    const lrc=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data.content),ch=>ch.charCodeAt(0)));
    const times=new Set(),lines=new Set();
    for(const [,m,s,t] of lrc.matchAll(/^\[(\d+):(\d+(?:\.\d+)?)\]([^\r\n]+)/gm)){
      if(!/\p{L}/u.test(t)||/作词|作曲|编曲|制作人|出品|混音|版权|纯音乐|暂无歌词|instrumental/i.test(t))continue;
      times.add(Number(m)*60+Number(s));lines.add(norm(t));
    }
    if(times.size<8 || lines.size<5 || Math.max(...times)>c.duration+2 ||
       Math.max(...times)-Math.min(...times)<Math.max(40,c.duration*.4))continue;
    return [{id:'k'+c.id,trackName:c.song,artistName:c.singer,duration:c.duration,
      syncedLyrics:lrc,sourceUrl:'https://www.kugou.com/'}];
  }
  return [];
}

