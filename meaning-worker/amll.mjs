// AMLL publishes its song aliases and revision history as a JSON Lines index.
const root = 'https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/';
const fileName = /^(\d{13})-\d+-([a-f0-9]{8})\.ttml$/;
const key = s => s.normalize('NFKC').toLowerCase().replace(/[\s·・.,，。'’!?！？-]+/g,'');
let catalog, expires = 0;

async function read(path) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),3500);
  try {
    const res = await fetch(root+path,{headers:{'User-Agent':'Changalong/1.3.6 (+https://sing.clement.sg)'},redirect:'manual',signal:controller.signal,cf:{cacheEverything:true,cacheTtl:3600}});
    if (!res.ok) throw Error('AMLL HTTP '+res.status);
    return await res.text();
  } finally { clearTimeout(timer); }
}

async function index() {
  if (catalog && Date.now()<expires) return catalog;
  const rows = (await read('metadata/raw-lyrics-index.jsonl')).trim().split('\n');
  const byTitle = new Map(), byId = new Map();
  for (const row of rows) {
    if (!row.trim()) continue;
    const {metadata,rawLyricFile:file} = JSON.parse(row);
    const match = fileName.exec(file);
    if (!match || !metadata) continue;
    const {musicName:titles,artists} = Object.fromEntries(metadata);
    if (!titles?.length || !artists?.length) continue;
    const id = 'a'+match[1]+match[2];
    const entry = {id,file,titles,artists};
    byId.set(id,entry);
    for (const title of titles) {
      const k = key(title);
      if (!byTitle.has(k)) byTitle.set(k,[]);
      byTitle.get(k).push(entry);
    }
  }
  expires = Date.now()+3600000;
  return catalog = {byTitle,byId};
}

function time(value) {
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(value)) return NaN;
  return Math.round(value.split(':').reduce((t,n)=>60*t+Number(n),0)*1000);
}
function stamp(ms) {
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+(ms%60000/1000).toFixed(3).padStart(6,'0');
}
const attr = (s,k) => s.match(new RegExp('\\b'+k+'=["\']([^"\']+)["\']'))?.[1];
const decode = s => s.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi,x=>{
  const n = x[1]==='#' ? Number(x.slice(2,-1).replace(/^x/i,'0x')) : NaN;
  return n>=0 && n<=0x10ffff ? String.fromCodePoint(n) :
    ({'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'})[x] || '';
}).replace(/[\[\]<>]/g,'');

// Read the primary vocal only. Translation, romanisation and backing-vocal
// spans are annotations, not additional words in the lead singer's timeline.
export function convert(xml) {
  const lines = [];
  for (const [,attrs,body] of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const start = time(attr(attrs,'begin')), end = time(attr(attrs,'end'));
    if (!(start>=0 && end>start && end<3600000)) continue;
    const stack = [];
    let text='', timed='', previous=-1, valid=true;
    for (const [token] of body.matchAll(/<[^>]+>|[^<]+/g)) {
      if (token.startsWith('</')) { stack.pop(); continue; }
      const parent = stack.at(-1);
      if (token.startsWith('<')) {
        if (!token.endsWith('/>')) stack.push({
          skip:parent?.skip || /(?:^|\s)(?:ttm:)?role=/.test(token),
          begin:time(attr(token,'begin')), end:time(attr(token,'end'))
        });
        continue;
      }
      if (parent?.skip) continue;
      const word=decode(token.replace(/\s+/g,' '));
      text+=word;
      if (!word.trim()) { timed+=word; continue; }
      if (!(parent?.begin>=start && parent.begin>=previous && parent.end>parent.begin && parent.end<=end)) valid=false;
      if (valid) {
        if (previous>=0 && previous<parent.begin) timed+='<'+stamp(previous)+'>';
        timed+='<'+stamp(parent.begin)+'>'+word;
        previous=parent.end;
      }
    }
    if (text.trim()) lines.push({start,body:valid && previous>=0 ? timed+'<'+stamp(previous)+'>' : text.trim()});
  }
  if (lines.length<2) return '';
  return lines.sort((a,b)=>a.start-b.start).map(l=>'['+stamp(l.start)+']'+l.body).join('\n');
}

async function track(entry,title) {
  const syncedLyrics = convert(await read('raw-lyrics/'+entry.file));
  if (!syncedLyrics) return null;
  return {id:entry.id, trackName:title,artistName:entry.artists.join(' & '), syncedLyrics,
    sourceUrl:'https://github.com/amll-dev/amll-ttml-db/blob/main/raw-lyrics/'+entry.file};
}
export async function getAml(id) {
  const entry = (await index()).byId.get(id);
  return entry && track(entry,entry.titles[0]);
}
export async function lookupAml(titles,artist='') {
  const terms = titles.slice(0,3).filter(t=>t && t.length<=120 && key(t));
  if (!terms.length) return [];
  const {byTitle}=await index(), entries=new Map();
  for (const term of terms) {
    const k=key(term);
    for (const entry of byTitle.get(k)||[]) {
      const singer=key(entry.artists.join(' & '));
      // The index is oldest first. Prefer the latest correction per singer.
      entries.set(singer,{entry,title:entry.titles.find(t=>key(t)===k),exact:singer===key(artist)});
    }
  }
  const matches=[...entries.values()].sort((a,b)=>Number(b.exact)-Number(a.exact)).slice(0,3);
  return (await Promise.all(matches.map(m=>track(m.entry,m.title).catch(()=>null)))).filter(Boolean);
}
