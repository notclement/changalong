// Public Blogger feed, limited to LyricPinyin. Never return the post HTML.
const feed = 'https://www.lyricpinyin.com/feeds/posts/';
const han = /[\u3400-\u9fff]/;
const chinese = s => s.match(/[\u3400-\u9fff]+/g) || [];
const sourceUrl = e => e.link?.find(x => x.rel === 'alternate' &&
  /^https:\/\/www\.lyricpinyin\.com\/\d{4}\/\d\d\/[^/?#]+\.html$/.test(x.href))?.href;

async function readFeed(path) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),5500);
  try {
    const res = await fetch(feed+path, {signal:controller.signal, redirect:'manual'});
    if (!res.ok) throw new Error('Feed unavailable');
    return await res.json();
  } finally { clearTimeout(timer); }
}
function metadata(entry) {
  const label = (entry.title?.$t || '').split(/[【\[]/)[0].trim();
  const pieces = label.split(/\s+[-–]\s+/);
  const trackName = chinese(pieces.at(-1)).at(-1);
  const performer = pieces.length > 1 ? pieces[0] : entry.category?.[0]?.term || '';
  const artistName = chinese(performer).join(' ') || performer.trim();
  const number = entry.id?.$t?.match(/\.post-(\d{1,20})$/)?.[1];
  const sourceUrlValue = sourceUrl(entry);
  if (!number || !trackName || !artistName || !sourceUrlValue) return null;
  return {id:'p'+number, trackName,artistName,sourceUrl:sourceUrlValue};
}

export function extractLines(html, track) {
  const lines = html.replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<br\b[^>]*>|<\/(?:p|div|h[1-6]|li)>/gi,'\n').replace(/<[^>]*>/g,'')
    .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"')
    .split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  // Prefer the standalone Hanzi section over the interleaved translation.
  const section = lines.findLastIndex(x=>/^(?:歌词|歌詞|中文歌词|中文歌詞|汉字|漢字)\s*(?:Lyrics|Hanzi)?$/i.test(x.replace(/^[^\p{L}]+|[^\p{L}]+$/gu,'')));
  const result = [];
  for (const line of lines.slice(section+1)) {
    if (/^(?:makna lagu|vocabulary|arti kata|pinyin|terjemahan|translation|kosakata|词汇|詞彙|歌曲解析|歌曲含义|注释)\b/i.test(line)) break;
    if (!han.test(line) || line.length>150 || /https?:|©/.test(line)) continue;
    if (/^(?:作[词詞曲]|[词詞曲]|[編编]曲|制作|製作|演唱|混音|母带|和声|吉他|出品|录音|监制|歌手|歌名|原唱|特别申明|特別聲明)\s*[:：]/.test(line)) continue;
    if (!result.length && (line===track.artistName || line.includes(track.trackName) && line.includes(track.artistName) || line===track.trackName)) continue;
    result.push(line);
  }
  return result.length>=4 && result.length<=300 ? result.join('\n') : '';
}

export async function getPost(id) {
  if (!/^p\d{1,20}$/.test(id)) return null;
  const {entry} = await readFeed('default/'+id.slice(1)+'?alt=json');
  const meta = metadata(entry);
  if (!meta || meta.id!==id) return null;
  const plainLyrics = extractLines(entry.content?.$t || '',meta);
  return plainLyrics ? {...meta,plainLyrics} : null;
}

export async function lookup(title,artist='') {
  if (!/^[\u3400-\u9fff]{2,48}$/.test(title)) return [];
  const narrow = /^[\u3400-\u9fff]{2,20}$/.test(artist);
  for (const q of narrow ? ['"'+title+'" "'+artist+'"','"'+title+'"'] : ['"'+title+'"']) {
    const {feed:page} = await readFeed('summary?alt=json&max-results=40&q='+encodeURIComponent(q));
    const hits = (page?.entry||[]).map(metadata).filter(e=>e && e.trackName===title);
    if (!hits.length) continue;
    hits.sort((a,b)=>Number(b.artistName===artist)-Number(a.artistName===artist));
    const tracks = await Promise.all(hits.slice(0,3).map(x=>getPost(x.id)));
    return tracks.filter(x=>x?.trackName===title);
  }
  return [];
}
