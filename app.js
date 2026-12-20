/* ChàngAlong (唱 Along) — PWA. Lyrics from LRCLIB, AMLL, LyricPinyin or StreetVoice, pinyin from pinyin-pro (bundled), song ID from iOS Shazam via a Shortcut. */
{
'use strict';
const VERSION = '1.3.41';
const API = 'https://lrclib.net/api';
const APP_URL = location.origin + location.pathname;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = s => { s = Math.max(0, s | 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const isZh = c => /[㐀-鿿豈-﫿\u{20000}-\u{3134f}]/u.test(c);
const KANA = /[ぁ-ゖァ-ヺㇰ-ㇿｦ-ﾝ]/, HANGUL = /[가-힯ᄀ-ᇿ㄰-㆏]/;
const THAI = /[ก-ฮ]/;
// Language is inferred from lyrics so an English title can still open a Thai song.
function detectLang(t) {
  let han = 0, kana = 0, hangul = 0, thai = 0, letters = 0;
  for (const ch of String(t ?? '')) {
    if (isZh(ch)) han++; else if (KANA.test(ch)) kana++; else if (HANGUL.test(ch)) hangul++; else if (THAI.test(ch)) thai++;
    if (/\p{L}/u.test(ch)) letters++;
  }
  if (thai >= 3 && thai > Math.max(han,kana,hangul)) return 'th';
  // A middle dot, long vowel mark or isolated Japanese phrase is not enough.
  if (kana && kana * 4 >= han && kana > hangul && kana > thai) return 'ja';
  if (kana && han && !hangul && !thai) return 'other';
  if (hangul && hangul >= han) return 'ko';
  if (han && han >= letters * 0.25) return 'zh';
  if (letters && /[\u0300-\u036fđĐăĂơƠưƯạ-ỹ]/u.test(t) && window.Vietnamese?.detect(t)) return 'vi';
  return letters ? 'other' : 'zh';
}
const LANG_TAG = { vi:'Vietnamese', th: 'Thai · romanised', ja: 'Japanese · romaji', ko: 'Korean · romanised', other: 'No pinyin' };
const log = (...a) => console.log('[changalong v' + VERSION + ']', new Date().toISOString().slice(5, 19).replace('T', ' '), '|', ...a);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pk.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('pk.' + k, JSON.stringify(v)); } catch (e) { log('storage full', e); } },
};
const PP = () => (window.pinyinPro && window.pinyinPro.pinyin) ? window.pinyinPro : null;

/* ---------- state ---------- */
let song = null;          // {key,title,artist,album,dur,timed,lines,alts}
let mode = 'idle';        // idle | wait | run | tap
let cur = -1, base = 0, t0 = 0, running = false, ended = false, follow = true, followT = 0, seeking = false;
let lastResults = [], paused = false, yueOn = false, lastPrep = -1;
// Start everyone on once. Honor subsequent opt-outs across songs and releases.
const translationPreference='translations.v2';
const prefs = { vi:store.get('vi',false)===true, mode: store.get('mode', 'm-both') === 'm-py' ? 'm-py' : 'm-both', size: store.get('size2', Math.round(Math.min(60, Math.max(34, Math.min(innerWidth, 900) / 10)))), script: store.get('script', 'simp'), hl: store.get('hl', 'sweep'), skin: store.get('skin', 'dark'), translations: store.get(translationPreference,true) !== false };

/* ---------- LRC + pinyin ---------- */
// Returns lines with optional per-character times (ct) from enhanced LRC word tags: [00:12.00]<00:12.00>你<00:12.40>好<00:13.00>
const ts = (m, sec) => +m * 60 + parseFloat(String(sec).replace(':', '.'));
function parseLRC(txt) {
  const out = []; let any = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!tags.length && /^\s*\[[a-z]+:/i.test(raw)) continue;
    const body = raw.replace(/\[[^\]]*\]/g, '');
    let text = '', ct = null, wend = null;
    const segs = [...body.matchAll(/<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>([^<]*)/g)];
    if (segs.length) {
      ct = []; const lead = body.slice(0, segs[0].index);
      for (const ch of lead) { text += ch; ct.push(null); }
      segs.forEach((m, k) => {
        const t1 = ts(m[1], m[2]), nx = segs[k + 1], t2 = nx ? ts(nx[1], nx[2]) : null;
        const chars = [...m[3]], n = chars.filter(c => !/\s/.test(c)).length || 1; let j = 0;
        for (const ch of chars) {
          text += ch;
          if (/\s/.test(ch)) { ct.push(null); continue; }
          const span = t2 != null ? (t2 - t1) : 0.35 * n;
          ct.push([t1 + span * j / n, t1 + span * (j + 1) / n]); j++;
        }
        if (!nx) wend = t2;
      });
      if (!ct.some(Boolean)) ct = null;
    } else text = body;
    const trimmedStart = text.length - text.trimStart().length;
    if (ct) ct = ct.slice([...text.slice(0, trimmedStart)].length, [...text.slice(0, trimmedStart)].length + [...text.trim()].length);
    text = text.trim();
    if (tags.length) { any = true; for (const m of tags) out.push({ t: ts(m[1], m[2]), text, ct }); }
    else if (text) out.push({ t: null, text, ct: null });
  }
  if (any) return { timed: true, lines: out.filter(l => l.t != null).sort((a, b) => a.t - b.t).filter(l => l.text) };
  return { timed: false, lines: out.filter(l => l.text) };
}
function toUnits(text, ct) {
  const P = PP(); let arr = null;
  if (yueOn && window.ToJyutping) { try { arr = window.ToJyutping.getJyutpingList(text).filter(([c]) => isZh(c)).map(x => x[1] || '?'); } catch (e) { log('jyutping failed', e); } }
  else if (P) { try { arr = P.pinyin(text, { type: 'array', toneType: 'symbol', toneSandhi: true, nonZh: 'removed' }); } catch (e) { log('pinyin failed', e); } }
  const units = []; let k = 0, buf = '', bt = null, idx = 0;
  const flush = () => { if (buf.trim()) units.push({ h: buf.trim(), p: buf.trim(), zh: false, tm: bt }); buf = ''; bt = null; };
  for (const ch of text) {
    const tm = ct ? ct[idx] : null; idx++;
    if (isZh(ch)) { flush(); units.push({ h: ch, p: arr && arr[k] ? arr[k] : '?', zh: true, tm }); k++; }
    else if (/[\s，。、！？,.!?；;：:“”"「」『』（）()…~～\-—]/.test(ch)) flush();
    else { buf += ch; if (tm) bt = bt ? [bt[0], tm[1]] : tm; }
  }
  flush(); return units;
}
// Plain-text units for lines with no Chinese (English, Korean, Malay…): one unit per word, punctuation kept.
// Japanese has no spaces, so it is split per character for a smooth highlight.
function toWords(text, ct, lang) {
  if(lang==='ja' && jaReader) return jaReader.pieces(text,ct);
  if (lang==='th' && thaiReader && THAI.test(text)) {
    const compact=thaiReader.compact(text);
    if(ct && compact!==text){
      // Preserve the enhanced LRC indices for characters after skipped spaces.
      const raw=[...text];
      let cursor=0;
      ct=[...compact].map(ch=>{
        while(cursor<raw.length && raw[cursor]!==ch)cursor++;
        return ct[cursor++];
      });
    }
    let start=0;
    const units=[];
    for(const {h,p} of thaiReader.pieces(compact)){
      const end=start+[...h].length;
      const tm=ct?.[start] && ct[end-1] ? [ct[start][0],ct[end-1][1]] : null;
      if(h.trim()) units.push({h,p,zh:false,th:!!p,tx:!p,tm});
      start=end;
    }
    return units;
  }
  const units = []; let idx = 0;
  for (const tok of String(text).split(/(\s+)/)) {
    const chars = [...tok];
    if (!tok.trim()) { idx += chars.length; continue; }
    const pieces = (KANA.test(tok) || isZh(chars[0])) ? chars : [tok];
    for (const pc of pieces) {
      const n = [...pc].length, a = ct ? ct[idx] : null, b = ct ? ct[idx + n - 1] : null;
      const ko = HANGUL.test(pc) && window.romanizeKo;              // Korean: romanisation under each word, like pinyin
      const vi=lang==='vi' && !ko ? window.Vietnamese.read(pc) : '';
      units.push({ h: pc, p: ko ? window.romanizeKo(pc) : vi, zh: false, tx: !ko && !vi, vi:!!vi, ko: !!ko, tm: a && b ? [a[0], b[1]] : null }); idx += n;
    }
  }
  return units;
}
// Fixes for readings pinyin-pro gets wrong in lyrics; users can still override any syllable.
try { window.pinyinPro && window.pinyinPro.customPinyin && window.pinyinPro.customPinyin({ '系上': 'jì shàng', '背着': 'bēi zhe', '只为': 'zhǐ wèi', '只为你': 'zhǐ wèi nǐ', '只有': 'zhǐ yǒu', '一只': 'yì zhī', '为你': 'wèi nǐ', '为了': 'wèi le', '为谁': 'wèi shéi', '卡路里': 'kǎ lù lǐ' }); } catch (e) {}
const simp = t => (prefs.script === 'simp' && window.toSimplified && detectLang(t) === 'zh') ? window.toSimplified(t).replace(/著(?![名作称述录书者])/g, '着') : String(t ?? '');
function pyText(t) {
  const P = PP(); t = String(t ?? ''); if (![...t].some(isZh) || KANA.test(t)) return '';
  if (yueOn && window.ToJyutping) { try { return window.ToJyutping.getJyutpingList(t).map(([c, j]) => j || (/\s/.test(c) ? ' ' : c)).join(' ').replace(/\s+/g, ' ').trim(); } catch (e) { return ''; } }
  if (!P) return '';
  try { return P.pinyin(t, { toneType: 'symbol', toneSandhi: true, nonZh: 'consecutive' }).replace(/\s+/g, ' ').trim(); } catch (e) { return ''; }
}
const withPy = a => { const p = pyText(simp(a)); return simp(a) + (p ? ' (' + p + ')' : ''); };
const tpRow = t => { const p = pyText(simp(t)); return p ? '<div class="tp">' + esc(p) + '</div>' : ''; };
function readings(ch) {
  if (yueOn && window.ToJyutping) { try { return (window.ToJyutping.getJyutpingCandidates(ch)[0] || [ch, []])[1]; } catch (e) { return []; } }
  const P = PP(); if (!P) return []; try { return P.pinyin(ch, { multiple: true, type: 'array', toneType: 'symbol' }); } catch (e) { return []; } }

/* ---------- LRCLIB ---------- */
async function api(path) {
  log('GET', path);
  const ctl = new AbortController(), signal = activeSearch?.signal;
  const abort = () => ctl.abort(), to = setTimeout(abort,12000);
  signal?.addEventListener('abort',abort);
  try {
    // Retain direct provider access when the shared cache is unreachable.
    let r;
    const shared=MEANING_ORIGIN && path.startsWith('/search?');
    const url=shared ? MEANING_ORIGIN+'/lrclib'+path.slice(7) : API+path;
    try {
      r=await fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    } catch(e) { if(!shared || ctl.signal.aborted)throw e; }
    if(shared && (!r || (!r.ok && r.status!==429 && r.status!==503)))
      r=await fetch(API+path,{signal:ctl.signal});
    if (r.status===429 || r.status===503) {
      const header=r.headers.get('Retry-After');
      const seconds=header==null ? 2 : Number(header);
      if (Number.isFinite(seconds) && seconds>=0 && seconds<=4) {
        await new Promise(done=>setTimeout(done,seconds*1000+250));
        if (!ctl.signal.aborted) r=await fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      }
    }
    if (!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }
  finally { clearTimeout(to); signal?.removeEventListener('abort',abort); }
}
const rank = list => list.filter(r => !r.instrumental && (r.syncedLyrics || r.plainLyrics)).sort((a, b) => (!!b.syncedLyrics - !!a.syncedLyrics));
// LRCLIB's free-text search also matches album names (有一天我會 is also an album, so every song on it came back).
// Keep only results where each word typed is in the title or the singer; album-only matches are dropped.
function notAlbumOnly(list, q) {
  list = list || []; const toks = String(q || '').split(/\s+/).map(squash).filter(t => t && !/^[a-z0-9]$/.test(t)); if (!toks.length) return list;   // single letters ("A Han") match everything
  const hay = r => [squash(r.trackName), squash(r.artistName)];
  const all = list.filter(r => { const h = hay(r); return toks.every(t => h.some(x => x.includes(t))); });
  return all.length ? all : list.filter(r => { const h = hay(r); return toks.some(t => h.some(x => x.includes(t))); });
}
let searchSeq = 0, activeSearch;
function cancelSearch() {
  activeSearch?.abort();
  activeSearch = new AbortController();
  return ++searchSeq;
}
// Keep request reuse scoped to one search. Never retain a library of lyrics in memory.
function makeSearch() {
  const seq = searchSeq, memo = new Map();
  let failed=false;
  function check() { if (seq !== searchSeq) throw new DOMException('Superseded','AbortError'); }
  async function raw(path) {
    check();
    if (failed) return [];
    if (!memo.has(path)) memo.set(path, api(path));
    const rows = await Promise.resolve(memo.get(path)).catch(err=>{
      check();
      failed=true;
      log('LRCLIB unavailable',err.name);
      return [];
    });
    check();
    return rows || [];
  }
  async function query(q) {
    return rank(notAlbumOnly(await raw('/search?q='+encodeURIComponent(q)), q));
  }
  return Object.assign(query,{raw,check,failed:()=>failed});
}
// Keep matching independent of the user's display script.
const simplified = s => window.toSimplified?.(String(s ?? '')) ?? String(s ?? '');
const traditional = s => window.toTraditional?.(s) ?? s;
const squash = s => simplified(s).normalize('NFKC').replace(/[\s·・.,，。'’!?！？-]+/g, '').toLowerCase();
const aliases = {curleyg:'希林娜依·高',sunnan:'孙楠',thelandlordscats:'房东的猫', jaychou:'周杰伦', jjlin:'林俊杰', easonchan:'陈奕迅', jackycheung:'张学友',
  gem:'邓紫棋', mayday:'五月天', alin:'黄丽玲', fayewong:'王菲', andylau:'刘德华', jolintsai:'蔡依林',
  jianqiuxu:'徐剑秋', xujianqiu:'徐剑秋', 'cy蔡承祐':'cy'};
// Paired Apple US/TW credits, each seen on multiple identical track and artist IDs.
// Leave short ambiguous names and collisions after script conversion to per-track checks.
for (const [en,zh] of [
  ["Teresa Teng","鄧麗君"],["Lo Ta-You","羅大佑"],["Chyi Chin","齊秦"],["Jonathan Lee","李宗盛"],
  ["Angus Tung","童安格"],["Tom Chang","張雨生"],["Michelle Pan","潘越雲"],["Sarah Chen","陳淑樺"],
  ["Dave Wang","王傑"],["Jacky Cheung","張學友"],["Tsai Chin","蔡琴"],["Julie Su","蘇芮"],
  ["Yisa Yu","郁可唯"],["Fish Leong","梁靜茹"],["JJ Lin","林俊傑"],["Wang Leehom","王力宏"],
  ["aMEI","張惠妹"],["Mayday","五月天"],["Ashin Chen","五月天 阿信"],["Yanzi Sun","孫燕姿"],
  ["Karen Mok","莫文蔚"],["Cheer Chen","陳綺貞"],["Tanya Chua","蔡健雅"],["sodagreen","蘇打綠"],
  ["Rainie Yang","楊丞琳"],["Show Lo","羅志祥"],["Will Pan","潘瑋柏"],["Cyndi Wang","王心凌"],
  ["Landy Wen","温嵐"],["Elva Hsiao","蕭亞軒"],["Angela Chang","張韶涵"],["Michael Wong","光良"],
  ["Gary Chaw","曹格"],["Hins Cheung","張敬軒"],["Penny Tai","戴佩妮"],["Joanna Wang","王若琳"],
  ["Christine Fan","范瑋琪"],["Jam Hsiao","蕭敬騰"],["Jordan Chan","陳小春"],["Lala Hsu","徐佳瑩"],
  ["Li Ronghao","李榮浩"],["WeiBird","韋禮安"],["Silence Wang","汪蘇瀧"],["Vae Xu","許嵩"],
  ["Evan Yo","蔡旻佑"],["Terry Lin","林志炫"],["Stella Chang","張清芳"],["Harlem Yu","庾澄慶"],
  ["Chris Yu","游鴻明"],["Chyi Yu","齊豫"],["Zhao Chuan","趙傳"],["Leslie Cheung","張國榮"],
  ["Leon Lai","黎明"],["Aaron Kwok","郭富城"],["Kris Phillips","費翔"],["Huang Pinyuan","黃品源"],
  ["Tiger Huang","黃小琥"],["CoCo Lee","李玟"],["Alex To","杜德偉"],["Shu Jun Huang","黃舒駿"],
  ["Deserts Chang","張懸"],["Victor Wong","品冠"],["Mavis Hee","許美靜"],["Daniel Chan","陳曉東"],
  ["Tracy Huang","黃鶯鶯"],["E-Jun Lee","李翊君"],["Anita Mui","梅艷芳"],["Rachel Liang","梁文音"],
  ["Della Wu","丁噹"],["Claire Kuo","郭靜"],["Jinsha","金莎"],["Joi Chua","蔡淳佳"],
  ["Matilda Tao","陶晶瑩"],["Jocie Guo Mei Mei","郭美美Jocie"],["Andrew Tan","陳勢安"],["Sam Lee","李聖傑"],
  ["Eric Chou","周興哲"],["Nine Chen","陳零九"],["Accusefive","告五人"],["EggPlantEgg","茄子蛋"],
  ["Ele Yan","顏人中"],["Ian Chen","陳彥允"],["Eve Ai","艾怡良"],["Qing Feng Wu","吳青峰"],
  ["Diamond Zhang","張碧晨"],["Hua Chenyu","華晨宇"],["Fox Hu","胡夏"],["Yichun Shan","單依純"],
  ["Liu Yu Ning","劉宇寧"],["Roy Wang","王源"],["Karry Wang","王俊凱"],["XIN LIU","劉雨昕"],
  ["Binglong Xu","徐秉龍"],["Kelly Yu","于文文"],["Khalil Fong","方大同"],["Dean Ting","丁世光"],
  ["Sandee Chan","陳珊妮"],["Joey Yung","容祖兒"],["Chris Lee","李宇春"],["Jane Zhang","張靚穎"],
  ["Laure Shang","尚雯婕"],["TIA RAY","袁婭維"],["Chen Li","陳粒"],["Xu Wei","許巍"],
  ["Wang Feng","汪峯"],["Pu Shu","朴樹"],["Jun Zheng","鄭鈞"],["Li Jian","李健"],
  ["Cui Jian","崔健"],["Lei Zhao","趙雷"],["zhaoleijl","趙雷JL"],["Bibi Zhou","周筆暢"],
  ["Miriam Yeung","楊千嬅"],["Sara Liu","劉惜君"],["Wang Er Lang","王貳浪"],["Xu Liang","徐良"],
  ["Renran","任然"],["Zhang Yuan","張遠"],["Wang Heye","王赫野"],["Long Jing","井朧"],
  ["Freya Lim","林凡"],["Steve Chou","周傳雄"],["Sun Nan","孫楠"],
  ["Reno Wang","王錚亮"],["Jing Chang","張芸京"],["Vivian Hsu","徐若瑄"],["Panda Hsiung","熊天平"],
  ["Andy Hui","許志安"],["Hacken Lee","李克勤"],["Sammi Cheng","鄭秀文"],["Kelly Chen","陳慧琳"],
  ["Nicholas Tse","謝霆鋒"],["Where Chou","周蕙"],["Kit Chan","陳潔儀"],["Naiwen Yang","楊乃文"],
  ["Chen Rui","陳瑞"],["Xinyu Lan","藍心羽"],["Jianqiu Xu","徐劍秋"],["Yu Yan Jia","喻言家"],
  ["Jinyao li","李瑨瑤"],["Ni Er Ping","倪爾萍"],["Lanyi Yang","洋瀾一"],["Xiaoyu Cosmos","小宇Cosmos"],
  ["Wang Na","王娜"],["Tan Wei Wei","譚維維"],["Naiji Zhao","趙乃吉"],["Feng wang","王峯"],
  ["Chen Ai","艾辰"],["Fish Chen","勝嶼"],["Hai Lai Amu","海來阿木"],["Joker Xue","薛之謙"],
  ["Mao Bu Yi","毛不易"],["Zhou Shen","周深"],["G.E.M.","鄧紫棋"],["Eason Chan","陳奕迅"],
  ["Andy Lau","劉德華"],["Emil Wakin Chau","周華健"],["Mai Meng","孟庭葦"],["Jeff Chang","張信哲"],
  ["Wu Bai","伍佰"],["Sandy Lam","林憶蓮"],["Faye Wong","王菲"],["Richie Jen","任賢齊"],
  ["Valen Hsu","許茹芸"],["Winnie Hsin","辛曉琪"],["Na Ying","那英"],["Rene Liu","劉若英"],
  ["Phil Chang","張宇"],["A-Yue Chang","張震嶽"],["David Tao","陶喆"],["Mavis Fan","范曉萱"],
  ["Ronald Cheng","鄭中基"],["Aska Yang","楊宗緯"],
]) aliases[squash(en)] ??= simplified(zh);
// Keep A-Do distinct from the Japanese artist Ado.
const alias = a => /^a-do$/i.test(a) ? '阿杜' : Object.hasOwn(aliases, squash(a)) ? aliases[squash(a)] : '';
const splitSingers = a => simplified(a).split(/\s*(?:&|,|，|、|\/|;|\bx\b|\bfeat\.?|\bft\.?|\band\b|(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff]))\s*/i);
const singerParts = a => splitSingers(a).flatMap(p=>splitSingers(alias(p) || p)).map(squash).filter(Boolean).sort();
const singerKey = a => singerParts(a).join('|');
// Some providers include the two names together. Accept complete parenthesized
// credits in either order. Never treat a featured artist as the entire credit.
function creditNames(name) {
  const pair=String(name||'').normalize('NFKC').match(/^([^()]+?)\s*\(([^()]+)\)$/);
  if(!pair || !pair.slice(1).every(s=>splitSingers(s).length===1))return [name];
  const chinese=pair.slice(1).filter(s=>/^[\u3400-\u9fff·]{2,}$/.test(s));
  const latin=pair.slice(1).filter(s=>/^[a-z][a-z .’'-]{2,}$/i.test(s));
  if(!chinese.length || !latin.length || /^(?:live|remix|cover|official|band|instrumental|english|mandarin|chinese|original|acoustic)$/i.test(latin[0]))return [name];
  if(alias(latin[0]) && squash(alias(latin[0]))!==squash(chinese[0]))return [name];
  return [name,...chinese,...latin];
}
const sameSinger = (r, names) => {
  if(!r.artistName)return false;
  const keys=creditNames(r.artistName).map(singerKey);
  return names.some(n=>creditNames(n).some(a=>keys.includes(singerKey(a))));
};
const zhRuns = s => (String(s || '').match(/[\u3400-\u9fff\uf900-\ufaff々〇]+/g) || []).sort((a,b) => b.length-a.length);
const zhPart = s => zhRuns(s)[0] || '';
// Keep language labels separate from recording variants such as live and remix.
const languageLabel = /(?:\s*[-–—]\s*|\s*[(（\[【])\s*(english|eng|mandarin|chinese|cantonese|英[文语語]|中文|國語|国语|普通话|普通話|粤语|粵語)\s*(?:vers?(?:ion)?\.?|版)?\s*[)）\]】]?\s*$/i;
function edition(t) {
  const tag=String(t||'').match(languageLabel)?.[1];
  if (!tag) return '';
  return /^(eng|英)/i.test(tag) ? 'English' : /^(cant|粤|粵)/i.test(tag) ? 'Cantonese' : 'Mandarin';
}
function lyricLang(r) {
  return detectLang((r.syncedLyrics || r.plainLyrics || '').replace(/\[[^\]]*\]|<[^>]*>/g,''));
}
// Bilingual catalogue titles link a local name with its international title.
function bilingualTitle(t) {
  const m=cleanT(t).match(/^(.+?)\s*[（(]([^()（）]+)[）)]$/);
  if (!m) return null;
  const parts=m.slice(1).map(x=>x.trim());
  const chinese=parts.find(x=>/^[\u3400-\u9fff\s]+$/.test(x));
  const latin=parts.find(x=>/[a-z]/i.test(x) && !zhPart(x));
  return chinese && latin ? {chinese,latin} : null;
}
function sameFamily(a,b) {
  if (sameSong({trackName:a},b)) return true;
  const x=bilingualTitle(a), y=bilingualTitle(b);
  if (x && y) return squash(x.chinese)===squash(y.chinese) && squash(x.latin)===squash(y.latin);
  return !!(x || y) && Object.values(x||y).some(s=>squash(s)===squash(cleanT(x?b:a)));
}
// A shared title alone is never enough to replace an artist. For a labelled
// English adaptation, require a bilingual release, a matching length and a
// unique original artist. Always retain the exact English cut for switching.
function preferChinese(list,title,names) {
  const first=list[0];
  if (!first || !first.duration || !sameSong(first,title) || !sameSinger(first,names) ||
      edition(first.trackName)!=='English' || lyricLang(first)!=='other' || versionTag(title) ||
      versionTag(first.trackName+' '+(first.albumName||''))) return list;
  // Some recognition services omit the edition from the title. Only infer
  // it when the recognised singer has a single matching English recording.
  const implicit=!edition(title) && list.filter(r=>sameSong(r,title) && sameSinger(r,names)).length===1;
  if (!implicit && !(edition(title)==='English' && list.sure)) return list;
  const good=list.filter(r=>r.syncedLyrics && lyricLang(r)==='zh' && !versionTag(r.trackName+' '+(r.albumName||'')) &&
    edition(r.trackName)!=='English' && edition(r.trackName)!=='Cantonese' && sameFamily(r.trackName,title) &&
    Math.abs(r.duration-first.duration)<=3);
  const sameArtist=good.filter(r=>sameSinger(r,names));
  const linked=sameArtist.length ? sameArtist : good.filter(r=>bilingualTitle(r.trackName));
  const artists=new Set(linked.map(r=>singerKey(r.artistName).replace(/[\u3400-\u9fff]+$/u,'') || singerKey(r.artistName)));
  if (linked.length && artists.size===1) {
    const pick=linked.sort((a,b)=>Math.abs(a.duration-first.duration)-Math.abs(b.duration-first.duration))[0];
    list.splice(list.indexOf(pick),1);
    list.unshift(pick);
    list.sure=true;
  }
  return list;
}
function timingFit(a,b){
  if(a.length>b.length)return timingFit(b,a);
  if(a.length<16)return 0;
  const sameEnding=Math.abs(a.at(-1)-b.at(-1))<=5;
  let best=0;
  for(let offset=-20;offset<=20;offset++){
    const normal=sameEnding && Math.abs(offset)<=12, tolerance=normal ? .48 : .38;
    let i=0,j=0,hits=0,parts=[0,0,0];
    while(i<a.length && j<b.length){
      const delta=a[i]-b[j]+offset/10;
      if(delta< -tolerance)i++;
      else if(delta>tolerance)j++;
      else {hits++;parts[Math.floor(i*3/a.length)]++;i++;j++;}
    }
    const fit=2*hits/(a.length+b.length), spread=Math.min(...parts);
    if(normal && spread>=3)best=Math.max(best,fit);
    // Split lines and extra outro captions can disagree. Require strong evidence
    // throughout the song before accepting a different endpoint or intro offset.
    if(spread>=6 && hits>=28 && hits/a.length>=.75 && fit>=.68)
      best=Math.max(best,(fit+hits/a.length)/2);
  }
  // Some translations split one line into two. Require many near-identical
  // starts across all thirds, not just a common tempo or a matching intro.
  if(best<.72 && a.length>=28 && b.length<=a.length*1.6 &&
     new Set(a.slice(1).map((t,i)=>Math.round((t-a[i])*10))).size>=8){
    for(let offset=-5;offset<=5;offset++){
      let j=0,hits=0,parts=[0,0,0];
      for(let i=0;i<a.length;i++){
        const t=a[i]+offset/10;
        while(j<b.length && b[j]<t-.2)j++;
        if(j<b.length && b[j]<=t+.2){hits++;parts[Math.floor(i*3/a.length)]++;j++;}
      }
      if(hits>=26 && hits>=a.length*.67 && hits>=b.length*.5 && Math.min(...parts)>=6)
        return .72;
    }
  }
  return best;
}

// Duration narrows the catalogue. A similar pattern of timed lines across
// all three sections is required before suggesting a differently titled cut.
const vocalTimes=lrc=>parseLRC(lrc).lines.filter(l=>l.t!=null && !CREDIT.test(l.text) && /\p{L}/u.test(l.text)).map(l=>l.t);
async function catalogueEdition(s,meta,code,current){
  const times=vocalTimes(s.lrc);
  if(times.length<16 || !s.timed || s.estimated)return;
  const country=({ja:'JP',zh:'TW',ko:'KR',yue:'HK',th:'TH',vi:'VN'})[code] || (meta.jp?.length?'JP':/K-Pop/i.test(meta.genre)?'KR':/Cantopop/i.test(meta.genre)?'HK':
    /Mandopop/i.test(meta.genre)?'TW':/Thai Pop/i.test(meta.genre)?'TH':/V-Pop/i.test(meta.genre)?'VN':'SG');
  const key='edCatalog.'+meta.artistId+'.'+country;
  let catalog=store.get(key,null);
  if(!catalog || Date.now()-catalog.at>7*86400000){
    const data=await jsonp('https://itunes.apple.com/lookup?entity=song&limit=200&country='+country+'&id='+meta.artistId);
    if(!data?.results?.length || !current())return;
    catalog={at:Date.now(),rows:data.results.filter(r=>r.artistId===meta.artistId && r.trackName && r.trackTimeMillis &&
      !versionTag(r.trackName+' '+(r.collectionName||''))).map(r=>[r.trackName,r.artistName,r.trackTimeMillis/1000,r.trackId])};
    const keys=[key,...store.get('edCatalogKeys',[]).filter(k=>k!==key)];
    for(const old of keys.slice(8))try{localStorage.removeItem('pk.'+old);}catch{}
    store.set('edCatalogKeys',keys.slice(0,8));store.set(key,catalog);
  }
  const nearby=catalog.rows.filter(([title,artist,dur,id])=>id!==meta.trackId &&
    Math.abs(dur-s.dur)<=3 && squash(artist)===squash(s.artist));
  const native=['ja','ko','th','vi'].includes(code);
  const possible=new Map();
  for(const [title,artist,dur] of nearby){
    const marked=edition(title), same=editionStem(title)===editionStem(s.title);
    if(code==='en' ? marked==='English' :
       marked!=='English' && !(native && !marked && /[a-z]/i.test(title)))continue;
    if(same && title===s.title)continue;
    const delta=Math.min(Math.abs(dur-meta.duration),Math.abs(dur-s.dur));
    const cut={title,artist,dur,delta,same};
    if(!possible.has(title)||possible.get(title).delta>delta)possible.set(title,cut);
  }
  let cuts=[...possible.values()].sort((a,b)=>Number(b.same)-Number(a.same)||a.delta-b.delta);
  // A regional storefront may name the original in English. Check the same
  // recording ID before narrowing a crowded artist catalogue.
  if(cuts.length>4 && country!=='SG'){
    const originals=catalog.rows.filter(([title,,dur,id])=>Number.isSafeInteger(id) &&
      Math.abs(dur-s.dur)<=3 && !edition(title) && (code==='en'?possible.has(title):sameSong({trackName:title},s.title)));
    const ids=[...new Set(originals.map(r=>r[3]))];
    if(ids.length && ids.length<=30){
      const intl=await jsonp('https://itunes.apple.com/lookup?country=SG&id='+ids.join(','));
      if(!current())return;
      const linked=new Set();
      for(const [name,,seconds,id] of originals){
        const local=intl?.results?.find(r=>r.trackId===id && r.artistId===meta.artistId &&
          r.trackName && Math.abs(r.trackTimeMillis/1000-seconds)<=1 && !versionTag(r.trackName+' '+(r.collectionName||'')));
        if(!local || sameSong(local,name))continue;
        if(code==='en'){
          if(sameSong(local,s.title))linked.add(name);
        }else{
          for(const cut of cuts)if(sameSong(local,cut.title))linked.add(cut.title);
        }
      }
      if(linked.size>1)return null;
      if(linked.size===1)cuts=cuts.filter(c=>linked.has(c.title));
    }
  }
  if(cuts.length>4){
    // Keep the request budget bounded. Prefer the relevant script and the
    // closest releases, never resolve a tie by catalogue order.
    const script={JP:/[ぁ-んァ-ン一-鿿]/u,KR:/[가-힣]/u,TH:/[ก-ฮ]/u,VN:/[đĐăĂơƠưƯạ-ỹ]/u}[country];
    const pool=cuts.filter(c=>c.same || (code==='en'?script?.test(c.title):edition(c.title)==='English'));
    if(code==='en' && pool.length)cuts=pool;
    if(cuts.length>4){
      const boundary=cuts[4].delta;
      cuts=cuts.slice(0,4).filter(c=>c.same || c.delta<boundary);
      if(!cuts.length)return null;
    }
  }
  const matches=[];
  for(const cut of cuts){
    if(!current())return;
    for(const title of new Set([cut.title,cleanT(cut.title)])){
      if(!current())return;
      const rows=await api('/search?'+new URLSearchParams({track_name:title,artist_name:cut.artist}));
      const hit=rows.filter(r=>sameSong(r,cut.title) && [cut.artist,s.artist].some(a=>squash(a)===squash(r.artistName)) &&
        Math.abs(cut.dur-r.duration)<=3 && rowCode(r) && rowCode(r)!==code && rowCode(r)!=='romaji' && (code==='en' || rowCode(r)==='en') &&
        validEdition(r,rowCode(r),s.dur)).map(r=>({r,score:timingFit(times,vocalTimes(r.syncedLyrics))}))
        .sort((a,b)=>b.score-a.score)[0];
      if(hit?.score>=.72){matches.push(hit.r);break;}
    }
  }
  // Do not let a title suggestion break a tie between plausible recordings.
  if(matches.length>1)return null;
  if(matches.length===1)return matches[0];
}

const editionNames={romaji:'Romaji',en:'English',ja:'日本語',zh:'中文',yue:'粤语',ko:'한국어',vi:'Tiếng Việt',th:'ไทย'};
function sungCode(lang,title,lrc){
  if(lang==='zh')return edition(title)==='Cantonese'?'yue':'zh';
  if(lang==='ja' && ((lrc||'').match(/[ぁ-んァ-ン]/gu)||[]).length<12)return '';
  if(lang!=='other')return lang;
  if((lrc?.toLowerCase().match(/\b(wa|wo|kimi|watashi|boku|koto|nani|kore|itsu|ni|shita|sore|kono|kara|dake|ga|mo|te|na)\b/g)||[]).length>=12)return 'romaji';
  return new Set((lrc||'').toLowerCase().match(/\b(i|my|me|love|the|you|your|was|with|and|to|we|of|this|in|that|it|for|on|are|from|when|will|but|all|our|have|they)\b/g)).size>=5?'en':'';
}
function rowCode(r){return sungCode(lyricLang(r),r.trackName,r.syncedLyrics||r.plainLyrics);}
// Same-title uploads are manual choices only. Never infer a language pair from them.
function entryChoices(s){
  const entries=new Map();
  if(!s.artist || !s.title || !s.alts?.length)return [];
  const name=t=>String(t||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const mix=namedRemix(s.title);
  for(const r of s.alts){
    if(!r || r.instrumental || !(r.syncedLyrics||r.plainLyrics) || keyOf(r)===s.key)continue;
    if(mix){
      if(!sameRemix(mix,r.trackName) || !(sameSinger(r,[s.artist]) ||
        remixCredit(mix,s.artist,r.artistName) || remixCredit(mix,r.artistName,s.artist)))continue;
    }else if(name(r.trackName)!==name(s.title) ||
      (name(r.artistName)!==name(s.artist) && !sameSinger(r,[s.artist])))continue;
    entries.set(keyOf(r),r);
  }
  if(!entries.size)return [];
  return [asTrack(s),...[...entries.values()].sort((a,b)=>Number(!!b.syncedLyrics)-Number(!!a.syncedLyrics))];
}
// Keep recent manual choices locally without duplicating lyric payloads per song ID.
function restoreEntries(s){
  const key='entries.'+JSON.stringify([s.artist,s.title]);
  if(!s.alts?.length){
    const saved=store.get(key,null);
    if(saved && Date.now()-saved.at<7*86400000 && saved.rows?.some(r=>keyOf(r)===s.key))s.alts=saved.rows;
    return;
  }
  const rows=entryChoices(s);
  if(!rows.length)return;
  const data={at:Date.now(),rows:rows.map(r=>({
    id:r.id,trackName:r.trackName,artistName:r.artistName,albumName:r.albumName,
    duration:r.duration,englishTitle:r.englishTitle,sourceUrl:r.sourceUrl,
    [r.syncedLyrics?'syncedLyrics':'plainLyrics']:r.syncedLyrics||r.plainLyrics
  }))};
  if(JSON.stringify(data).length>100000)return;
  const keys=[key,...store.get('entryKeys',[]).filter(k=>k!==key)];
  for(const old of keys.slice(4))try{localStorage.removeItem('pk.'+old);}catch{}
  store.set('entryKeys',keys.slice(0,4));store.set(key,data);
}
function providerName(key){
  return ({k:'KuGou',s:'StreetVoice',a:'AMLL',p:'LyricPinyin'})[key[0]]||'LRCLIB';
}
function renderEntries(s){
  const box=$('#entryChoices');
  const rows=entryChoices(s);
  box.hidden=!rows.length;
  box.innerHTML=rows.map((r,i)=>{
    const key=keyOf(r), label=r.syncedLyrics?(/<\d+:\d+/.test(r.syncedLyrics)?'Word synced':'Synced'):'Lyrics only';
    const details=['#'+(i+1),providerName(key),editionNames[rowCode(r)],r.duration?fmt(r.duration):'',versionTag(r.albumName)].filter(Boolean);
    return '<button data-entry="'+esc(key)+'" aria-current="'+(i===0)+'"><span class="entry-name">'+esc(r.albumName||r.trackName)+
      '<small>'+esc(details.join(' · '))+'</small></span><span class="badge">'+label+'</span></button>';
  }).join('');
}
function showEdition(s,r){
  if(song!==s)return;
  const a=sungCode(s.lang,s.title,s.lrc), b=r && rowCode(r);
  const enabled=verifiedEdition(s,r);
  const toggle=$('#toggleLanguage');
  toggle.hidden=!enabled && !entryChoices(s).length;
  toggle.setAttribute('data-picker',enabled?'languages':'entries');
  toggle.title=enabled?'Languages and lyric versions':'Lyric versions';
  toggle.setAttribute('aria-label',toggle.title);
  if(!$('#languageRow').hidden && s.pickerOpen)renderEntries(s);
  else setLanguageSlider(false);
  for(const control of [$('#bLanguage'),$('#infoLanguage')]){
    control.hidden=!enabled;
    if(!enabled)continue;
    const right=a>b;
    const labels=[[a,s.title],[b,r.trackName]];
    if(right)labels.reverse();
    const label=([code,title])=>(editionNames[code]||'Current')+' · '+cleanT(title);
    control.innerHTML=labels.map(([code,title])=>'<span>'+esc(editionNames[code]||'Current')+'<small>'+esc(cleanT(title))+'</small></span>').join('')+
      '<input type="range" min="0" max="100" step="1" value="'+(right?100:0)+'" aria-label="Lyrics language" aria-valuetext="'+esc(label(labels[+right]))+'">';
    const input=control.querySelector('input');
    const paint=()=>{
      control.style.setProperty('--slide',input.value+'%');
      control.dataset.side=+input.value>=50?'right':'left';
      input.setAttribute('aria-valuetext',label(labels[+(+input.value>=50)]));
    };
    input.oninput=paint;
    input.onchange=()=>{
      const changed=(+input.value>=50)!==right;
      input.value=right?100:0;paint();
      if(changed && song===s){
        if(control.id==='infoLanguage')closeAll();
        switchEdition();
      }
    };
    input.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End','Enter',' '].includes(e.key))return;
      e.preventDefault();
      input.value=(['Enter',' '].includes(e.key)? !right:['ArrowRight','ArrowUp','End'].includes(e.key))?100:0;
      input.onchange();
      ($('#languageRow').hidden ? $('#toggleLanguage') : control.querySelector('input'))?.focus({preventScroll:true});
    };
    paint();
  }
  if(enabled){
    s.languageOption=r;
    if(b==='ja')loadJapanese();
  }
}

function asTrack(s){
  return {id:s.key.startsWith('l')?Number(s.key.slice(1)):s.key,sourceUrl:s.sourceUrl,
    trackName:s.title,artistName:s.artist,albumName:s.album,duration:s.record.dur,
    englishTitle:s.englishTitle,[s.estimated || !s.timed?'plainLyrics':'syncedLyrics']:s.lrc};
}
// Every entry point, including Recent, must verify the recording before offering a switch.
function verifiedEdition(s,r){
  if(!r || !s.lrc || keyOf(r)===s.key || !s.timed || s.estimated || !s.dur || !s.artist || !r.artistName ||
     squash(s.artist)!==squash(r.artistName) || versionTag(s.title+' '+(s.album||'')))return false;
  const a=sungCode(s.lang,s.title,s.lrc), b=rowCode(r);
  if(edition(s.title)==='English' && a!=='en')return false;
  return !!a && !!b && a!==b && a!=='romaji' && b!=='romaji' &&
    validEdition(r,b,s.dur) && timingFit(vocalTimes(s.lrc),vocalTimes(r.syncedLyrics))>=.72;
}
function pairTracks(s,r){
  if(!verifiedEdition(s,r))return;
  const a=asTrack(s), stamp=Date.now();
  const recent=[keyOf(a),keyOf(r),...store.get('edKeys',[]).filter(k=>k!==keyOf(a)&&k!==keyOf(r))];
  for(const old of recent.slice(40))try{localStorage.removeItem('pk.ed2.'+old);}catch{}
  store.set('edKeys',recent.slice(0,40));
  for(const [x,y] of [[a,r],[r,a]]){
    const data={verified:true,stamp,artist:x.artistName,title:x.trackName,other:y};
    if(JSON.stringify(data).length<65000)store.set('ed2.'+keyOf(x),data);
  }
  s.alts=[r,...(s.alts||[]).filter(x=>keyOf(x)!==keyOf(r))];
  showEdition(s,r);
}
function validEdition(r,code,duration){
  if(!r?.syncedLyrics || r.instrumental || rowCode(r)!==code || !r.duration ||
     (edition(r.trackName)==='English' && code!=='en') ||
     Math.abs(r.duration-duration)>3 || versionTag(r.trackName+' '+(r.albumName||'')))return false;
  const lines=parseLRC(r.syncedLyrics).lines.filter(l=>l.t!=null && !CREDIT.test(l.text));
  return lines.length>=8 && lines.at(-1).t-lines[0].t>=duration*.4 && lines.at(-1).t<=duration+2;
}
const editionBase=t=>cleanT(t).replace(/\s*[(（\-–—]\s*(?:Japanese|Korean|Thai|Vietnamese|日本語|日语|韩语|韓国語|한국어|ภาษาไทย|Tiếng Việt)\s*(?:ver(?:sion)?\.?|版)?[）)\-–—]?\s*$/i,'').trim();
const editionStem=t=>squash(editionBase(t));
async function findEdition(s){
  const code=sungCode(s.lang,s.title,s.lrc);
  const current=()=>song===s && !s.languageOption;
  if(!code || code==='romaji' || !s.timed || s.estimated || !s.artist || !s.dur || versionTag(s.title+' '+(s.album||'')) || !current())return;
  const cached=store.get('ed2.'+s.key,null);
  if(cached?.verified && verifiedEdition(s,cached.other) && cached.artist===s.artist && cached.title===s.title && Date.now()-cached.stamp<30*86400000){
    showEdition(s,cached.other);return;
  }
  const base=editionBase(s.title);
  const grouped=rows=>rows.filter(r=>editionStem(r.trackName)===squash(base) &&
    (base!==s.title || editionBase(r.trackName)!==r.trackName) && verifiedEdition(s,r))
    .sort((a,b)=>Math.abs(s.dur-a.duration)-Math.abs(s.dur-b.duration))[0];
  const sibling=grouped(s.alts||[]);
  if(sibling){pairTracks(s,sibling);return;}
  if(base && base!==s.title){
    const rows=await api('/search?'+new URLSearchParams({track_name:base,artist_name:s.artist}));
    if(!current())return;
    const alt=grouped(rows);
    if(alt){pairTracks(s,alt);return;}
  }
  let meta=await itunesFind(s.title,s.artist);
  if(!current())return;
  // The first storefront may have a translated title or a longer single.
  const home=({ja:'JP',ko:'KR',th:'TH',vi:'VN'})[code];
  if(!meta?.artistId && home){
    const local=await itSearch(s.title+' '+s.artist,home);
    if(!current())return;
    const hit=local?.find(r=>sameSong(r,s.title) && squash(r.artistName)===squash(s.artist) &&
      !versionTag(r.trackName+' '+(r.collectionName||'')) && Math.abs(r.trackTimeMillis/1000-s.dur)<=3);
    if(hit)meta={artistId:hit.artistId,trackId:hit.trackId,duration:hit.trackTimeMillis/1000};
  }
  if(!meta?.artistId || !meta.duration)return;
  const durations=[meta.duration,...(meta.covers||[]).map(c=>c[1])].filter(Boolean);
  const closest=durations.sort((a,b)=>Math.abs(a-s.dur)-Math.abs(b-s.dur))[0];
  if(Math.abs(closest-s.dur)>3)return;
  meta={...meta,duration:closest};
  if(code==='en' && base===s.title && !(meta.jp?.length || /K-Pop|Mandopop|Cantopop|Thai Pop|V-Pop/i.test(meta.genre||'')))return;
  const linked=await catalogueEdition(s,meta,code,current);
  if(!current())return;
  if(linked===null)return;
  if(linked){pairTracks(s,linked);return;}
  if(code!=='en')return;
  const key='edHint1.'+meta.trackId+'.'+code;
  let hint=store.get(key,null);
  if(!hint || Date.now()-hint.stamp>86400000){
    const text=await searchSuggestions({title:s.title,artist:s.artist,edition:code});
    if(!current())return;
    hint={text,stamp:Date.now()};
    if(text)store.set(key,hint);
  }
  const [title,target]=hint.text.split('|');
  if(!title || !(target in editionNames) || target===code || versionTag(title))return;
  const country=({ja:'JP',zh:'TW',yue:'HK',ko:'KR',en:'SG',vi:'VN',th:'TH'})[target];
  const rows=await itSearch(title+' '+s.artist,country);
  if(!current() || !rows)return;
  const cuts=rows.filter(r=>r.artistId===meta.artistId && r.trackId!==meta.trackId &&
    sameSong(r,title) && !versionTag(r.trackName+' '+(r.collectionName||'')) &&
    (!edition(r.trackName) || edition(r.trackName)===({en:'English',zh:'Mandarin',yue:'Cantonese'})[target]) &&
    Math.abs(r.trackTimeMillis/1000-s.dur)<=3);
  if(!cuts.length)return;
  const cut=cuts.sort((a,b)=>Math.abs(a.trackTimeMillis/1000-s.dur)-Math.abs(b.trackTimeMillis/1000-s.dur))[0];
  const names=[...new Set([cut.artistName,s.artist])];
  for(const name of names){
    const records=await api('/search?'+new URLSearchParams({track_name:cleanT(title),artist_name:name}));
    if(!current())return;
    const match=records.filter(r=>sameSong(r,title) && names.some(n=>squash(n)===squash(r.artistName)) &&
      validEdition(r,target,s.dur) && Math.abs(r.duration-cut.trackTimeMillis/1000)<=3)
      .sort((a,b)=>Math.abs(a.duration-s.dur)-Math.abs(b.duration-s.dur))[0];
    if(match){
      const from=vocalTimes(s.lrc);
      if(s.timed && !s.estimated && from.length>=16 && timingFit(from,vocalTimes(match.syncedLyrics))<.72)continue;
      pairTracks(s,match);return;
    }
  }
}


async function japaneseEdition(s, prefer) {
  if(!['other','ja'].includes(s.lang) || !s.artist || !s.dur || !/[a-z]/i.test(s.title) ||
     /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s.title) ||
     edition(s.title) || versionTag(s.title+' '+(s.album||'')) || alternateLanguage(s))return;
  const seq=searchSeq;
  const current=()=>song===s && seq===searchSeq && !$('#sing').hidden;
  const meta=await itunesFind(s.title,s.artist);
  if(!current() || !meta?.jp?.length)return;
  const cuts=meta.jp.filter(([,ms])=>Math.abs(ms/1000-s.dur)<=3);
  if(!cuts.length)return;
  const key='jpTitle1.'+cuts.map(c=>c[0]).join(',');
  let local=store.get(key,null);
  if(!local){
    const response=await jsonp('https://itunes.apple.com/lookup?country=JP&id='+cuts.map(c=>c[0]).join(','));
    const matches=response?.results?.filter(r=>r.artistId===meta.artistId &&
      cuts.some(([id,ms])=>id===r.trackId && Math.abs(ms-r.trackTimeMillis)<=1000) &&
      (KANA.test(r.trackName)||isZh(r.trackName)) && !edition(r.trackName) && !versionTag(r.trackName));
    if(!matches?.length || new Set(matches.map(r=>r.trackName)).size!==1)return;
    local={title:matches[0].trackName,artist:matches[0].artistName};
    store.set(key,local);
  }
  if(!current())return;
  if(s.lang==='ja'){
    s.englishTitle=s.title;
    s.title=local.title;
    s.record={...s.record,title:s.title,englishTitle:s.englishTitle};
    cacheSong(s.record);rememberHistory(s,'ja');
    setLine($('#sT'),esc(s.title));setLine($('#sP'),esc(titleReading(s.title,'ja')));
    renderInfoTitle(s);renderLists();
    return;
  }
  const names=[...new Set([local.artist,s.artist])];
  for(const name of names){
    const rows=await api('/search?'+new URLSearchParams({track_name:local.title,artist_name:name}));
    if(!current())return;
    const candidate=rows.filter(r=>!r.instrumental && r.syncedLyrics &&
      r.trackName.normalize('NFKC')===local.title.normalize('NFKC') &&
      names.some(a=>squash(a)===squash(r.artistName)) && Math.abs(s.dur-r.duration)<=3 &&
      !versionTag(r.trackName+' '+(r.albumName||'')) && lyricLang(r)==='ja' &&
      (r.syncedLyrics.match(/[ぁ-ゖァ-ヺ]/g)||[]).length>=10 && parseLRC(r.syncedLyrics).lines.length>=8)
      .sort((a,b)=>Math.abs(a.duration-s.dur)-Math.abs(b.duration-s.dur))[0];
    if(!candidate)continue;
    const jp={...candidate,englishTitle:s.title};
    s.alts=[jp,...(s.alts||[]).filter(r=>r.id!==jp.id)];
    if(sungCode(s.lang,s.title,s.lrc)==='en' && !verifiedEdition(s,jp))return;
    const pending=loadJapanese();
    // A late result must never replace an active song or a manual choice.
    if(prefer && mode==='wait' && !running && cur===-1 && now()===0 && follow &&
       !$('#veil').classList.contains('show') && !document.hidden){
      openRecord(recordFromTrack(jp),s.alts,!jaReader);
      const opened=song;
      if(!jaReader && opened.key===keyOf(jp))pending.then(reader=>addRomaji(opened,reader));
    }else{
      showEdition(s,jp);
    }
    return;
  }
}


function alternateLanguage(s) {
  if(s.languageOption && verifiedEdition(s,s.languageOption))return s.languageOption;
  const matches=s.alts?.filter(r=>keyOf(r)!==s.key &&
    (sameFamily(s.title,r.trackName) || (s.englishTitle && sameFamily(s.englishTitle,r.trackName))) &&
    verifiedEdition(s,r));
  return matches?.length===1 ? matches[0] : null;
}
const cleanT = s => String(s || '').replace(languageLabel,'').replace(/\s*(?:[-–]|[（(])\s*Netflix影集《[^》]+》(?:片尾曲|主題曲|主题曲|插曲).*$/i,'')
  .replace(/[（(\[【]([^）)\]】]*)[）)\]】]/g, (all, tag) =>
  versionTag(tag) || /^(?:official (?:music )?video|hd|mv)$/i.test(tag.trim()) ? '' : all)
  .replace(/\s+[-–]\s*(live\b|remaster\w*|伴奏|ktv\b|remix\b).*$/i, '').trim();
// A bilingual parenthetical is useful for display and manual search only.
function popNames(value) {
  const text=String(value||'').normalize('NFKC').trim();
  const pair=text.match(/^([^()]+?)\s*\(([^()]+)\)$/);
  if(!pair || !pair.slice(1).some(v=>/^[가-힣\s]+$/.test(v)) ||
     !pair.slice(1).some(v=>/^[a-z0-9 .'!-]+$/i.test(v)))return [text];
  return [text,...pair.slice(1).map(v=>v.trim())];
}
// Normalize separators around an explicit soundtrack credit only. Retain
// the production, the role of the song and any version outside the credit.
function titleKey(title) {
  const key=squash(cleanT(title));
  return key.replace(/[（(–—]?(电影|电视剧|影集|剧集|动画|动漫|网剧)[《「『【\[]([^》」』】\]]+)[》」』】\]](主题曲|片头曲|片尾曲|插曲|推广曲|宣传曲)[）)]?$/u,'($1《$2》$3)');
}
const sameSong = (r,t) => !!cleanT(t) && titleKey(r.trackName)===titleKey(t);

// Providers may credit the named remixer as an additional artist.
// Keep both the base title and the exact remix name, even for dash suffixes.
function namedRemix(title){
  const m=String(title||'').normalize('NFKC').match(/^(.+?)(?:\s*[(\[【]|\s+[-–—]\s+)([^()[\]【】]+?)\s+remix[)\]】]?\s*$/i);
  if(!m)return null;
  const base=squash(m[1]),name=squash(m[2]);
  return base && name ? {base,name,credit:m[2].trim()} : null;
}
function sameRemix(mix,title){
  const other=namedRemix(title);
  return other && other.base===mix.base && other.name===mix.name;
}
function remixCredit(mix,artist,other){
  if(!artist || !other || singerParts(artist).includes(singerKey(mix.credit)))return false;
  return singerKey(artist+';'+mix.credit)===singerKey(other);
}

// A provider can list just the lead on a collaboration. Verify the full
// credit independently and keep a different cut's clock out of playback.
const albumKeyForCredit=a=>squash((a||'').replace(/\s*[-–]\s*(single|ep)$/i,''));
async function completeCredit(list,title,artist,seconds,resolveCut){
  const full=singerParts(artist), lead=singerKey(splitSingers(artist)[0]);
  if(full.length<2 || new Set(full).size!==full.length || !lead || versionTag(title) || edition(title))return list;
  const base=squash(title);
  if(!base || /\b(?:mv|music video|lofi|sped up|slowed|radio edit)\b/i.test(title))return list;
  const matches=list.filter(r=>squash(r.trackName)===base && !versionTag(r.albumName) &&
    !edition(r.albumName) && singerParts(r.artistName||'').some(a=>full.includes(a)));
  const candidates=matches.filter(r=>{
    const parts=singerParts(r.artistName);
    return !r.regionalHint && !r.instrumental && !r.sourceUrl && r.duration>0 && r.albumName &&
      (parts.includes(lead) || parts.length>=2) && parts.length<full.length && parts.every(a=>full.includes(a)) &&
      new Set(parts).size===parts.length;
  });
  if(!candidates.length || candidates.length!==matches.length)return list;
  const meta=await resolveCut(boundedApple(title,artist));
  if(!meta?.uniqueCut || !meta.cuts?.length || !meta.duration ||
     (seconds && Math.abs(meta.duration-seconds)>3))return list;
  const near=(a,b)=>Math.abs(a-b)<=1.5;
  const supported=candidates.filter(r=>{
    const album=albumKeyForCredit(r.albumName);
    const nearby=meta.cuts.filter(c=>near(c.duration,r.duration));
    if(nearby.some(c=>c.parts.some(a=>full.includes(a)) && !full.every(a=>c.parts.includes(a))))return false;
    const cuts=nearby.filter(c=>c.album===album);
    if(!album || !cuts.length || !cuts.every(c=>full.every(a=>c.parts.includes(a))))return false;
    const exact=meta.cuts.some(c=>c.album===album && c.parts.length===full.length &&
      full.every(a=>c.parts.includes(a)) && near(c.duration,meta.duration));
    if(!exact)return false;
    if(cuts.some(c=>c.parts.length===full.length) && near(r.duration,meta.duration) &&
       (!seconds || near(r.duration,seconds)))return true;
    // A reissue may add a distributor credit and trim a few seconds of silence.
    // Require a matching single, all performers and untimed text only.
    return !r.syncedLyrics && r.plainLyrics && !/\[\d+:\d+/.test(r.plainLyrics) &&
      album===base && cuts.every(c=>c.parts.length===full.length+1) &&
      Math.abs(r.duration-meta.duration)<=Math.min(7,meta.duration*.025) && (!seconds || Math.abs(r.duration-seconds)<=7);
  });
  if(supported.length!==matches.length || supported.some(r=>!near(r.duration,supported[0].duration) ||
     singerKey(r.artistName)!==singerKey(supported[0].artistName)))return list;
  const best=supported.find(r=>r.syncedLyrics)||supported[0];
  if(supported.some(r=>r.syncedLyrics && r.syncedLyrics!==best.syncedLyrics))return list;
  const art=meta.cuts.find(c=>near(c.duration,best.duration) && c.album===albumKeyForCredit(best.albumName))?.art;
  const result=[{...best,artistName:artist,creditArt:art},...list.filter(r=>r!==best)];
  result.sure=result.matched=true;
  return result;
}

// Only the supplied metadata and verified aliases authorize opening a recording.
// Guesses from variant searches can be displayed but cannot authorize an open.
function orderMatches(rows, title, names, duration, version = versionTag(title)) {
  const target = squash(cleanT(title));
  const mix=version==='Remix' && namedRemix(title);
  const anchors=mix && !duration ? rows.filter(r=>sameRemix(mix,r.trackName) &&
    sameSinger(r,names) && r.duration>0).map(r=>r.duration) : [];
  const scored = rows.map(r => {
    const exact = mix ? sameRemix(mix,r.trackName) : sameSong(r,title);
    const singer = sameSinger(r,names) || (mix && exact &&
      names.some(a=>remixCredit(mix,a,r.artistName)) &&
      (!anchors.length || anchors.some(d=>Math.abs(d-r.duration)<=3)));
    const ver = versionTag(r.trackName + ' ' + (r.albumName || ''));
    const delta = duration && r.duration ? Math.abs(duration-r.duration) : null;
    const partial = target && squash(r.trackName).includes(target);
    const requested=edition(title), actual=edition(r.trackName);
    const compatible = requested===actual || (!requested && actual==='Mandarin') ||
      (requested==='Mandarin' && !actual && lyricLang(r)==='zh');
    const preference = !requested && exact && lyricLang(r)==='zh' ? 7 : 0;
    const score = preference - (compatible ? 0 : 18) + (exact ? 45 : partial ? 18 : 0) + (singer ? 35 : 0) + (version === ver ? 10 : 0)
      + (delta != null && delta <= 3 ? 5 : 0) + (r.syncedLyrics ? 5 : 0);
    return {r, score, safe: !r.regionalHint && (version !== 'Live' || squash(title) === squash(r.trackName)) &&
      compatible && exact && singer && version === ver && (delta == null || delta <= 3)};
  }).sort((a,b) => b.score-a.score);
  // A catalogue can have many uploads of the same cut and a few short clips.
  // Only break a score tie when a clear majority agrees on the duration.
  const tied = scored.filter(x => x.score === scored[0].score);
  const close = (a,b) => a.duration && b.duration && Math.abs(a.duration-b.duration) <= 3;
  for (const x of tied) x.support = tied.filter(y => close(x.r,y.r)).length;
  tied.sort((a,b) => b.support-a.support);
  // Bilingual uploads of the same singer and cut can settle a duration tie.
  let consensus = tied.length===1 || tied[0]?.support>tied.length/2;
  if (tied.length>1 && !consensus) {
    const evidence=rows.filter(r=>sameSinger(r,names) && r.syncedLyrics && bilingualTitle(r.trackName) &&
      sameFamily(r.trackName,title) && !sameSong(r,title) && edition(r.trackName)===edition(title) &&
      versionTag(r.trackName+' '+(r.albumName||''))===version);
    const supported=tied.filter(x=>evidence.filter(r=>close(x.r,r)).length>=2);
    if (supported.length===1) {
      tied.splice(tied.indexOf(supported[0]),1);
      tied.unshift(supported[0]);
      consensus=true;
    }
  }
  const best = tied[0];
  const out = [...tied,...scored.slice(tied.length)].map(x=>x.r);
  out.sure = !!best && best.safe && best.score >= 90 && consensus;
  // A majority of uploads can all be copies of a longer music video.
  // Keep the choice manual when equally ranked cuts disagree on timing.
  if (out.sure && !duration && tied.length > 1 &&
      (version === 'Live' || (!best.r.syncedLyrics && ['th','ko'].includes(lyricLang(best.r))) ||
       /การดู.+ครั้ง|조회수|\bviews?\b/i.test(best.r.albumName || '') ||
       (/\bost\b|soundtrack|เพลงประกอบ/i.test(title) && ['th','ko'].includes(lyricLang(best.r)))) &&
      tied.some(x => x.r.duration && best.r.duration && !close(x.r,best.r))) out.sure = false;
  // The same title and singer can refer to a separate soundtrack cut.
  if (out.sure && !duration && scored.some(x => x.safe && !close(x.r,best.r) &&
      x.r.duration && best.r.duration &&
      /\bost\b|soundtrack|เพลงประกอบ/i.test([x.r.albumName,best.r.albumName].join(' ')) &&
      [x.r,best.r].some(r => ['ja','ko','th','vi'].includes(lyricLang(r))))) out.sure = false;
  // Prefer native lyrics over a romanised upload only for an already
  // confirmed cut with multiple equally ranked uploads at the same length.
  if (out.sure && !edition(title) && !version && tied.length >= 3 &&
      best.r.syncedLyrics && lyricLang(best.r) === 'other') {
    const native = tied.filter(x => x.safe && close(x.r,best.r) &&
      Math.abs(x.r.duration-best.r.duration) <= 1 && ['ja','ko','th','vi'].includes(lyricLang(x.r)));
    if (native.length >= 2 && sungCode('other',best.r.trackName,best.r.syncedLyrics)!=='en' && native.every(x => lyricLang(x.r) === lyricLang(native[0].r))) {
      out.splice(out.indexOf(native[0].r),1);
      out.unshift(native[0].r);
    }
  }
  out.matched = !!best?.safe;
  return out;
}
// Video titles can have a leading performer and a bilingual title inside 【…】.
function songLabel(title, artist='') {
  const video = title.match(/^(.{1,90}?)【([^】]+)(?:】.*)?$/);
  if (video && zhPart(video[2])) {
    artist ||= video[1].trim();
    title = video[2].trim();
  }
  if (/^(?:飛蛾與蝴蝶|飞蛾与蝴蝶)\s*[(（]?chasing the light[)）]?$/i.test(title) ||
      (squash(title)==='chasingthelight' && singerKey(artist)===singerKey('C.Y & ZORN'))) title='飛蛾與蝴蝶';
  return {title,artist};
}

async function amllLyrics(title,artist,query,onStep) {
  if (!MEANING_ORIGIN || !title || title.length>120) return [];
  query.check();
  onStep?.('Checking AMLL for synced lyrics…');
  const ctl=new AbortController(), signal=activeSearch?.signal;
  const abort=()=>ctl.abort(), timer=setTimeout(abort,5500);
  signal?.addEventListener('abort',abort);
  try {
    const params=new URLSearchParams();
    for (const t of new Set([title,simplified(title),traditional(title)])) params.append('title',t);
    if (artist) params.set('artist',alias(artist)||artist);
    const res=await fetch(MEANING_ORIGIN+'/amll?'+params,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if (!res.ok) return [];
    return (await res.json()).filter(r=>/^a\d{13}[a-f0-9]{8}$/.test(r.id) &&
      squash(r.trackName)===squash(title) && r.syncedLyrics && /^https:\/\/github\.com\/amll-dev\/amll-ttml-db\/blob\/main\/raw-lyrics\//.test(r.sourceUrl));
  } catch (err) { query.check(); log('AMLL unavailable',err.name); return []; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); query.check(); }
}

async function supplement(pool,title,artist,names,query,onStep) {
  const relevant=r=>sameSong(r,title) && (!artist || sameSinger(r,names)) &&
    versionTag(r.trackName+' '+(r.albumName||''))===versionTag(title) &&
    (edition(r.trackName)===edition(title) || (!edition(title) && edition(r.trackName)==='Mandarin'));
  const matches=()=>[...pool.values()].filter(relevant);
  if (matches().some(r=>r.syncedLyrics)) return;
  if (edition(title)==='English' && [...pool.values()].some(r=>sameFamily(r.trackName,title) && r.syncedLyrics && lyricLang(r)==='zh')) return;
  for (const r of await amllLyrics(title,artist,query,onStep)) pool.set(r.id,r);
  if (matches().length) return;
  if (!versionTag(title) && !edition(title)) {
    for (const r of await backupLyrics(title,artist,query,onStep)) pool.set(r.id,r);
  }
  if(matches().length)return;
  for(const r of await streetLyrics(title,artist,names,query,onStep))pool.set(r.id,r);
}
async function streetLyrics(title,artist,names,query,onStep) {
  if(!MEANING_ORIGIN || !title || title.length>120)return [];
  query.check();
  const params=new URLSearchParams();
  for(const t of new Set([title,simplified(title),traditional(title)]))params.append('title',t);
  const local=alias(artist)||artist;
  if(local)for(const a of new Set([local,simplified(local),traditional(local),artist]))params.append('artist',a);
  const ctl=new AbortController(), signal=activeSearch?.signal;
  const abort=()=>ctl.abort(),timer=setTimeout(abort,8000);
  signal?.addEventListener('abort',abort);
  onStep?.('Checking StreetVoice…');
  try {
    const res=await fetch(MEANING_ORIGIN+'/streetvoice?'+params,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!res.ok)return [];
    return (await res.json()).filter(r=>{
      const id=/^s([1-9]\d{0,11})_([a-zA-Z0-9_.-]{1,64})$/.exec(r.id);
      return id && r.sourceUrl==='https://streetvoice.com/'+id[2]+'/songs/'+id[1]+'/' &&
        r.plainLyrics && squash(r.trackName)===squash(title) && (!artist || sameSinger(r,names)) &&
        versionTag(r.trackName)===versionTag(title) && edition(r.trackName)===edition(title);
    });
  } catch(err) {log('StreetVoice unavailable',err.name);return [];}
  finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);query.check();}
}
// The Worker returns only plain Hanzi, never executable post markup.
async function backupLyrics(title,artist,query,onStep) {
  const t = cleanT(title);
  if (!MEANING_ORIGIN || !/^[\u3400-\u9fff]{2,48}$/.test(t)) return [];
  query.check();
  onStep?.('Checking LyricPinyin…');
  const ctl = new AbortController(), signal = activeSearch?.signal;
  const abort = () => ctl.abort(), timer = setTimeout(abort,10000);
  signal?.addEventListener('abort',abort);
  try {
    const a = alias(artist) || simplified(artist);
    for (const spelling of new Set([simplified(t),traditional(t)])) {
      const params = new URLSearchParams({title:spelling});
      if (/^[\u3400-\u9fff]{2,20}$/.test(a)) params.set('artist',a);
      const res = await fetch(MEANING_ORIGIN+'/lyrics?'+params,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if (!res.ok) break;
      const rows = (await res.json()).filter(r=>/^p\d{1,20}$/.test(r.id) &&
        sameSong(r,t) && r.plainLyrics && /^https:\/\/www\.lyricpinyin\.com\//.test(r.sourceUrl));
      query.check();
      if (rows.length) return rows;
    }
  } catch (err) { query.check(); log('LyricPinyin unavailable',err.name); }
  finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  return [];
}

// Only use a translated catalogue name for the same Apple track. The label
// and the duration help select a lyric upload, never a different recording.
const canLocalize=(title,artist)=>artist && /[a-z]/i.test(title) && !zhPart(title) && !edition(title);
async function boundedApple(title,artist) {
  let timer;
  try {
    return await Promise.race([itunesFind(title,artist),new Promise(done=>{timer=setTimeout(()=>done(null),4000)})]);
  } catch { return null; }
  finally {clearTimeout(timer);}
}
async function localTitle(title,artist) {
  if (!canLocalize(title,artist)) return null;
  const it=await boundedApple(title,artist);
  if (!it?.zhTitle || !it.duration || versionTag(title)!==versionTag(it.zhTitle)) return null;
  return it;
}
async function localizedResults(meta,title,artist,query,existing=[]) {
  const names=[artist,meta.zhArtist].filter(Boolean), zh=meta.zhTitle;
  const found=new Map();
  const add=rows=>{
    for (const r of rows) {
      if (!sameSinger(r,names) || !sameSong(r,zh) || lyricLang(r)!=='zh' ||
          versionTag(r.trackName+' '+(r.albumName||''))!==versionTag(zh) ||
          edition(r.trackName)==='English' || (r.duration && Math.abs(r.duration-meta.duration)>3)) continue;
      found.set(r.id,{...r,englishTitle:title});
    }
  };
  const order=()=>{
    const choices=[...found.values()].sort((a,b)=>Math.abs(a.duration-meta.duration)-Math.abs(b.duration-meta.duration));
    return orderMatches(choices,zh,names,meta.duration);
  };
  for (const spelling of new Set([zh,simplified(zh),traditional(zh)])) {
    const params=new URLSearchParams({track_name:spelling,artist_name:meta.zhArtist||artist});
    add(rank(await query.raw('/search?'+params)));
    if (order().sure && order()[0].syncedLyrics) break;
  }
  // Keep an exact, already-synced English-labelled upload if the localised
  // catalogue search supplied no synced alternative.
  if (![...found.values()].some(r=>r.syncedLyrics)) {
    for (const r of existing) {
      if (r.syncedLyrics && sameSong(r,title) && sameSinger(r,names) && lyricLang(r)==='zh' &&
          Math.abs(r.duration-meta.duration)<=3 && versionTag(r.trackName+' '+(r.albumName||''))===versionTag(title))
        add([{...r,trackName:zh}]);
    }
  }
  if (![...found.values()].some(r=>r.syncedLyrics)) {
    const extra=new Map();
    await supplement(extra,zh,meta.zhArtist||artist,names,query);
    add(extra.values());
  }
  return order();
}
// Some releases append a line from the chorus in parentheses. Use the
// shorter title for discovery, keeping any other singer a manual choice.
function chorusHint(title) {
  if (versionTag(title) || edition(title)) return null;
  const parts=title.match(/^([^()（）]{1,48}?)\s*[(（]([\u3400-\u9fff\s，,。！？!?]{6,60})[)）]$/);
  if (!parts || !zhPart(parts[1]) || /版|主題曲|主题曲|片尾曲|插曲/.test(parts[2])) return null;
  const words=squash(parts[2]);
  return words.length>=6 ? {base:parts[1].trim(),words} : null;
}
async function chorusChoices(hint,artist,query,onStep) {
  const pool=new Map(), names=artist?[artist]:[];
  onStep?.('Checking the shorter title and lyric…');
  const relevant=r=>sameSong(r,hint.base) && !edition(r.trackName) &&
    !versionTag(r.trackName+' '+(r.albumName||''));
  for (const t of new Set([hint.base,simplified(hint.base),traditional(hint.base)])) {
    for (const r of await query(t)) if (relevant(r)) pool.set(r.id,r);
  }
  const sameWords=r=>squash((r.syncedLyrics || r.plainLyrics || '').replace(/\[[^\]]*\]|<[^>]*>/g,'')).includes(hint.words);
  if (![...pool.values()].some(r=>sameWords(r) && sameSinger(r,names))) {
    await supplement(pool,hint.base,artist,names,query,onStep);
  }
  const candidates=[...pool.values()].filter(relevant);
  const list=orderMatches(candidates.filter(r=>sameWords(r) || sameSinger(r,names)),hint.base,names);
  list.sure=false;
  list.hint=hint.base;
  return list;
}
// Suggestions never authorize automatic playback. Only show a provider
// recording after the pronunciation or a bilingual credit confirms the title.
async function searchSuggestions(params) {
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),6500);
  try {
    const res=await fetch(MEANING_ORIGIN+'/search?'+new URLSearchParams(params),
      {signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    return res.ok ? (await res.json()).suggestions || '' : '';
  } catch { return ''; }
  finally { clearTimeout(timer); }
}

async function recoverTitle(title,artist,list,query,onStep) {
  if (list.sure || list.matched || query.failed() || versionTag(title) || edition(title)) return list;
  const hint=chorusHint(title);
  if (hint) {
     const shorter=await chorusChoices(hint,artist,query,onStep);
     return shorter.length || !list.length ? shorter : list;
   }
  if (!title || !MEANING_ORIGIN || !/^[a-z][a-z '’.-]{2,99}$/i.test(title) ||
      (!artist && !title.includes(' ')) || list.some(r=>sameSong(r,title))) return list;
  onStep?.('Checking alternate Chinese titles…');
  const text=await searchSuggestions({title,artist:artist||''});
  query.check();
  for (const line of text.split('\n').slice(0,3)) {
    const [zh,tw,singer]=line.split('|');
    if (!zh || !singer || !zhPart(zh) || squash(zh)!==squash(tw)) continue;
    const names=artist ? [artist] : [singer];
    const confirmed=r=>{
      const pair=bilingualTitle(r.trackName);
      return pair && squash(pair.latin)===squash(title) && squash(pair.chinese)===squash(zh) && sameSinger(r,names);
    };
    const phonetic=pyKeys(zh).full===squash(title);
    const pool=new Map();
    for (const term of new Set([zh,tw])) {
      for (const r of await query(term)) if (sameSinger(r,names) &&
        (sameSong(r,zh) || confirmed(r)) && !edition(r.trackName) &&
        !versionTag(r.trackName+' '+(r.albumName||''))) pool.set(r.id,r);
      if (pool.size && phonetic) break;
    }
    const rows=[...pool.values()];
    if (!rows.length || !(phonetic || rows.some(confirmed) || list.some(confirmed))) continue;
    const result=orderMatches(rows,zh,names);
    result.sure=false;
    result.ai=true;
    return result;
  }
  return list;
}
// A translated subtitle, featured credit or spacing difference can hide a
// recording. Shortened titles are search hints only. Never promote a hint
// into an alias for the automatic recording check.
const regionalBase = t => String(t || '').normalize('NFC')
  .split(/[（(\[]|\s+[-–—]\s+/)[0].trim().replace(/เเ/g,'แ').replace(/ํา/g,'ำ');
const regionalEdition = t => versionTag(t) || edition(t) ||
  /\b(?:ver(?:sion)?|demo|sped up|slowed|instrumental|solo|tour|karaoke|english|japanese|chinese)\b|라이브|버전|리믹스|콘서트|แสดงสด|เวอร์ชัน|เวอร์ชั่น|คาราโอเกะ|บรรเลง/i.test(t);
async function regionalRetry(pool,title,artist,query) {
  const live = versionTag(title) === 'Live';
  if (!title || query.failed() || (!live && regionalEdition(title)) || zhPart(title)) return;
  const native = THAI.test(title) || HANGUL.test(title);
  const base = regionalBase(title);
  const lead = (artist || '').split(/\s+(?:&|x|feat\.?|ft\.?)\s+|,\s+/i)[0].trim();
  const split = lead && lead !== artist;
  if (!base || (!native && !lead) || (!native && base === title && !split)) return;
  const existing = [...pool.values()];
  if (existing.some(r => sameSong(r,title) && (!artist || sameSinger(r,[artist])) &&
      versionTag(r.trackName+' '+(r.albumName||'')) === versionTag(title) &&
      (!live || squash(r.trackName) === squash(title)))) return;
  const term = base !== title || split ? base : base.replace(/\s+/g,'');
  // Karaoke charts sometimes join every Hangul word together. If there
  // is nothing to shorten, check the artist's list for the spaced spelling.
  const compact = term === title && !split;
  if (compact && !(lead && HANGUL.test(title))) return;
  const path = compact ? '/search?q='+encodeURIComponent(lead) : '/search?track_name='+encodeURIComponent(term)
    + (lead && (!native || split) ? '&artist_name='+encodeURIComponent(lead) : '');
  const rows = rank(await query.raw(path));
  query.check();
  for (const r of rows) {
    if (pool.has(r.id)) continue;
    if (live) {
      if (versionTag(r.trackName+' '+(r.albumName||'')) !== 'Live' || edition(r.trackName) !== edition(title)) continue;
      const year = title.match(/(?:19|20)\d\d/)?.[0];
      if (year && !(r.trackName+' '+r.albumName).includes(year)) continue;
    } else if (regionalEdition(r.trackName) || versionTag(r.albumName)) continue;
    if (squash(regionalBase(r.trackName)) !== squash(base)) continue;
    if (lead && !sameSinger(r,[artist,lead]) && !singerParts(r.artistName).includes(singerKey(lead))) continue;
    const lang = lyricLang(r);
    if (THAI.test(title) ? lang !== 'th' : HANGUL.test(title) ? lang !== 'ko' : !['ko','th'].includes(lang)) continue;
    pool.set(r.id,{...r, regionalHint:true});
  }
}

const needsCredit=(title,artist)=>!!(MEANING_ORIGIN && zhPart(title) && /[a-z]/i.test(artist||'') &&
  !zhPart(artist) && !alias(artist) && !/[\u3040-\u30ff가-힣ก-๙]/.test(title));
const creditKey=(title,artist)=>'credit1.'+JSON.stringify([title.normalize('NFKC'),squash(artist)]);
function savedCredit(title,artist) {
  const entry=store.get(creditKey(title,artist),null);
  return entry && Date.now()-entry.at<30*86400000 ? entry : null;
}
async function artistCredit(title,artist) {
  if(!needsCredit(title,artist))return null;
  const cached=savedCredit(title,artist);
  if(cached)return cached;
  const ctl=new AbortController(), signal=activeSearch?.signal;
  const abort=()=>ctl.abort(),timer=setTimeout(abort,3600);
  signal?.addEventListener('abort',abort);
  try {
    const res=await fetch(MEANING_ORIGIN+'/artist?'+new URLSearchParams({title,artist}),
      {signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    const entry=res.ok && await res.json();
    if(entry?.artistId && entry.trackId && zhPart(entry.zh) && Number.isFinite(entry.duration) && entry.duration>0) {
      const value={...entry,at:Date.now()};
      store.set(creditKey(title,artist),value);
      return value;
    }
  } catch { /* A failed catalog request must not discard lyric results. */ }
  finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  return null;
}
// A suggestion can move a provider result up the list, never open it automatically.
async function suggestSinger(title,artist,list,query,onStep) {
  if(!needsCredit(title,artist) || list.matched || query.failed() || versionTag(title) || edition(title))return list;
  onStep?.('Checking alternate artist names…');
  const text=await searchSuggestions({title,artist});
  query.check();
  const [zh,tw,singer]=text.split('\n')[0].split('|');
  if(!zhPart(singer)||squash(zh)!==squash(title)||squash(tw)!==squash(title))return list;
  const valid=r=>sameSinger(r,[singer]) && sameSong(r,title) && lyricLang(r)==='zh' &&
    !versionTag(r.trackName+' '+(r.albumName||'')) && !edition(r.trackName);
  const found=list.filter(valid);
  if(!found.length)found.push(...(await query(title+' '+singer)).filter(valid));
  if(!found.length)return list;
  const choices=[...found,...list.filter(r=>!found.some(x=>x.id===r.id))];
  choices.sure=false;
  choices.ai=true;
  return choices;
}

async function findByMeta(title, artist, onStep, duration, music) {
  const list=await findCandidates(title,artist,onStep,duration,music);
  return checkScript(list,title,artist);
}
function checkScript(list,title,artist){
  if(!list.sure || !list.length) return list;
  const best=list[0], lang=lyricLang(best);
  const japanese=KANA.test(title) || /\bJapanese (?:ver|edition)|日[语語文]版/i.test(title);
  const chinese=['Mandarin','Cantonese'].includes(edition(title));
  const lyrics=(best.syncedLyrics||best.plainLyrics||'').replace(/\[[^\]]*\]|<[^>]*>/g,'');
  const kana=[...lyrics].filter(ch=>KANA.test(ch)).length;
  const han=[...lyrics].filter(isZh).length;
  const conflict=list.some(r=>r!==best && sameSong(r,title) && sameSinger(r,[artist]) &&
    ((lang==='ja' && lyricLang(r)==='zh') || (lang==='zh' && lyricLang(r)==='ja')));
  if ((lang==='ja' && (chinese || kana<3 || (han && kana*3<han))) ||
      (lang==='zh' && (japanese || KANA.test(artist))) ||
      (lang==='other' && han && kana) || (conflict && !japanese && !chinese)) list.sure=false;
  return list;
}
// Live albums sometimes identify the episode instead of tagging each song.
const unlive=t=>t.replace(/\s*(?:[(（[]\s*(?:live|現場|现场)(?:版)?\s*[)）\]]|[-–—]\s*live)\s*$/i,'').trim();
const episode=a=>String(a||'').normalize('NFKC').match(/第\s*[一二三四五六七八九十百零\d]+\s*[期集]|(?:episode|ep\.?)\s*\d+/i)?.[0].replace(/\s/g,'').toLowerCase();
async function lastResort(list,title,names,seconds,query,onStep){
  const artist=names.at(-1);
  if(!artist || list.sure || !MEANING_ORIGIN || query.failed() || edition(title))return list;
  const version=versionTag(title), live=version==='Live', base=live?unlive(title):title;
  if(!base || (version && !live) || (live && base===title))return list;
  const relevant=r=>sameSinger(r,names) && sameSong(r,title) && !edition(r.trackName) &&
    versionTag(r.trackName+' '+(r.albumName||''))===version &&
    (r.syncedLyrics || r.plainLyrics);
  if(list.some(relevant))return list;
  const local=splitSingers(artist).map(a=>alias(a)||a).join(' & ');
  if(live){
    const candidates=list.filter(r=>sameSong(r,base) && sameSinger(r,names) && episode(r.albumName) &&
      !versionTag(r.trackName) && !edition(r.trackName) && !versionTag(r.albumName) &&
      (r.syncedLyrics || r.plainLyrics) && r.duration>0);
    if(candidates.length){
      const meta=await boundedApple(title,names[0]);
      query.check();
      const near=candidates.filter(r=>Math.abs(r.duration-(seconds||meta?.duration))<=3 &&
        (!episode(meta?.album) || episode(meta.album)===episode(r.albumName)));
      const eligible=near.filter(r=>!seconds ? meta?.uniqueCut && episode(meta.album)===episode(r.albumName) : true);
      if(eligible.length===1 && !candidates.some(r=>episode(r.albumName)!==episode(eligible[0].albumName))){
        const hit=eligible[0], out=[hit,...list.filter(r=>r!==hit)];
        out.sure=out.matched=true;
        return out;
      }
      // A single full duet on a numbered season and episode is useful as
      // plain lyrics when the catalogue is down. Never infer a clock this way.
      if(!seconds && !meta && candidates.length===1){
        const hit=candidates[0];
        if(!hit.syncedLyrics && hit.plainLyrics && singerParts(artist).length>1 &&
           /第[一二三四五六七八九十百零\d]+季/.test(hit.albumName) && hit.duration>=90 &&
           !list.some(r=>r!==hit && sameSong(r,base) && sameSinger(r,names))){
          const out=[hit,...list.filter(r=>r!==hit)];
          out.sure=out.matched=true;
          return out;
        }
      }
      // Correct performers but ambiguous episode. Keep the manual choice.
      return list;
    }
    if(!seconds){
      const m=await boundedApple(title,names[0]);
      query.check();
      if(m?.uniqueCut)seconds=m.duration;
    }
  }
  onStep?.('Checking KuGou…');
  const ctl=new AbortController(), signal=activeSearch?.signal, stop=()=>ctl.abort();
  const timer=setTimeout(stop,6000);
  signal?.addEventListener('abort',stop);
  try{
    const params=new URLSearchParams({title:simplified(base),artist:simplified(local),seconds:String(Math.round((seconds||0)*1000)/1000)});
    const res=await fetch(MEANING_ORIGIN+'/kugou?'+params,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    const rows=res.ok?await res.json():[];
    query.check();
    const good=rows.filter(r=>/^k[1-9]\d{0,14}$/.test(r.id) && r.sourceUrl==='https://www.kugou.com/' &&
      sameSong(r,base) && sameSinger(r,names) && (!versionTag(r.trackName) || (live && squash(r.trackName)===squash(base))) &&
      !edition(r.trackName) && r.syncedLyrics && parseLRC(r.syncedLyrics).timed && r.duration>0 &&
      (!seconds || Math.abs(r.duration-seconds)<=3));
    if(good.length!==1)return list;
    const out=[...good,...list];
    out.matched=true;
    out.sure=!live || !!seconds;
    return out;
  }catch{query.check();return list;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
}
async function findCandidates(title, artist, onStep, duration, music) {
  let linkedSeconds;
  const linked=music && !duration ? shortcutDuration(music,title,artist).then(value=>linkedSeconds=value) : null;
  // One shared wait budget for optional metadata, only on ambiguous cuts.
  let deadline;
  async function resolveCut(task){
    deadline??=Date.now()+450;
    let timer;
    try{return await Promise.race([task,new Promise(done=>{timer=setTimeout(done,Math.max(0,deadline-Date.now()))})]);}
    finally{clearTimeout(timer);}
  }
  ({title,artist} = songLabel(title,artist));
  const T = cleanT(title), A = (artist || '').trim(), names = A ? [A] : [];
  const pool = new Map(), query = makeSearch(), enc = encodeURIComponent;
  const add = rows => { for (const r of rows) pool.set(r.id,r); };
  let credit=null;
  const ordered = () => {
    const rows=[...pool.values()].map(r=>credit && !sameSinger(r,[A]) &&
      (!r.duration || Math.abs(credit.duration-r.duration)>3 || lyricLang(r)!=='zh') ? {...r,regionalHint:true} : r);
    return orderMatches(rows,title,names,duration || credit?.duration);
  };
  const localized=localTitle(title,A);
  const translated = alias(A);
  // A verified local credit goes first for a Chinese title. Keep the original
  // credit in the retry list for releases indexed under the English name.
  const primary=zhPart(title) && translated ? translated : A;
  if (title && primary) add(rank(await query.raw('/search?track_name='+enc(title)+'&artist_name='+enc(primary))));
  if(linked){
    duration=linkedSeconds;
    if(!duration && pool.size && !ordered().sure)duration=await resolveCut(linked);
    query.check();
  }
  const lookup=ordered().matched ? null : artistCredit(title,A);
  if (!ordered().sure || lyricLang(ordered()[0])==='zh') {
    const meta=await localized;
    query.check();
    if (meta && (!duration || Math.abs(duration-meta.duration)<=3)) {
      const result=await localizedResults(meta,title,A,query,pool.values());
      query.check();
      if (result.sure) return result;
      add(result);
    }
  }
  const combined = translated || A;
  const terms = [combined && T+' '+combined, translated && traditional(T)+' '+traditional(combined), primary!==A && T+' '+A, T, simplified(T), traditional(T)];
  for (const term of new Set(terms)) {
    if (ordered().matched) break;
    if (term) {
      try { add(await query(term)); }
      catch (err) { query.check(); if (!pool.size) throw err; break; }
    }
  }
  const initial=ordered();
  const checkLanguage=edition(title)==='English' || (!edition(title) && initial.matched &&
    ![...T].some(isZh) && lyricLang(initial[0])==='other');
  if (checkLanguage && T && !versionTag(title)) {
    try { add(await query(T)); } catch { query.check(); }
  }
  if(!ordered().matched && A && !versionTag(title) && !edition(title)){
    const chart=popEntry(title+' '+A);
    if(chart?.kt && [chart.title,chart.kt].some(t=>squash(t)===squash(title)) &&
       [chart.artist,chart.ka].some(a=>squash(a)===squash(A))){
      const alt=squash(chart.title)===squash(title) && squash(chart.artist)===squash(A) ?
        [chart.kt,chart.ka] : [chart.title,chart.artist];
      const candidates=await query(alt.join(' '));
      const local=orderMatches(candidates,alt[0],[alt[1]],duration);
      if(local.matched && local[0].syncedLyrics)return local;
      add(candidates);
    }
  }
  await regionalRetry(pool,title,A,query);
  if (needsCredit(title,A) && !ordered().matched) {
    onStep?.('Checking the singer’s Chinese name…');
    credit=await lookup;
    query.check();
    if(!credit && !query.failed()) {
      const it=await boundedApple(title,A);
      query.check();
      if(it?.artistId && it.trackId && it.duration && it.zhArtist) {
        credit={zh:it.zhArtist,duration:it.duration};
        store.set(creditKey(title,A),{...credit,at:Date.now()});
        // A catalog ID is only a hint. The server rechecks both credits itself.
        void fetch(MEANING_ORIGIN+'/artist?'+new URLSearchParams({title,artist:A,trackId:it.trackId}),
          {credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{});
      }
    }
    if(credit && (!duration || Math.abs(credit.duration-duration)<=3)) {
      names.push(credit.zh);
      if(!ordered().matched) {
        for(const zh of new Set([credit.zh,simplified(credit.zh),traditional(credit.zh)])) {
          add(await query(T+' '+zh));
          if(ordered().matched)break;
        }
      }
    } else credit=null;
  }
  await supplement(pool,title,credit?.zh || A,names,query,onStep);
  query.check();
  let choices=pool.size && !duration && !credit ? preferChinese(ordered(),title,names) : ordered();
  // A duplicated LRC can be tagged with several incompatible lengths.
  // Require one catalogue cut and matching vocal timelines near that duration.
  if(!duration && !credit && A && !choices.sure && choices.matched && !versionTag(title) && !edition(title)){
    const copies=choices.filter(r=>r.syncedLyrics && r.duration>0 && sameSong(r,title) &&
      sameSinger(r,[A]) && !versionTag(r.trackName+' '+r.albumName) && !edition(r.trackName) && !r.regionalHint);
    if(copies.length>=2 && new Set(copies.map(r=>r.duration)).size>1){
      const meta=linkedSeconds ? {uniqueCut:true,duration:linkedSeconds} :
        deadline && Date.now()>=deadline ? null : await resolveCut(boundedApple(title,A));
      query.check();
      if(meta?.uniqueCut && meta.duration>0){
        const near=copies.filter(r=>Math.abs(r.duration-meta.duration)<=3);
        const timeline=r=>parseLRC(r.syncedLyrics).lines.filter(l=>l.t!=null && !CREDIT.test(l.text)).map(l=>[l.t,squash(l.text)]);
        const first=near.length && timeline(near[0]);
        if(near.length>=2 && first.length>=8 && first.at(-1)[0]<=meta.duration &&
          near.every(r=>JSON.stringify(timeline(r))===JSON.stringify(first))){
          const resolved=orderMatches(choices,title,names,meta.duration);
          if(resolved.sure && near.includes(resolved[0]))choices=resolved;
        }
      }
    }
  }
  if(!choices.sure && !duration && A && edition(title) && !versionTag(title) &&
     choices.some(r=>sameSinger(r,[A]) && sameSong(r,title) && edition(r.trackName)===edition(title))){
    const meta=await boundedApple(title,A);
    query.check();
    if(meta?.uniqueCut && meta.duration>0){
      const resolved=orderMatches(choices,title,names,meta.duration);
      if(resolved.sure && resolved[0].syncedLyrics && edition(resolved[0].trackName)===edition(title))choices=resolved;
    }
  }
  if(!choices.sure && !choices.matched && A && !credit && !query.failed()){
    choices=await completeCredit(choices,title,A,duration || linkedSeconds,resolveCut);
    query.check();
  }
  if(!credit)choices=await suggestSinger(title,A,choices,query,onStep);
  const recovered=await recoverTitle(title,A,choices,query,onStep);
  if (pool.size || recovered.length || recovered.hint) return lastResort(recovered,title,names,duration || credit?.duration,query,onStep);
  if (query.failed()) throw Error('Lyrics providers unavailable');
  const other = await findVariants(T,A,onStep,query);
  other.sure = false;
  return lastResort(other,title,names,duration || credit?.duration,query,onStep);
}
// Nothing under the exact name: try the Chinese part only, Traditional/Simplified spellings, then search by singer.
// Only songs whose title matches are opened; anything else comes back as .near (closest results) for the user to pick.
async function findVariants(title, artist, onStep, searchQ = makeSearch()) {
  const near = [], seen = new Set(), done = new Set();
  const tryQ = async (q, want) => {
    q = q.trim(); if (!q || done.has(q)) return null; done.add(q); log('variant search', q);
    const r = await searchQ(q), hit = r.filter(x => sameSong(x, want));
    for (const x of r) if (!seen.has(x.id)) { seen.add(x.id); near.push(x); }
    return hit.length ? hit : null;
  };
  const zt = zhPart(title) || title, za = zhPart(artist), tr = window.toTraditional || (s => s);
  onStep && onStep('Trying other spellings…');
  for (const [q, want] of [[zt + ' ' + za, zt], [zt, zt], [tr(zt) + ' ' + tr(za), zt], [tr(zt), zt], [simplified(zt), zt]]) {
    const hit = await tryQ(q, want); if (hit) return hit;
  }
  const wants=[zt];
  if(za) {
    const hit=await tryQ(za,zt);
    if(hit)return hit;
  }
  if (!near.length && [...zt].length >= 4) await tryQ([...zt].slice(0, Math.ceil([...zt].length / 2)).join(''), '\u0000');   // start of the title: closest results only
  // closest first: most characters in common with any of the names
  const score = r => Math.max(...wants.map(w => { const a = new Set(squash(r.trackName)), b = [...squash(w)]; return b.length ? b.filter(c => a.has(c)).length / b.length : 0; }));
  const out = []; out.near = rank(near).map(r => [score(r), r]).filter(x => x[0] >= 0.34).sort((a, b) => b[0] - a[0]).map(x => x[1]); return out;
}


/* ---------- scrolling text for header lines that don't fit ---------- */
// html must already be escaped. A line wider than its box glides to the end and back, pausing at each end.
function setLine(el, html) { el.classList.add('mqw'); el.innerHTML = '<span class="mq">' + html + '</span>'; fitLine(el); }
function fitLine(el) {
  const inner = el.firstElementChild; if (!inner || !el.clientWidth) return;
  el.classList.remove('marq');
  const over = inner.scrollWidth - el.clientWidth;
  if (over > 4) {
    el.style.setProperty('--mq', -(over + 8) + 'px');
    el.style.setProperty('--mqd', (3 + over / 25).toFixed(1) + 's');
    el.classList.add('marq');
  }
}
const refitAll = () => document.querySelectorAll('.mqw').forEach(fitLine);
addEventListener('resize', refitAll);

/* ---------- views ---------- */
function show(view) {
  $('#browse').hidden = view !== 'browse'; $('#sing').hidden = view !== 'sing';
  $('#nowbar').hidden = !(view === 'browse' && song);
  if (song) setLine($('#nowT'), esc((song.lang==='ja'?song.title:simp(song.title)) + (song.artist ? ' · ' + (song.lang==='ja'?song.artist:simp(song.artist)) : '')));
  requestAnimationFrame(refitAll);
  if (view === 'sing' && cur >= 0) requestAnimationFrame(() => scrollToLine(cur, true));
}
const manualChoices = new Map();
const prefersManual = key => manualChoices.get(key) ?? store.get('manual.'+key,false);
function displayAlbum(r) {
  return String(r.albumName||'').replace(/^(.+?)\s+\(\1\)$/i,'$1');
}
function resultRow(r, extra) {
  const japanese=lyricLang(r)==='ja';
  const synced = !!r.syncedLyrics;
  if (!extra && r.sourceUrl && String(r.id).startsWith('k')) extra='KuGou · Synced';
  if (!extra && r.sourceUrl && String(r.id).startsWith('s'))
    extra='StreetVoice · '+(synced?'Synced':prefersManual(r.id)?'Manual':'Estimated');
  if (!extra && r.sourceUrl && r.syncedLyrics) extra=/<\d+:\d+/.test(r.syncedLyrics)?'AMLL · Word synced':'AMLL · Synced';
  if (!extra && edition(r.trackName)) extra=edition(r.trackName)+' · '+(synced?'Synced':'Lyrics only');
  if (r.sourceUrl && !extra) extra = 'LyricPinyin · ' + (prefersManual(r.id) ? 'Manual' : 'Estimated');
  return '<button class="res" data-id="' + esc(r.id) + '"><span class="art" data-dur="' + esc(r.duration||0) + '" data-album="' + esc(r.albumName||'') + '" data-t="' + esc(r.trackName || '') + '" data-a="' + esc(r.artistName || '') + '">' + esc(simp((r.trackName || '?').trim().charAt(0))) + '</span><span class="rm"><div class="t">' + esc(japanese?r.trackName:simp(r.trackName)) + '</div>' + (japanese?'':tpRow(r.trackName)) + '<div class="a">' + esc(japanese?r.artistName:withPy(r.artistName)) + (r.albumName ? ' · ' + esc(displayAlbum(r)) : '') + (r.duration ? ' · ' + fmt(r.duration) : '') + '</div></span><span class="badges"><span class="badge">' + (extra || (synced ? (/<\d+:\d+/.test(r.syncedLyrics) ? 'Word synced' : 'Synced') : 'Lyrics only')) + '</span>' + [versionTag(r.trackName + ' ' + (r.albumName || '')), DUET_RX.test(r.syncedLyrics || r.plainLyrics || '') ? 'Duet' : ''].filter(Boolean).map(t => '<span class="badge">' + t + '</span>').join('') + '</span></button>';
}
// Collapse identical-looking uploads here. Keep all IDs for Song Info.
function resultRows(list, limit) {
  const seen = new Set(), rows = [];
  for (const r of list) {
    const key = [squash(r.trackName),singerKey(r.artistName),squash(displayAlbum(r)),fmt(r.duration),
      !!r.syncedLyrics, /<\d+:\d+/.test(r.syncedLyrics), DUET_RX.test(r.syncedLyrics || r.plainLyrics)].join('\n');
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(resultRow(r));
    if (rows.length === limit) break;
  }
  return rows.join('');
}
function renderResults(list, q) {
  if (!list.length && list.hint) {
    lastResults=[];
    $('#results').innerHTML='<p class="msg">No confirmed lyrics for “'+esc(list.hint)+'” with this singer or lyric. Try searching just “'+esc(list.hint)+'”.</p>';
    return;
  }
  if (!list.length && list.near && list.near.length) {
    lastResults = list.near;
    $('#results').innerHTML = '<p class="msg">No exact match for “' + esc(q) + '”.</p><div class="sec">Closest results</div>' + resultRows(list.near,15);
    loadArts($('#results')); return;
  }
  lastResults = list;
  $('#results').innerHTML = list.length ? '<div class="sec">Results for “' + esc(q) + '”</div>' + resultRows(list,25)
    : '<p class="msg">No lyrics found for “' + esc(q) + '”. Try the Chinese title, or the singer’s name only.</p>';
  loadArts($('#results'));
}
function renderLists() {
  const hist = store.get('hist', []);
  const row = s => '<button class="res" data-key="' + esc(s.key) + '"><span class="art" data-dur="' + esc(s.dur||0) + '" data-album="' + esc(s.album||'') + '" data-t="' + esc(s.title || '') + '" data-a="' + esc(s.artist || '') + '">' + esc(simp((s.title || '?').charAt(0))) + '</span><span class="rm"><div class="t">' + esc(s.lang==='ja'?s.title:simp(s.title)) + '</div>' + (s.lang==='ja'?'':tpRow(s.title)) + '<div class="a">' + esc(s.lang==='ja'?s.artist:withPy(alias(s.artist) || s.artist || '')) + '</div></span>' + '</button>' +
    '<a class="spot" href="https://open.spotify.com/search/' + encodeURIComponent(simp(s.title) + ' ' + (s.artist || '')) + '" target="_blank" rel="noopener" aria-label="Find on Spotify"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>Spotify</a>';
  $('#lists').innerHTML = (hist.length ? '<div class="sec">Recent</div>' + hist.slice(0, 15).map(s => '<div class="resw">' + row(s) + '</div>').join('') : '');
  loadArts($('#lists'), 15);
}
/* ---------- album art + Chinese names from Apple's iTunes Search API (free, no key; JSONP so the browser allows it) ---------- */
let jpN = 0;
function jsonp(url, ms = 6000) {
  return new Promise(res => {
    const cb = '__it' + (++jpN), s = document.createElement('script');
    const done = v => { clearTimeout(to); delete window[cb]; s.remove(); res(v); };
    const to = setTimeout(() => done(null), ms);
    window[cb] = d => done(d); s.onerror = () => done(null);
    s.src = url + '&callback=' + cb; document.head.appendChild(s);
  });
}
const itSearch = async (term, country) => { const d = await jsonp('https://itunes.apple.com/search?entity=song&limit=10&country=' + country + '&term=' + encodeURIComponent(term)); return d ? d.results || [] : null; };
// Use the same catalogue match for artwork, Chinese artist names and recording length.
// Coalesce cover and duration lookups for the same recording.
const applePending = new Map();
async function itunesFind(title, artist) {
  const k = artist && singerParts(artist).length>1 ? 'it5.'+JSON.stringify([squash(title),singerParts(artist)]) :
    (/^[\x20-\x7e]+$/.test(title)?'it4.':'it3.') + squash(title) + '|' + squash(artist);
  const cached = store.get(k,null);
  if (cached) return cached;
  if (!applePending.has(k)) {
    const pending = appleTrack(title,artist,k).finally(()=>applePending.delete(k));
    applePending.set(k,pending);
  }
  return applePending.get(k);
}
async function appleTrack(title,artist,k) {
  const mix=namedRemix(title);
  const primary=mix && artist && splitSingers(artist).filter(a=>singerKey(a)!==singerKey(mix.credit)).join(' & ');
  const credit=primary && remixCredit(mix,primary,artist) ? primary : artist;
  const pick = rs => rs.find(r => (mix ? sameRemix(mix,r.trackName) : sameSong(r,title)) &&
    versionTag(r.trackName)===versionTag(title) && edition(r.trackName)===edition(title) &&
    (!artist || sameSinger(r,[artist,credit]) || (mix && remixCredit(mix,artist,r.artistName))));
  // Search the short name, then verify the entire soundtrack credit.
  const short=simplified(title).replace(/\s*[-–—（(]\s*(?:电影|电视剧|影集|剧集|动画|动漫|网剧)《[^》]+》\s*(?:主题曲|片头曲|片尾曲|插曲|推广曲|宣传曲)[）)]?$/u,'');
  const term = ((short || simplified(title)) + ' ' + (credit || '')).trim();
  const mixedCredit=zhPart(artist) && /[a-z]/i.test(artist);
  const country = zhPart(title) && !mixedCredit ? 'TW' : 'SG';
  let rs = await itSearch(term,country); if (rs == null) return null;
  let hit = pick(rs);
  // If the edge catalog is unavailable, independently pair the browser's
  // TW search results with US credits. Never trust a title-only match.
  if (!hit && country==='TW' && needsCredit(title,artist)) {
    const local=rs.filter(r=>zhPart(r.artistName) && r.artistId && Number.isSafeInteger(r.trackId) &&
      sameSong(r,title) && versionTag(r.trackName)===versionTag(title) && edition(r.trackName)===edition(title) && r.trackTimeMillis>0);
    if(local.length) {
      const ids=local.map(r=>r.trackId).join(',');
      let international=await jsonp('https://itunes.apple.com/lookup?country=US&id='+ids);
      if(international?.results?.length===0)international=await jsonp('https://itunes.apple.com/lookup?country=SG&id='+ids);
      const matches=local.filter(r=>international?.results?.some(en=>en.trackId===r.trackId && en.artistId===r.artistId &&
        squash(en.artistName)===squash(artist) && Math.abs(en.trackTimeMillis-r.trackTimeMillis)<=3000));
      if(matches.some(r=>r.artistId!==matches[0].artistId || Math.abs(r.trackTimeMillis-matches[0].trackTimeMillis)>3000))return null;
      hit=matches[0];
    }
  }
  if (!hit && country==='TW' && /[a-z]/i.test(artist) && !zhPart(artist)) { rs=await itSearch(term,'SG'); hit=rs && pick(rs); }
  if (!hit && country !== 'TW') { rs = await itSearch(term, 'TW'); hit = rs && pick(rs); }
  if (!hit && window.toTraditional && toTraditional(term) !== term) { rs = await itSearch(toTraditional(term), 'TW'); hit = rs && pick(rs); }
  let zhArtist = zhPart(hit?.artistName) ? hit.artistName : '', zhTitle='';
  if (hit?.trackId && (!zhArtist || canLocalize(title,artist))) {
    const d = await jsonp('https://itunes.apple.com/lookup?country=TW&id=' + hit.trackId);
    const tw = d?.results?.find(r=>r.trackId===hit.trackId && r.artistId===hit.artistId);
    if (tw && Math.abs(tw.trackTimeMillis-hit.trackTimeMillis)<=3000) {
      if (tw.artistId && zhPart(tw.artistName)) zhArtist=tw.artistName;
      if (zhPart(tw.trackName)) zhTitle=tw.trackName;
    }
  }
  const cuts=hit && artist && singerParts(artist).length>1 && squash(hit.trackName)===squash(title) ?
    rs.filter(r=>r.trackTimeMillis>0 && r.artistName && squash(r.trackName)===squash(title) &&
      !versionTag(r.collectionName) && !edition(r.collectionName)).map(r=>({
        art:r.artworkUrl100,parts:singerParts(r.artistName),album:albumKeyForCredit(r.collectionName),duration:r.trackTimeMillis/1000
      })) : undefined;
  const v = hit ? { cuts, trackId:hit.trackId, artistId:hit.artistId, genre:hit.primaryGenreName||'', jp: rs.filter(r=>r.artistId && r.artistId===hit.artistId && Number.isSafeInteger(r.trackId) &&
      /^(?:J-Pop|J-Rock|Japanese|Anime|アニメ|歌謡曲|演歌)/i.test(r.primaryGenreName) && pick([r]))
      .slice(0,6).map(r=>[r.trackId,r.trackTimeMillis]), covers: rs.filter(r=>r.artworkUrl100 && (r===hit || pick([r]))).slice(0,6)
      .map(r=>[r.collectionName||'',r.trackTimeMillis/1000,r.artworkUrl100]),
    art: hit.artworkUrl100 || '', zhArtist, zhTitle,
    album: hit.collectionName || '', uniqueCut: rs.every(r=>!pick([r]) || Math.abs(r.trackTimeMillis-hit.trackTimeMillis)<=3000),
    duration: Number(hit.trackTimeMillis)/1000 || 0 } : null;
  if (v) store.set(k,v);
  return v;
}
// The same small Apple URL serves every view. Prefer the exact album
// and reject other cuts. Apple artwork is never on the lyric opening path.
function coverUrl(meta,album,dur){
  if(!meta)return '';
  const matches=(meta.covers?.length?meta.covers:[[meta.album||'',meta.duration,meta.art]])
    .filter(([,seconds,url])=>url && (!dur || (seconds && Math.abs(seconds-dur)<=3)));
  const albumKey=a=>squash((a||'').replace(/\s*[-–]\s*(single|ep)$/i,''));
  const exact=album && matches.find(([name])=>albumKey(name)===albumKey(album));
  const pick=exact || (matches.length===1 || meta.uniqueCut ? matches[0] : null);
  if(!pick || !/^https:\/\/(?:[a-z0-9-]+\.)+mzstatic\.com\/[^\s"'()]+$/i.test(pick[2]))return '';
  return pick[2].replace(/\/\d+x\d+bb(?=[.-])/,'/100x100bb');
}
function songCover(img,s){
  if(!img?.removeAttribute)return;
  img.hidden=true;
  img.onload=img.onerror=null;
  img.removeAttribute('src');
  if(!s.artist || !s.title || typeof Image==='undefined')return;
  itunesFind(s.title,s.artist).then(meta=>{
    if(s!==song)return;
    const url=coverUrl(s.creditArt ? {art:s.creditArt,duration:s.dur} : meta,s.album,s.dur);
    if(!url)return;
    img.onload=()=>{if(song===s && img.src===url){img.hidden=false;refitAll();}};
    img.onerror=()=>{img.hidden=true;};
    img.src=url;
  }).catch(()=>{});
}
async function loadArts(box,max=8){
  const spans=[...box.querySelectorAll('.art[data-t]:not(.img)')].slice(0,max);
  for(const sp of spans){
    if(!sp.isConnected)break;
    if(!sp.dataset.a)continue;
    const v=await itunesFind(sp.dataset.t,sp.dataset.a);
    const url=coverUrl(v,sp.dataset.album,Number(sp.dataset.dur));
    if(!url || !sp.isConnected)continue;
    const im=new Image();
    im.onload=()=>{if(sp.isConnected){sp.style.backgroundImage='url("'+url+'")';sp.classList.add('img');}};
    im.src=url;
  }
}
/* ---------- local suggestions: popular KTV songs + your history, matched by pinyin initials or part of a title ---------- */
let localIdx = null;
function pyKeys(t) {
  const P = PP(); t = simplified(t); if (!P) return { ini: '', full: '' };
  try {
    const arr = P.pinyin(t, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).map(x => x.toLowerCase().replace(/[^a-z0-9ü]/g, '').replace(/ü/g, 'v')).filter(Boolean);
    return { ini: arr.map(x => x[0]).join(''), full: arr.join('') };
  } catch (e) { return { ini: '', full: '' }; }
}
function buildLocal() {
  const seen = new Set(), out = [];
  const add = (title, artist, extra) => {
    const key = squash(title)+'|'+singerKey(artist);
    if (seen.has(key)) return;
    seen.add(key);
    const py = [...title].some(isZh) ? pyKeys(title) : {};
    out.push({title,artist:artist || '',tt:squash(title),artistKey:singerKey(artist),tI:py.ini,full:py.full,...extra});
  };
  for (const h of store.get('hist', [])) add(h.title, h.artist, { key: h.key });
  for (const [t, a, y] of (window.KTV_CATALOG || [])) add(t, a, { yue: y === 'y' });
  for(const [title,artist] of popCharts)add(title,artist,{chart:true});
  return out;
}
function matchLocal(q) {
  localIdx ||= buildLocal();
  const raw = q.trim(), lat = squash(raw), artistKey = singerKey(raw);
  if (!lat) return [];
  const hits = [];
  for (const e of localIdx) {
    let score = 0;
    if(e.chart && lat.length<2)continue;
    const tt = e.tt;
    if (tt === lat || e.full === lat) score = 100;
    else if (e.artistKey && (tt+e.artistKey === lat || e.artistKey+tt === lat)) score = 110;
    else if (e.artistKey && artistKey === e.artistKey) score = 60;
    else if (tt.startsWith(lat)) score = 90;
    else if (tt.includes(lat)) score = 70;
    else if (e.tI && /^[a-z0-9]+$/.test(lat)) {
      if (e.tI === lat) score = 100; else if (lat.length >= 2 && e.tI.startsWith(lat)) score = 85; else if (lat.length >= 3 && e.tI.includes(lat)) score = 40;
    }
    if (score) hits.push([score + (e.key ? 5 : 0) + (e.yue ? 0 : 2), e]);
  }
  if(!hits.length && lat.length>=4){
    const entry=popEntry(raw);
    if(entry)return [entry];
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, 8).map(x => x[1]);
}
let lastSugg = [];
const INIT_HINT = '<p class="msg">Press Search to look up a title, artist or initials.</p>';
function suggRow(e, i) {
  return '<button class="res" data-sugg="' + i + '"><span class="art">' + esc(e.title.charAt(0)) + '</span><span class="rm"><div class="t">' + esc(e.title) + '</div>' + tpRow(e.title) + '<div class="a">' + esc(withPy(e.artist)) + '</div></span><span class="badges">' + (e.key ? '<span class="badge">Recent</span>' : '') + (e.ai ? '<span class="badge">AI match</span>' : '') + (e.yue ? '<span class="badge">Cantonese</span>' : '') + '</span></button>';
}
async function openFromMeta(e) {
  const seq = cancelSearch();
  if (e.key) { const rec = store.get('song.' + e.key, null); if (rec) return openRecord(rec); }

  toast('Finding lyrics for ' + e.title + '…');
  try {
    const list = await findByMeta(e.title, e.artist);
    if (seq !== searchSeq) return;
    if (!list.sure) {
      renderResults(list,e.title);
      if (list.length) $('#results').insertAdjacentHTML('afterbegin','<p class="msg">Select the correct recording.</p>');
      return;
    }
    const rec = recordFromTrack(list[0]);
    if (e.yue && store.get('yue.' + rec.key, null) == null) store.set('yue.' + rec.key, true);
    return openRecord(rec, list);
  } catch (err) { if (seq === searchSeq) toast('Couldn’t reach the lyrics server'); }
}
// Match international and native credits without changing the provider ID.
const popCharts=window.POP_CHART||[];
const popPairs=new Map();
for(const entry of popCharts){
  const [title,artist,kt,ka]=entry;
  for(const t of [title,kt].filter(Boolean))for(const a of [artist,ka].filter(Boolean)){
    for(const key of [squash(t+a),squash(a+t)]){
      const old=popPairs.get(key);
      if(!popPairs.has(key))popPairs.set(key,{title,artist,kt,ka});
      else if(old && (old.title!==title || old.artist!==artist))popPairs.set(key,null);
    }
  }
}
const popArtists=new Map([...(window.KO_ARTISTS||[]),...popCharts.flatMap(r=>[r[1],r[3]])]
  .filter(Boolean).map(n=>[squash(n),n]));
const popEntry=q=>popPairs.get(squash(q));
function popTerms(q) {
  const chart=popEntry(q);
  if(chart)return {...chart,terms:[...new Set([chart.title+' '+chart.artist,chart.kt && chart.kt+' '+chart.ka,chart.title].filter(Boolean))]};
  const parts=q.split(/\s+/);
  if(parts.length<2 || parts.length>24 || zhPart(q) || versionTag(q) || edition(q))return;
  for(let n=Math.min(5,parts.length-1);n>0;n--){
    for(const prefix of [false,true]){
      const a=prefix?parts.slice(0,n):parts.slice(-n);
      const artist=popArtists.get(squash(a.join(' ')));
      if(!artist)continue;
      const title=(prefix?parts.slice(n):parts.slice(0,-n)).join(' ');
      return {title,artist,terms:[...new Set([q,title+' '+artist,title])]};
    }
  }
}
// Accept a new artist outside the local catalogue only when both fields match
// the entire query. Keep alternate recordings available in manual search.
function popResults(q,rows,chart) {
  const key=squash(q);
  const selected=rows.filter(r=>{
    if(!r.artistName || !r.trackName || versionTag(r.trackName) || edition(r.trackName))return false;
    const pair=popNames(r.trackName).some(t=>popNames(r.artistName).some(a=>
      squash(t+a)===key || squash(a+t)===key));
    const local=chart && [chart.title,chart.kt].filter(Boolean).some(t=>sameSong(r,t)) &&
      sameSinger(r,[chart.artist,chart.ka].filter(Boolean));
    return (pair || local) && (chart || lyricLang(r)==='ko' || popArtists.has(squash(r.artistName)));
  });
  if(!selected.length)return;
  const parsed=popTerms(q);
  const artistKeys=[parsed?.artist,parsed?.ka].filter(Boolean).map(squash);
  // Prefer matching cuts over isolated clips or music videos.
  const scores=new Map();
  for(const r of selected){
    const artist=popNames(r.artistName).some(a=>artistKeys.includes(squash(a)));
    const votes=r.duration>=30 ? selected.filter(x=>x.syncedLyrics &&
      !versionTag(x.albumName) && Math.abs(x.duration-r.duration)<=2).length : 0;
    const score=(artist?6:0)+(r.syncedLyrics?16:0)+(lyricLang(r)==='ko'?5:0)
      + Math.min(5,votes)+(popNames(r.trackName).length>1?1:0)
      - (versionTag(r.albumName)?32:0) - (r.duration && r.duration<30?10:0);
    scores.set(r,score);
  }
  selected.sort((a,b)=>scores.get(b)-scores.get(a));
  return [...selected,...rows.filter(r=>!selected.includes(r))];
}
function searchTerms(q, local) {
  const tagged=q.match(/^(.+[）)])(?:\s+(.+))?$/);
  if (tagged && chorusHint(tagged[1])) return {title:tagged[1],artist:tagged[2]||'',terms:[q,tagged[1]]};
  const label = songLabel(q);
  if (label.title !== q) {
    const title = cleanT(label.title);
    return {title,artist:label.artist,terms:[...new Set([title,simplified(title),traditional(title)])]};
  }
  if (bilingualTitle(q)) return {title:q,artist:'',terms:[q,...Object.values(bilingualTitle(q))]};
  const text = cleanT(q), latin = squash(text), artistOnly = alias(text);
  const pinyin = local.find(e => e.full && e.full === latin);
  // Check both word orders before falling back to the longest Chinese run.
  const parts = text.split(/\s+/);
  const split = parts.slice(0,6).findIndex((_,i) => {
    if (!i || artistOnly) return false;
    const prefix = parts.slice(0,i).join(' '), key = singerKey(prefix);
    return alias(prefix) || localIdx.some(e => e.artistKey === key);
  });
  if (!zhPart(text) && !edition(q) && parts.length>=2) {
    for (let i=Math.max(1,parts.length-4);i<parts.length;i++) {
      const suffix=parts.slice(i).join(' ');
      if (alias(suffix) || localIdx.some(e=>e.artistKey===singerKey(suffix))) {
        const title=parts.slice(0,i).join(' ');
        return {title,artist:suffix,terms:[q,title]};
      }
    }
  }
  const part = zhPart(text);
  const exact = local.find(e => e.tt === latin);
  const title = exact?.title || (split > 0 ? parts.slice(split).join(' ') : pinyin?.title || part || text);
  const artist = exact ? '' : split > 0 ? parts.slice(0,split).join(' ') : part ? text.replace(part,' ').trim() : '';
  const terms = [q];
  if (latin==='chasingthelight') terms.push('飛蛾與蝴蝶');
  if (artistOnly) terms.push(artistOnly);
  if (artist) terms.push(title+' '+(alias(artist)||artist));
  if (!artistOnly) terms.push(title);
  for (const term of [...terms]) terms.push(simplified(term),traditional(term));
  return {title,artist,terms:[...new Set(terms.filter(Boolean))]};
}
async function doSearch(q) {
  const seq = cancelSearch(), query = makeSearch();
  q = q.trim(); if (!q) return;
  const local = lastSugg = matchLocal(q);
  const sugg = local.length ? '<div class="sec">Suggestions</div>' + local.map(suggRow).join('') : '';
  const message = m => { if (seq === searchSeq) $('#results').innerHTML = sugg+'<p class="msg">'+esc(m)+'</p>'; };
  message('Searching lyrics…');
  const pop=local.some(e=>e.tt===squash(q)) ? null : popTerms(q);
  const {title,artist,terms} = pop || searchTerms(q,local);
  const ini = squash(q), version = versionTag(q);
  const names = artist ? [artist] : [q];
  try {
    const pool = new Map();
    if (!pop && canLocalize(title,artist)) {
      const meta=await localTitle(title,artist);
      query.check();
      if (meta) {
        const translated=await localizedResults(meta,title,artist,query);
        query.check();
        if (translated.length) {
          renderResults(translated,q);
          return;
        }
      }
    }
    for (const term of terms) {
      try { for (const r of await query(term)) pool.set(r.id,r); }
      catch (err) { query.check(); if (!pool.size) throw err; break; }
      if(!version && !edition(q) && !zhPart(q) && !query.failed()) {
        const hits=popResults(q,[...pool.values()],pop?.kt ? pop : null);
        if(hits?.[0].syncedLyrics) {
          renderResults(hits,q);
          return;
        }
      }
      if ([...pool.values()].some(r => sameSong(r,title) && (!artist || sameSinger(r,names))
        && (!version || versionTag(r.trackName+' '+(r.albumName || '')) === version))) break;
      if (pool.size && !artist && !version && title === q) break;
      if (pool.size) {
        renderResults(orderMatches([...pool.values()],title,names,null,version),q);
        if (sugg) $('#results').insertAdjacentHTML('afterbegin',sugg);
      }
    }
    if (seq !== searchSeq) return;
    const credit=[...pool.values()].some(r=>sameSong(r,title) && sameSinger(r,names))
      ? null : await artistCredit(title,artist);
    query.check();
    if(credit) {
      names.push(credit.zh);
      if(![...pool.values()].some(r=>sameSinger(r,names) && sameSong(r,title)))
        for(const r of await query(title+' '+credit.zh))pool.set(r.id,r);
    }
    if (!local.some(e=>e.artistKey===singerKey(q))) {
      if (!edition(q) && (!version || version==="Live")) await regionalRetry(pool,version ? q : title,artist,query);
      await supplement(pool,version || edition(q) ? q : title,credit?.zh || artist,names,query,message);
      if (seq !== searchSeq) return;
    }
    let list = orderMatches([...pool.values()],title,names,null,version);
    if(!credit && !local.length)list=await suggestSinger(title,artist,list,query,message);
    if (!local.length || chorusHint(title)) {
      list=await recoverTitle(title,artist,list,query,message);
      query.check();
    }
    if (!list.length && !local.length && !list.hint) {
      if (query.failed()) throw Error('Lyrics providers unavailable');
      if (/^[a-z]{2,10}$/.test(ini) && !/\s/.test(q) && !alias(q)) {
        message('Checking pinyin initials…');
        const guesses = await aiInitials(ini);
        if (seq !== searchSeq) return;
        if (guesses?.length) {
          lastSugg = guesses;
          $('#results').innerHTML = '<div class="sec">Pinyin suggestions</div>'+guesses.map(suggRow).join('');
          return;
        }
      }
      list = await findVariants(title,artist,message,query);
    }
    if (seq !== searchSeq) return;
    if(artist && !local.length) list=await lastResort(list,title,names,credit?.duration,query,message);
    if(seq!==searchSeq)return;
    if (list.hint || list.length || !local.length) renderResults(list,q);
    else $('#results').innerHTML = '';
    if (sugg) $('#results').insertAdjacentHTML('afterbegin',sugg);
  } catch (err) {
    log('search error',err);
    message('Couldn’t reach the lyrics server. Check your connection and try again.');
  }
}


/* ---------- duet voices: 男 / 女 / 合 markers ---------- */
const VOICES = { m: { tag: '男', label: 'Him' }, f: { tag: '女', label: 'Her' }, b: { tag: '合', label: 'Both' } };
const INTERJ = /^(啊|阿|哦|喔|噢|呀|哎|唉|嗯|嘿|哟|喲|oh|ah|ooh|woo|yeah|wo|whoa|la)$/i;
const CREDIT = /^(作词|作曲|编曲|词|曲|制作人?|监制|演唱|原唱|混音|和声|录音|母带|出品|发行|吉他|贝斯|鼓|弦乐|配唱|统筹|OP|SP|ISRC|Lyrics?|Lyricist|Composer|Arranger|Producer|Written by|Music by)\s*[:：]/i;
const voiceOf = w => {
  w = w.trim().toLowerCase();
  if (/^(合|合唱|男女|齐|一起|both|all|duet|d|together|m\s*[&+/]\s*f|f\s*[&+/]\s*m)$/.test(w)) return 'b';
  if (/^(男|男声|男生|m|male|man|him|he)$/.test(w)) return 'm';
  if (/^(女|女声|女生|f|female|woman|her|she)$/.test(w)) return 'f';
  return null;
};
// Bare markers with no colon ("男 明年…", "女记得…") only count when the song uses them on several lines.
const BARE = /^\s*(男女|合唱|男|女|合)(?![人孩生子儿士朋性友声适作理照影法])\s*/;
function bareMarkers(lines) {
  const c = { m: 0, f: 0, b: 0 };
  for (const l of lines) { const m = l.text.match(BARE); if (m) c[voiceOf(m[1])]++; }
  return (c.m && c.f) || c.m + c.f + c.b >= 3;
}
function splitVoice(text, names, bare) {
  if (bare) { const m = text.match(BARE); if (m && m[0].length < text.length) return { v: voiceOf(m[1]), text: text.slice(m[0].length) }; }
  // "(男) ..."  "【女】..."  "男：..."  "合 : ..."  "周杰伦：..."
  let m = text.match(/^\s*[(（\[【]\s*([^)）\]】]{1,8})\s*[)）\]】]\s*[:：]?\s*/);
  if (m && voiceOf(m[1])) return { v: voiceOf(m[1]), text: text.slice(m[0].length) };
  m = text.match(/^\s*([^:：\s]{1,10}(?:\s[^:：\s]{1,10})?)\s*[:：]\s*/);
  if (m) {
    const v = voiceOf(m[1]); if (v) return { v, text: text.slice(m[0].length) };
    if (m[0].length < text.length && !/\d/.test(m[1])) {             // a singer's name: 1st name = blue, 2nd = pink, more = green
      if (!(m[1] in names)) { const n = Object.keys(names).length; names[m[1]] = n === 0 ? 'm' : n === 1 ? 'f' : 'b'; }
      return { v: names[m[1]], name: m[1], text: text.slice(m[0].length) };
    }
  }
  return null;
}

/* ---------- Cantonese (jyutping), loaded only when a song is switched to it ---------- */
let jpLoading = null;
function loadJyutping() {
  if (window.ToJyutping) return Promise.resolve();
  return jpLoading ||= new Promise((ok, bad) => { const sc = document.createElement('script'); sc.src = 'vendor/to-jyutping.js'; sc.onload = ok; sc.onerror = bad; document.head.appendChild(sc); });
}
const VERSION_RX = [[/伴奏|instrumental|karaoke|ktv|off ?vocal/i, 'Instrumental'], [/\blive\b|現場|现场|演唱會|演唱会|concert|แสดงสด|라이브|콘서트/i, 'Live'], [/remix|\bmix\b|\bDJ\b/i, 'Remix'], [/acoustic|不插電|不插电|unplugged/i, 'Acoustic'], [/\bcover\b|翻唱/i, 'Cover'], [/remaster/i,'Remastered']];
const versionTag = t => { for (const [rx, name] of VERSION_RX) if (rx.test(t || '')) return name; return ''; };
const DUET_RX = /^(?:\[[^\]]*\])+\s*[(（【\[]?\s*(?:男|女|合|M|F)\s*[)）】\]]?\s*[:： ]/m;
const tagCls = t => /^(Word synced|Synced)$/.test(t) ? ' t-sync' : /^(Lyrics only|Estimated)$/.test(t) ? ' t-manual' : '';
const tagHtml = list => list.filter(Boolean).map(t => '<span class="tag' + tagCls(t) + '">' + esc(t) + '</span>').join(' ');

/* ---------- load a song ---------- */
function keyOf(r) { return r.sourceUrl ? r.id : 'l' + r.id; }
function cacheSong(rec) { store.set('song.' + rec.key, rec); }
function rememberHistory(rec, lang) {
  localIdx = null;
  const h = store.get('hist', []).filter(x => x.key !== rec.key);
  h.unshift({ lang, key: rec.key, title: rec.title, artist: rec.artist, album:rec.album, dur:rec.dur }); store.set('hist', h.slice(0, 40));
  const keep = new Set(h.slice(0, 40).map(x => x.key));
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('pk.song.') && !keep.has(k.slice(8))) localStorage.removeItem(k); } } catch (e) {}
}
function recordFromTrack(r) {
  const title=bilingualTitle(r.trackName);
  const local=title && lyricLang(r)==='zh' && !versionTag(r.trackName) && !edition(r.trackName);
  return { key:keyOf(r), creditArt:r.creditArt, title:local ? title.chinese : r.trackName, englishTitle:r.englishTitle || (local ? title.latin : ''), artist:r.artistName, album:r.albumName, dur:r.duration || 0,
    lrc:r.syncedLyrics || r.plainLyrics || '', sourceUrl:r.sourceUrl };
}
// Untimed tracks have no audio clock. Start from the listener's tap, using the
// recording length when known and a syllable-based estimate when offline.
function estimateLines(s, duration) {
  const lines = s.lines, count = lines.length;
  const labels = lines.map(l => l.text.replace(/[\s\p{P}]/gu,''));
  const weights = lines.map(l => {
    if (l.credit) return 0.35;
    const syllables = l.u.reduce((n,u) => n + (u.zh ? 1 : Math.max(1,(u.h.match(/[aeiouy]+/gi)||[]).length)),0);
    // Short phrases often contain held notes. Long phrases tend to be faster.
    return 1.1 + Math.pow(Math.max(1,syllables),0.72);
  });
  const total = weights.reduce((a,b)=>a+b,0);
  // A long return to an earlier verse near the middle often follows a break.
  // Count runs, not individual recurring lines or adjacent chorus repeats.
  let reprise = -1, best = 0;
  for (let i=Math.ceil(count*0.31); i<count*0.69; i++) {
    for (let j=0; j<=i-6; j++) {
      if (!labels[i] || labels[i]!==labels[j] || (j && labels[i-1]===labels[j-1])) continue;
      let n=1;
      while (i+n<count && j+n<i && labels[i+n]===labels[j+n]) n++;
      const score = Math.min(10,n)-Math.abs(i/count-0.5)*10;
      if (n>=4 && score>best) { best=score; reprise=i; }
    }
  }
  const plausible = Number.isFinite(duration) && duration>=count*0.85 && duration<=count*22 && duration<1800;
  s.dur = plausible ? duration : Math.round(total*0.86);
  const intro = Math.min(22, s.dur*0.075), outro = Math.min(19,s.dur*0.065);
  const gap = reprise<0 ? 0 : Math.min(20,s.dur*0.065);
  const unit = (s.dur-intro-outro-gap)/total;
  let t = intro;
  lines.forEach((l,i)=>{
    if (i===reprise) t+=gap;
    l.t = t;
    t+=weights[i]*unit;
    l.end = t-Math.min(0.15,weights[i]*unit*0.1);
  });
}

// Never let a late catalogue response jump to a different lyric or another song.
async function refineEstimate(s,rec) {
  const meta = await itunesFind(s.title,s.artist);
  if (s!==song || !meta?.duration || ended) return;
  const time = now(), i = cur, l = s.lines[i];
  const span = () => (s.lines[i+1]?.t ?? s.dur)-l.t;
  const fraction = l ? Math.max(0,Math.min(0.999,(time+offset()-l.t)/span())) : 0;
  estimateLines(s,meta.duration);
  if (s.dur!==meta.duration) return;
  s.record = {...rec,dur:s.dur};
  cacheSong(s.record);
  $('#tEnd').textContent=fmt(s.dur);
  if (mode==='run') {
    setTime(l ? l.t+fraction*span()-offset() : Math.min(time,s.lines[0].t));
    if (s.anchor) s.anchor.clock += now()-time;
  }
}

// A second deliberate tap, several lines later, measures the singer's pace.
// Ignore skips, seeks and short intervals, and never adjust real LRC timestamps.
function calibrate(s,i,time) {
  const prev=s.anchor;
  if (prev && i-prev.i>=3) {
    const expected=s.lines[i].t-s.lines[prev.i].t;
    const elapsed=(time-prev.clock)/s.speed;
    const ratio=expected/elapsed;
    if (elapsed>=8 && ratio>=0.72 && ratio<=1.38) {
      s.speed=0.25*s.speed+0.75*ratio;
    }
  }
  s.anchor={i,clock:s.lines[i].t-offset()};
}

let thaiReader=null, jaReader=null, jaPending=null, openSequence=0;
function loadJapanese(){
  return jaPending ??= import('./japanese.js?v='+VERSION).then(m=>m.load(VERSION)).catch(()=>{jaPending=null;return null;});
}
function prepareSweep(song) {
  const lang=song.lang;
  // How fast this song is sung: from lines sung back-to-back, seconds per syllable (30th percentile = the
  // brisk lines). A line's sweep then lasts as long as its syllables need, not until the next line starts,
  // so a quick line followed by a pause no longer crawls.
  const per = song.lines.map((l, i) => { const nx = song.lines[i + 1], n = lang==='ja'?l.u.reduce((a,u)=>a+(u.weight||1),0):l.u.length; return (!l.credit && nx && n >= 4 && nx.t - l.t < 8) ? (nx.t - l.t) / n : null; }).filter(Boolean).sort((a, b) => a - b);
  song.rate = Math.min(0.8, Math.max(0.18, per.length ? per[Math.floor(per.length * 0.3)] : 0.42));
  song.lines.forEach((l, i) => {
    const nx = song.lines[i + 1], gap = nx ? nx.t - l.t : 6;
    // Sung straight into the next line: fill the whole gap (held notes, a long 啊… at the start).
    // Followed by a pause: sweep at the song's pace, then wait.
    const need = (lang==='ja'?l.u.reduce((a,u)=>a+(u.weight||1),0):l.u.length) * song.rate * 1.15 + 0.3;
    if (!song.estimated) l.end = l.words ? Math.max(l.t + 0.3, l.u.at(-1).tm[1]) : l.t + Math.max(0.6, gap < need * 1.8 ? gap - 0.15 : Math.min(need, 7));
    // Uneven sweep: interjections (啊, 哦, oh…) and the last syllable are usually held longer.
    l.w = l.u.map((u, k) => (u.weight || (INTERJ.test(u.h) ? 3 : 1)) * (k === l.u.length - 1 ? 1.6 : 1));
    l.cum = []; l.W = l.w.reduce((a, w, k) => (l.cum[k] = a, a + w), 0);
  });
  // Lines that start after a pause (intro, instrumental, long breath) get a 3-2-1 dot countdown.
  song.lines.forEach((l, i) => { const p = song.lines[i - 1]; l.lead = song.timed && !song.estimated && !l.credit && (!p || p.credit ? (l.t >= 2.5) : (l.t - p.end >= 3.5)); });
}
function addRomaji(s,reader) {
  if(song!==s || s.lang!=='ja')return;
  if(!reader){toast('Romaji unavailable. Showing original lyrics.');return;}
  jaReader=reader;
  const ov=store.get(ovKeyFor(s.key),{});
  s.lines.forEach((l,i)=>{
    if(l.credit)return;
    l.u=reader.pieces(l.text,l.jaTiming);
    l.u.forEach((u,j)=>{const p=ov[i+':'+j];if(p){u.p=p;u.fix=true;}});
    l.words=l.u.length>0 && l.u.every(u=>u.tm);
  });
  s.wordSync=s.lines.some(l=>l.words);
  prepareSweep(s);
  s.tags=s.tags.map(t=>t==='Japanese'?LANG_TAG.ja:t);
  for(const tag of $('#sG').children)if(tag.textContent==='Japanese')tag.textContent=LANG_TAG.ja;
  setLine($('#sP'),esc(titleReading(s.title,'ja')));
  // Repaint in place. Keep the running clock, active line, manual timing and overlay.
  renderStage();
  applyOverlay(s);
  go(cur);
  if(cur<0 && follow)scrollToLine(0,true);
}
async function loadThai(){
  let timer;
  try {
    return await Promise.race([
      import('./thai.js?v='+VERSION),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),5000);})
    ]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}
function openRecord(rec, alts, plainReading=false, preferJapanese=false) {
  if(pendingRelease && song?.key!==rec.key && switchRelease({rec,alts}))return;
  const opening=++openSequence, seq=searchSeq;
  const lang = detectLang(rec.lrc.replace(/\[[^\]]*\]|<[^>]*>/g, ''));
  if(lang==='ja' && !jaReader && !plainReading) {
    const pending=loadJapanese();
    let timer;
    return Promise.race([pending,new Promise(done=>{timer=setTimeout(()=>done(null),350);})]).then(reader=>{
      clearTimeout(timer);
      if(opening!==openSequence || seq!==searchSeq) return;
      jaReader=reader;
      openRecord(rec,alts,!reader);
      if(!reader){
        const active=song;
        return pending.then(r=>{if(active && active.record===rec)addRomaji(active,r);});
      }
    });
  }
  if(lang==='th' && !thaiReader && !plainReading) {
    return loadThai().then(reader=>{
      if(opening!==openSequence || seq!==searchSeq) return;
      thaiReader=reader;
      openRecord(rec,alts,!reader);
      if(!reader) toast('Thai readings unavailable. Showing original lyrics.');
    });
  }
  log('open', rec.key, rec.title, rec.artist);
  cacheSong(rec); rememberHistory(rec,lang);
  yueOn = lang === 'zh' && store.get('yue.' + rec.key, false);
  if (yueOn && !window.ToJyutping) { return loadJyutping().then(() => openRecord(rec, alts)).catch(() => { toast('Cantonese readings failed to load'); store.set('yue.' + rec.key, false); openRecord(rec, alts); }); }
  const converted = lang === 'zh' ? simp(rec.lrc) : rec.lrc;
  const parsed = parseLRC(converted);
  const ov = store.get(ovKeyFor(rec.key), {});
  song = { ...rec, lang, yue: yueOn, toSimp: converted !== rec.lrc, timed: parsed.timed, alts: alts || null };
  const names = {}; let voice = null; const bare = bareMarkers(parsed.lines);
  song.lines = parsed.lines.map((l, i) => {
    let text = l.text, credit = false, ct = l.ct;
    if (CREDIT.test(text)) credit = true;
    else { const sv = splitVoice(text, names, bare); if (sv) { voice = sv.v; if (ct) ct = ct.slice([...text].length - [...sv.text].length); text = sv.text; } }
    const zhLine = lang === 'zh' && [...text].some(isZh);
    const u = credit ? [] : zhLine ? toUnits(text, ct) : toWords(text, ct, lang); u.forEach((x, j) => { const o = ov[i + ':' + j]; if (o) { x.p = o; x.fix = true; } });
    const timedWords = u.length > 0 && u.every(x => x.tm);
    return { t: l.t, text, u, credit, jaTiming:lang==='ja'||lang==='th' ? ct : null, v: credit ? null : voice, words: timedWords };
  });
  song.record = rec;
  song.canEstimate = !!rec.sourceUrl && !parsed.timed && song.lines.length>=2;
  song.estimated = song.canEstimate && !prefersManual(song.key);
  song.speed = 1;
  if (song.estimated) {
    song.timed = true;
    estimateLines(song,rec.dur);
    if (!rec.dur) refineEstimate(song,rec).catch(e=>log('Duration unavailable',e.name));
  }
  song.wordSync = song.lines.some(l => l.words);
  song.duet = song.lines.some(l => l.v);
  song.names = Object.fromEntries(Object.entries(names).map(([n, v]) => [v, n]));
  song.lines.forEach((l, i) => { const p = song.lines[i - 1]; l.turn = !!l.v && (!p || p.v !== l.v || p.credit); });
  log('voices', song.duet ? JSON.stringify(names) || 'markers' : 'none');
  prepareSweep(song);
  log('rate', song.rate.toFixed(2), 's/syllable');
  if (song.timed && !song.dur) song.dur = song.lines.at(-1).t + 10;
  setLine($('#sT'), esc((lang==='ja'?song.title:simp(song.title)) || 'Lyrics'));
  const syncTag = song.estimated ? 'Estimated' : !song.timed ? 'Lyrics only' : song.wordSync ? 'Word synced' : 'Synced';
  setLine($('#sA'), esc(lang==='ja'?song.artist:artistLine(song.artist)));
  song.provider = providerName(song.key);
  const tags = [syncTag, song.provider, lang === 'zh' ? (song.yue ? 'Cantonese' : '') : plainReading ? (lang==='ja'?'Japanese':'Thai') : LANG_TAG[lang], song.duet ? 'Duet' : '', versionTag(song.title + ' ' + (song.album || '')), song.toSimp ? '繁→简' : ''];
  if (edition(song.title)) tags.push(edition(song.title));
  restoreEntries(song);
  const other=alternateLanguage(song);
  showEdition(song,other);
  song.tags = tags;
  $('#sG').innerHTML = tags.filter(Boolean).map(t => '<span class="' + tagCls(t).trim() + '">' + esc(t) + '</span>').join('');
  setLine($('#sP'), esc(titleReading(song.title, lang)));
  songCover($('#sArt'),song);
  showSingerZh(song);
  if (lang==='zh' && !song.englishTitle && canLocalize(song.title,song.artist)) localizeOpenSong(song);
  $('#tEnd').textContent = song.timed ? fmt(song.dur) : '—';
  $('#seek').disabled = !song.timed;
  renderStage();
  cur = -1; lastPrep = -1; ended = false; follow = true;
  // a new song always opens at its first line, clock at 0:00
  $('#toast').classList.remove('show'); $('#stage').scrollTop = 0; $('#tNow').textContent = '0:00'; $('#seek').value = 0; setPaused(false); $('#bBack').classList.remove('show');
  requestAnimationFrame(() => scrollToLine(0, true));
  if (song.timed) { mode = 'wait'; running = false; base = 0; banner('wait'); }
  else { mode = 'tap'; running = false; go(0); fillLine(0); banner(''); }
  $('#tapL').textContent = song.timed ? 'Tap' : 'Next';
  $('#tapH').textContent = song.estimated ? 'Tap once as singing starts' : song.timed ? 'Tap when the next line starts' : 'Show the next line';
  $('#bTap').setAttribute('aria-label',$('#tapH').textContent);
  applyPrefs();
  show('sing'); renderLists();
  const opened=song;
  japaneseEdition(opened,preferJapanese).catch(()=>{}).then(()=>findEdition(opened)).catch(()=>{});
  if(prefs.translations)updateCaptions(song);
  if (!song.lines.length) banner('This entry has no lyric lines.');
}

/* ---------- stage ---------- */
function renderStage() {
  const tag = l => { if (!l.turn) return ''; const n = song.names && song.names[l.v]; return '<span class="vt">' + esc(VOICES[l.v].tag) + ' ' + esc(n || VOICES[l.v].label) + '</span>'; };
  $('#stage').innerHTML = song.lines.map((l, i) => l.credit ? '<div class="ln credit" data-i="' + i + '">' + esc(l.text) + '</div>' : '<div class="ln' + (l.v ? ' v-' + l.v : '') + '" data-i="' + i + '">' + (l.lead ? '<span class="cd" aria-hidden="true"><i></i><i></i><i></i></span>' : '') + tag(l) + l.u.map((u, j) =>
    (u.zh || u.ja || u.ko || u.th || u.vi ? '<span class="u' + (u.fix ? ' fix' : '') + (u.ja ? ' ja' : u.vi ? ' vi' : u.ko ? ' ko' : u.th ? ' th' : '') + '" data-j="' + j + '"><b>' + esc(u.p) + '</b><i>' + esc(u.h) + '</i></span>'
          : '<span class="u x' + (u.tx ? ' tx' : '') + '" data-j="' + j + '">' + (u.tx ? '' : '<b>\u00a0</b>') + '<i>' + esc(u.h) + '</i></span>')).join('') + '</div>').join('');
  applyPrefs();
}
function applyPrefs() {
  tapSize();
  const st = $('#stage');
  st.classList.toggle('vi-off',!prefs.vi);
  st.classList.remove('m-py', 'm-both'); st.classList.add(prefs.mode); st.classList.toggle('wait', mode === 'wait');
  document.documentElement.style.setProperty('--fs', prefs.size + 'px');
  document.documentElement.style.colorScheme = prefs.skin;
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = prefs.skin === 'light' ? '#fbf6f1' : '#140d1c';
  $('#size').value = prefs.size; $('#sizeV').textContent = prefs.size; $('#size').style.setProperty('--p', (prefs.size - 24) / 36 * 100 + '%');
  for (const b of document.querySelectorAll('#segMode button')) b.setAttribute('aria-pressed', b.dataset.v === prefs.mode);
  for (const b of document.querySelectorAll('#segHl button')) b.setAttribute('aria-pressed', b.dataset.v === prefs.hl);
  for (const b of document.querySelectorAll('#segScript button')) b.setAttribute('aria-pressed', b.dataset.v === prefs.script);
  for(const b of document.querySelectorAll('#segVi button'))b.setAttribute('aria-pressed',(b.dataset.v==='on')===prefs.vi);
  for (const b of document.querySelectorAll('#segTranslations button')) b.setAttribute('aria-pressed', (b.dataset.v==='on')===prefs.translations);
  for (const b of document.querySelectorAll('#segSkin button')) b.setAttribute('aria-pressed', b.dataset.v === prefs.skin);
}
function go(i) {
  for (const el of $('#stage').children) {
    const k = +el.dataset.i;
    const L = song.lines[k];
    el.className = 'ln' + (L.credit ? ' credit' : '') + (L.v ? ' v-' + L.v : '') + (k === i ? ' now' : k === i + 1 ? ' next' : k < i ? ' past' : '');
    if (k !== i) for (const s of el.querySelectorAll('.u')) s.style.removeProperty('--p');
  }
  cur = i; if (follow) scrollToLine(i);
}
function fillLine(i) { const el = $('#stage').children[i]; if (el) for (const s of el.querySelectorAll('.u')) s.style.setProperty('--p', '100%'); }
function scrollToLine(i, instant) {
  const el = $('#stage').children[i]; if (!el) return; const st = $('#stage');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Current line sits in the upper part of the screen, so the next line is visible below it;
  // long (wrapping) lines go higher still so the whole line and what follows fit.
  const H = st.clientHeight, long = el.offsetHeight > H * 0.22;
  st.scrollTo({ top: el.offsetTop - Math.max(56, H * (long ? 0.12 : 0.24)), behavior: instant || reduce ? 'auto' : 'smooth' });
}
let lastBanner = null;
function banner(what) {
  if (what === lastBanner) return; lastBanner = what; const b = $('#banner');
  if (what === 'wait') what = '';
  b.className = 'banner'; b.innerHTML = what || '';
}
const now = () => running ? base + (performance.now() - t0) / 1000 * (song?.speed || 1) : base;
function setTime(t) { base = t; t0 = performance.now(); }
function startAt(t) {
  if (song.estimated && mode!=='run') {
    $('#tapH').textContent='Tap for next line';
    $('#bTap').setAttribute('aria-label',$('#tapH').textContent);
  }
  setTime(t); running = true; setPaused(false); ended = false; mode = 'run'; banner(''); applyPrefs(); follow = true; $('#bBack').classList.remove('show'); }
const ovKeyFor = k => 'ov.' + k + (yueOn ? '.yue' : '');
const offKey = () => 'off.' + song.key;
const offset = () => song ? store.get(offKey(), 0) : 0;

function tick() {
  if (song && song.timed && mode === 'run') {
    let t = now();
    if (t > song.dur && !ended) { ended = true; running = false; base = song.dur; banner('Song finished · tap <b>Next song</b> to listen again'); log('ended'); }
    t = Math.min(t, song.dur);
    const tt = t + offset();
    let i = -1; for (let k = 0; k < song.lines.length; k++) { if (song.lines[k].t <= tt) i = k; else break; }
    if (i !== cur) go(i);
    const l = song.lines[i], el = $('#stage').children[i];
    if (l && el) {
      const f = Math.min(1, Math.max(0, (tt - l.t) / (l.end - l.t))), n = l.u.length;
      el.querySelectorAll('.u').forEach((s, k) => {
        const tm = l.words && l.u[k].tm;   // word-timed: follow the real rhythm (held notes, fast runs)
        const p = prefs.hl === 'line' ? 1 : tm ? (tt - tm[0]) / Math.max(0.05, tm[1] - tm[0]) : l.W ? (f * l.W - l.cum[k]) / l.w[k] : f * n - k;
        s.style.setProperty('--p', Math.min(1, Math.max(0, p)) * 100 + '%');
      });
    }
    const nx = song.lines[i + 1];
    // countdown: from 3s before a line that follows a pause, scroll to it early and fade the dots 3 → 2 → 1
    const left = nx ? nx.t - tt : 0;
    const prepI = nx && nx.lead && left > 0 && left <= 3.2 && (i < 0 || tt > l.end) ? i + 1 : -1;
    if (prepI !== lastPrep) {
      const old = lastPrep >= 0 && $('#stage').children[lastPrep]; if (old) old.classList.remove('prep');
      lastPrep = prepI;
      if (prepI >= 0) { $('#stage').children[prepI].classList.add('prep'); if (i >= 0) $('#stage').children[i].classList.add('done'); if (follow) scrollToLine(prepI); }
    }
    if (prepI >= 0) $('#stage').children[prepI].dataset.n = Math.min(3, Math.ceil(left));
    if (!ended) {
      const nv = nx && nx.v, turnSoon = nv && (!l || l.v !== nv) && nx.t - tt <= 5;
      const who = nv ? '<b class="c-' + nv + '">' + esc(VOICES[nv].tag + ' ' + ((song.names && song.names[nv]) || VOICES[nv].label)) + '</b>' : '';
      if (paused) banner('Paused · tap <b>▶</b> to carry on');
      else if (nx && (i < 0 || tt > l.end) && nx.t - tt > 0.3) banner(song.estimated ? 'Estimated pause · tap a line to resume early' : (i < 0 ? 'Intro' : 'Instrumental') + ' · ' + (who ? who + ' in ' : 'next line in ') + '<b>' + Math.ceil(nx.t - tt) + 's</b>');
      else if (turnSoon) banner(who + ' next' + (nx.t - tt > 1 ? ' · <b>' + Math.ceil(nx.t - tt) + 's</b>' : ''));
      else banner('');
    }
    $('#tNow').textContent = fmt(t); if (!seeking) $('#seek').value = song.dur ? t / song.dur * 1000 : 0;
  }
  if (!follow && performance.now() > followT) { follow = true; $('#bBack').classList.remove('show'); if (cur >= 0) scrollToLine(cur); }
  requestAnimationFrame(tick);
}
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }

/* ---------- pause ---------- */
function setPaused(p) {
  paused = p; const b = $('#bPause'); if (!b) return;
  b.classList.toggle('on', p); b.setAttribute('aria-label', p ? 'Carry on' : 'Pause');
  b.innerHTML = p ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>';
}
$('#bPause').onclick = () => {
  if (!song || !song.timed || mode !== 'run' || ended) return;
  if (!paused) { base = now(); running = false; setPaused(true); lastBanner = null; log('paused at', base.toFixed(1)); }
  else { t0 = performance.now(); running = true; setPaused(false); lastBanner = null; log('resumed at', base.toFixed(1)); }
};

/* ---------- sync controls ---------- */
// Offset is stored per song and added to the clock when finding lines; nudge changes it.
function nudge(d) {
  if (!song || !song.timed) return;
  const v = Math.round((offset() + d) * 10) / 10; store.set(offKey(), v);
  toast('Lyrics ' + (v > 0 ? '+' : '') + v.toFixed(1) + ' s'); $('#offV').textContent = v.toFixed(1) + ' s'; log('offset', v);
}
$('#bBehind').onclick = () => nudge(0.5);
$('#bAhead').onclick = () => nudge(-0.5);
function syncToLine(i) {
  const l = song.lines[i]; if (!l) return;
  if (!song.timed) { go(i); fillLine(i); return; }
  if (song.estimated) {
    calibrate(song,i,now());
    startAt(l.t-offset());
    go(i);
    toast('Tap any line to adjust · Manual in Settings');
    return;
  }
  startAt(l.t - offset() + 0.25); go(i); toast('Synced to line ' + (i + 1)); log('sync to line', i, l.t);
}
$('#bTap').onclick = () => {
  if (!song) return;
  if (!song.timed) { if (cur < song.lines.length - 1) { go(cur + 1); fillLine(cur); } return; }
  if (mode !== 'run') { syncToLine(0); return; }
  syncToLine(cur + 1);
};

// tap a line = "this one is being sung now"; press-and-hold a syllable = fix its reading
let holdT = null, held = false;
$('#stage').addEventListener('pointerdown', e => {
  const u = e.target.closest('.u'); held = false; if (!u || u.classList.contains('x') || u.classList.contains('th')) return;
  holdT = setTimeout(() => { held = true; openReading(u); }, 450);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => $('#stage').addEventListener(ev, () => clearTimeout(holdT)));
$('#stage').addEventListener('click', e => {
  if (held) { held = false; return; }
  const ln = e.target.closest('.ln'); if (!ln || !song) return;
  syncToLine(+ln.dataset.i);
});
$('#stage').addEventListener('contextmenu', e => e.preventDefault());
function openReading(u) {
  clearTimeout(holdT);
  const i = +u.parentElement.dataset.i, j = +u.dataset.j, unit = song.lines[i].u[j];
  const a = readings(unit.h);
  if (a.length < 2) { toast(unit.h + ' has one reading: ' + unit.p); return; }
  $('#popH').textContent = unit.h;
  $('#popC').innerHTML = a.map(p => '<button aria-pressed="' + (p === unit.p) + '">' + esc(p) + '</button>').join('');
  const pop = $('#pop'), r = u.getBoundingClientRect(); pop.classList.add('show');
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + 'px';
  pop.style.top = Math.min(innerHeight - pop.offsetHeight - 8, r.bottom + 8) + 'px';
  $('#popC').onclick = ev => {
    const b = ev.target.closest('button'); if (!b) return;
    unit.p = b.textContent; unit.fix = true;
    const ov = store.get(ovKeyFor(song.key), {}); ov[i + ':' + j] = unit.p; store.set(ovKeyFor(song.key), ov);
    u.querySelector('b').textContent = unit.p; u.classList.add('fix'); pop.classList.remove('show');
    toast('Saved ' + unit.h + ' → ' + unit.p); log('override', song.key, i, j, unit.p);
  };
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#pop')) $('#pop').classList.remove('show'); });

// seek + manual scroll
const seek = $('#seek');
seek.oninput = () => { if (!song) return; song.anchor=null; seeking = true; startAt(seek.value / 1000 * song.dur); $('#tNow').textContent = fmt(now()); };
seek.onchange = () => { seeking = false; };
const pauseFollow = () => { if (!song || mode !== 'run') return; follow = false; followT = performance.now() + 5000; $('#bBack').classList.add('show'); };
$('#stage').addEventListener('wheel', pauseFollow, { passive: true });
$('#stage').addEventListener('touchmove', pauseFollow, { passive: true });
$('#bBack').onclick = () => { follow = true; followT = 0; $('#bBack').classList.remove('show'); scrollToLine(cur); };

/* ---------- sheets ---------- */
function open(id) { closeAll(); $('#veil').classList.add('show'); $(id).classList.add('show'); }
function closeAll() { $('#veil').classList.remove('show'); for (const s of document.querySelectorAll('.sheet')) s.classList.remove('show'); }
$('#veil').onclick = closeAll;
// Bottom sheets: swipe down to close (from the handle, or anywhere once scrolled to the top).
for (const sh of document.querySelectorAll('.sheet')) {
  let y0 = null, dy = 0, tStart = 0;
  sh.addEventListener('touchstart', e => {
    const onHandle = e.touches[0].clientY - sh.getBoundingClientRect().top < 40;
    if (sh.scrollTop > 0 && !onHandle) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; tStart = performance.now();
  }, { passive: true });
  sh.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0) { sh.classList.remove('drag'); sh.style.transform = ''; return; }
    e.preventDefault(); sh.classList.add('drag'); sh.style.transform = 'translateY(' + dy + 'px)';
  }, { passive: false });
  const end = () => {
    if (y0 == null) return; y0 = null;
    const fast = dy > 40 && dy / Math.max(1, performance.now() - tStart) > 0.5;
    sh.classList.remove('drag'); sh.style.transform = '';
    if (dy > 110 || fast) closeAll();
  };
  sh.addEventListener('touchend', end); sh.addEventListener('touchcancel', end);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAll(); $('#pop').classList.remove('show'); } });
const openSettings = () => {
  $('#autoRow').hidden = !song?.canEstimate;
  for (const b of document.querySelectorAll('#segAuto button')) b.setAttribute('aria-pressed',(b.dataset.v==='auto')===!!song?.estimated);
  const thaiMode=song?.lang==='th' && !!thaiReader;
  const reading=song?.lang==='ja' && jaReader?'Japanese':song?.lang==='vi'?'Vietnamese':song?.lang==='ko'?'Korean':thaiMode?'Thai':'';
  $('#segMode').hidden=$('#segMode').previousElementSibling.hidden=reading==='Vietnamese' && !prefs.vi;
  $('#segMode [data-v="m-both"]').textContent=reading?reading+' + reading':'汉字 + pinyin';
  $('#segMode [data-v="m-py"]').textContent=reading?'Reading only':'Pinyin only';
  $('#fixNote').hidden=!!reading;
  $('#sungRow').hidden = !(song && song.lang === 'zh');
  for (const b of document.querySelectorAll('#segSung button')) b.setAttribute('aria-pressed', (b.dataset.v === 'yue') === !!(song && song.yue));
  $('#offRow').hidden = !(song && song.timed); $('#offV').textContent = offset().toFixed(1) + ' s'; open('#shSet');
};
$('#segAuto').onclick = e => {
  const b=e.target.closest('button');
  if (!b || !song?.canEstimate || (b.dataset.v==='auto')===song.estimated) return;
  const rec=song.record, i=cur;
  manualChoices.set(song.key,b.dataset.v==='manual');
  store.set('manual.'+song.key,b.dataset.v==='manual');
  closeAll();
  openRecord(rec,song.alts);
  if (i>=0) syncToLine(i);
};
$('#bSet1').onclick = openSettings; $('#bSet2').onclick = openSettings;
$('#segMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.mode = b.dataset.v; store.set('mode', prefs.mode); applyPrefs(); if (cur >= 0) scrollToLine(cur, true); };
$('#segVi').onclick=e=>{
  const b=e.target.closest('button');
  if(!b || (b.dataset.v==='on')===prefs.vi)return;
  prefs.vi=b.dataset.v==='on';
  store.set('vi',prefs.vi);
  applyPrefs();
  if(song?.lang==='vi'){
    $('#segMode').hidden=$('#segMode').previousElementSibling.hidden=!prefs.vi;
    setLine($('#sP'),esc(titleReading(song.title,song.lang)));
    if(follow)scrollToLine(Math.max(0,lastPrep>=0?lastPrep:cur),true);
  }
};
$('#segTranslations').onclick = e => {
  const b=e.target.closest('button');
  if(!b)return;
  prefs.translations=b.dataset.v==='on';
  store.set(translationPreference,prefs.translations);
  applyPrefs();
  if(song)updateCaptions(song);
};
$('#segSkin').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.skin = b.dataset.v; store.set('skin', prefs.skin); applyPrefs(); };
function reopenKeep() {
  if (!song) return;
  const keep = { t: now(), mode, alts: song.alts, speed:song.speed, paused, cur, ended };
  const rec = song.record;
  const resume = () => {
    if (song?.key!==rec.key || mode==='run') return;
    if (keep.mode==='tap') syncToLine(keep.cur);
    if (keep.mode==='run' && !keep.ended) {
      song.speed=keep.speed;
      startAt(keep.t);
      if (keep.paused) { running=false; setPaused(true); }
    }
  };
  const r = openRecord(rec, keep.alts);
  if (r && r.then) r.then(resume); else resume();
}
$('#appVer').textContent = 'v' + VERSION;
$('#segHl').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.hl = b.dataset.v; store.set('hl', prefs.hl); applyPrefs(); };
$('#segScript').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === prefs.script) return; prefs.script = b.dataset.v; store.set('script', prefs.script); applyPrefs(); renderLists(); reopenKeep(); };
$('#segSung').onclick = e => { const b = e.target.closest('button'); if (!b || !song) return; const on = b.dataset.v === 'yue'; if (on === !!song.yue) return; store.set('yue.' + song.key, on); closeAll(); toast(on ? 'Cantonese readings (jyutping)' : 'Mandarin readings (pinyin)'); reopenKeep(); };
$('#size').oninput = e => { prefs.size = +e.target.value; store.set('size2', prefs.size); applyPrefs(); };
$('#size').onchange = () => { if (cur >= 0) scrollToLine(cur, true); };
const sizeStep = d => { const r = $('#size'); r.value = Math.min(60, Math.max(24, +r.value + d)); r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); };
$('#bSzDn').onclick = () => sizeStep(-2); $('#bSzUp').onclick = () => sizeStep(2);
$('#bReset').onclick = () => { if (!song) return; store.set(offKey(), 0); $('#offV').textContent = '0.0 s'; toast('Offset reset'); };
/* ---------- song info: AI write-up of what it's about, translate lyrics ---------- */
// Set only the deployed Worker origin here. Leave empty to disable shared lookups.
const MEANING_ORIGIN = location.origin === 'https://sing.clement.sg' ? 'https://changalong-meanings.clement-392.workers.dev' : '';
function providerId(s) {
  return /^(?:l[1-9]\d{0,11}|k[1-9]\d{0,14}|p\d{1,20}|s[1-9]\d{0,11}_[a-zA-Z0-9_.-]{1,64}|a\d{13}[a-f0-9]{8})$/.test(s.key) ? s.key.replace(/^l/,'') : '';
}
async function sharedMeaning(s) {
  if (!MEANING_ORIGIN || !providerId(s)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const id = providerId(s);
    const response = await fetch(MEANING_ORIGIN+'/meaning-v3/'+id, {
      signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'
    });
    if (!response.ok) return null;
    const {meaning,englishTitle} = await response.json();
    if(typeof englishTitle==='string' && englishTitle.length<=160)s.translatedTitle=englishTitle.trim();
    return typeof meaning === 'string' && meaning.length >= 40 && meaning.length <= 1500 ? meaning : null;
  } catch { return null; }
  finally { clearTimeout(timeout); }
}
// Reading shown under a title: pinyin for Chinese, romanisation for Thai and Korean.
function titleReading(t, lang) {
  if(lang==='ja' && jaReader) return jaReader.title(String(t||''));
  if (lang === 'zh') return pyText(simp(t));
  if (lang === 'th' && thaiReader) return thaiReader.title(String(t||''));
  if (lang==='vi' && prefs.vi) return String(t||'').split(/\s+/).map(w=>window.Vietnamese.read(w)||w).join(' ');
  if (lang === 'ko' && window.romanizeKo) return String(t || '').split(/\s+/).map(w => HANGUL.test(w) ? window.romanizeKo(w) : w).join(' ');
  return '';
}
// Tap button: big round button while not yet in sync (or for untimed lyrics), small once the song is following along.
function tapSize() { const b = $('#bTap'); if (b) b.classList.toggle('tb', !song || !song.timed || mode !== 'run'); }
// Singer line: Chinese name + pinyin. Shazam often gives an English/romanised name ("Vae Xu"); the catalog supplies the Chinese one (许嵩).
function artistLine(a) { const z = simp(a || ''), py = pyText(z); return z + (py ? ' (' + py + ')' : ''); }
async function singerZh(a,title) {
  if(!a || zhPart(a))return '';
  return alias(a) || savedCredit(title,a)?.zh || '';
}
// Older history entries and manual selections may have an English label.
async function localizeOpenSong(s) {
  const meta=await localTitle(s.title,s.artist);
  if (song!==s || !meta || !s.record.dur || Math.abs(s.record.dur-meta.duration)>3) return;
  s.englishTitle=s.title;
  s.title=meta.zhTitle;
  s.record={...s.record,title:s.title,englishTitle:s.englishTitle};
  cacheSong(s.record);
  rememberHistory(s.record,s.lang);
  localIdx=null;
  setLine($('#sT'),esc(simp(s.title)));
  setLine($('#sP'),esc(titleReading(s.title,s.lang)));
  renderInfoTitle(s);
  renderLists();
}
async function showSingerZh(s) {
  if (s.lang !== 'zh') return;
  const zh = await singerZh(s.artist, s.title);
  if (!zh || song !== s) return;
  s.artistZh = zh;
  setLine($('#sA'), esc(artistLine(zh)));
}
// DeepSeek suggests titles. Verify their initials locally.
async function aiInitials(q) {
  if(!MEANING_ORIGIN)return null;
  const ck='dsini.'+q, cached=store.get(ck,null);
  if(cached)return cached;
  const t=await searchSuggestions({initials:q});
  if (!t) return null;
  const out = [], seen = new Set();
  for (const line of t.split(/\n+/)) {
    const [title, artist, lang] = line.replace(/^[\s\d.、)*-]+/, '').split('|').map(x => (x || '').trim());
    if (!title || ![...title].some(isZh)) continue;
    const ini = pyKeys(title).ini, k = simp(title) + '|' + simp(artist);
    if (seen.has(k) || ini !== q) continue;
    seen.add(k); out.push({ title: simp(title), artist: simp(artist || ''), yue: /cantonese|粤/i.test(lang || ''), ai: true, exact: ini === q });
  }
  out.sort((a, b) => b.exact - a.exact);
  log('ai initials', q, out.length, 'verified of', t.split(/\n+/).length);
  store.set(ck, out);
  return out;
}
async function loadAbout(s) {
  const key='meaning3.'+s.key, box=$('#about'), more=$('#aboutMore');
  more.hidden=true;
  more.onclick=null;
  const cached=store.get(key,null);
  let text=cached?.meaning;
  if(text)s.translatedTitle=cached.englishTitle;
  if(!text) {
    box.textContent='Reading the lyrics…';
    text=await sharedMeaning(s);
    if(text)store.set(key,{meaning:text,englishTitle:s.translatedTitle});
  }
  if(song!==s)return;
  renderInfoTitle(s);
  box.textContent=text || 'No write-up available for this song right now.';
  // Keep previously cached interpretations without a second AI request.
  if(!text || text.split(/\s+/).length<=85)return;
  const words=text.split(/\s+/), prefix=words.slice(0,80).join(' ');
  const end=prefix.match(/^.*[.!?](?=\s|$)/u)?.[0];
  const excerpt=end && end.split(/\s+/).length>=40 ? end : prefix+'…';
  function paint(open){
    box.textContent=open?text:excerpt;
    more.textContent=open?'Show less':'Read more';
    more.setAttribute('aria-expanded',String(open));
    more.hidden=false;
  }
  paint(false);
  more.onclick=()=>paint(more.getAttribute('aria-expanded')!=='true');
}
const translating=new Map();
async function translatedLines(s) {
  const key='translation.en.'+s.key;
  const cached=store.get(key,null);
  if(cached && alignedEnglish(s,cached))return cached;
  if(!translating.has(key)) {
    const task=(async()=>{
      const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),60000);
      try {
        const r=await fetch(MEANING_ORIGIN+'/translation/'+providerId(s),
          {signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if(!r.ok)return null;
        const {translation}=await r.json();
        if(!Array.isArray(translation) || !translation.length ||
          !translation.every(pair=>Array.isArray(pair) && pair.length===2 && pair.every(v=>typeof v==='string' && v.trim())))return null;
        store.set(key,translation);
        return translation;
      } finally {clearTimeout(timer);}
    })().finally(()=>translating.delete(key));
    translating.set(key,task);
  }
  return translating.get(key);
}
// Use the original provider order, including repeated lines and duet labels.
function alignedEnglish(s,pairs) {
  if(!Array.isArray(pairs) || !pairs.length)return null;
  const translations=new Map(pairs);
  const lines=parseLRC(s.lrc).lines;
  if(lines.length!==s.lines.length || !lines.every((l,i)=>s.lines[i].credit || translations.has(l.text)))return null;
  return lines.map((l,i)=>s.lines[i].credit ? '' : translations.get(l.text));
}
// Inspect the selected lyrics, never the artist, title or another edition.
// Even one line in a different script still needs the translation overlay.
function englishOnly(s){
  // A Cyrillic е sometimes appears inside otherwise Latin words in uploads.
  const text=s.lines.filter(l=>!l.credit).map(l=>l.text).join('\n').normalize('NFKC')
    .replace(/(?<=[a-z])\u0435|\u0435(?=[a-z])/gi,'e');
  if(!/[a-z]/i.test(text) || /\p{L}/u.test(text.replace(/[a-z]/gi,'')))return false;
  // Don't let a repeated English chorus mask a verse in another Latin-script language.
  const common=/^(i|you|your|me|my|mine|we|our|us|they|them|she|he|his|her|the|a|an|it|this|that|is|am|are|was|were|be|to|for|with|and|in|on|of|at|from|when|if|but|so|all|have|do|can|what|who|how|why|will|don|t|ll|s|re|m|love|baby|please|stay|go|let|never|always|tonight|again|hello|goodbye|yeah|oh|no|yes)$/;
  const lines=[...new Set(text.toLowerCase().split('\n'))].map(line=>line.match(/[a-z]+/g)||[]);
  const phrases=lines.filter(words=>words.length>=3);
  if(phrases.filter(words=>!words.some(w=>common.test(w))).length>phrases.length*.15)return false;
  return sungCode('other',s.title,text)==='en' || lines.every(words=>words.every(w=>common.test(w)));
}
async function updateCaptions(s) {
  if(prefs.translations && !s.english) {
    if(!providerId(s) || !MEANING_ORIGIN || !s.lines.length || englishOnly(s))return;
    const pairs=await translatedLines(s).catch(()=>null);
    if(song!==s || !prefs.translations)return;
    s.english=alignedEnglish(s,pairs);
    if(!s.english)return;
  }
  applyOverlay(s);
  if(follow && !$('#sing').hidden)scrollToLine(Math.max(0,lastPrep>=0?lastPrep:cur),true);
}
function applyOverlay(s) {
  const stage=$('#stage');
  stage.querySelectorAll('.line-en').forEach(el=>el.remove());
  if(!prefs.translations || !s.english)return;
  s.english.forEach((en,i)=>{
    if(!en || en===s.lines[i].text)return;
    const el=document.createElement('span');
    el.className='line-en';
    el.lang='en';
    el.textContent=en;
    stage.children[i].appendChild(el);
  });
}
function renderInfoTitle(s) {
  $('#iT').textContent = (s.lang==='ja'?s.title:simp(s.title)) || 'Lyrics';
  $('#iP').textContent = titleReading(s.title,s.lang);
  const reading=titleReading(s.title,s.lang);
  const alias=s.englishTitle && squash(s.englishTitle)!==squash(reading) ? s.englishTitle : '';
  const english=alias || s.translatedTitle;
  const show=prefs.translations && english && squash(english)!==squash(s.title) && squash(english)!==squash(reading);
  $('#iEnglish').textContent=show ? (alias ? english : 'Translated title · '+english) : '';
  $('#iEnglish').hidden=!show;
}
function openSongInfo() {
  if (!song) return;
  renderInfoTitle(song);
  $('#iA').textContent = song.lang==='ja'?song.artist:artistLine(song.artistZh || song.artist) + (song.artistZh ? ' · ' + song.artist : '');
  songCover($('#iArt'),song);
  $('#iTags').innerHTML = tagHtml(song.tags || []);
  const source = $('#lyricSource');
  const sourceUrl=['LRCLIB','KuGou'].includes(song.provider) ? '' : song.sourceUrl;
  source.hidden = !sourceUrl;
  if (sourceUrl) {
    source.href = sourceUrl;
    source.textContent = 'Lyrics from '+song.provider+' ↗';
  }
  else { source.removeAttribute('href'); source.textContent=''; }
  const alts = song.alts && song.alts.length > 1 ? song.alts : null;
  $('#verList').innerHTML = alts ? alts.map(r => resultRow(r, keyOf(r) === song.key ? 'Playing' : null)).join('') : '<p class="msg">No other versions found. Use search on the main screen to try a different spelling.</p>';
  open('#shVer'); $('#shVer').scrollTop = 0;
  loadAbout(song);
}
function setLanguageSlider(on){
  if(song)song.pickerOpen=on;
  $('#languageRow').hidden=!on;
  $('#toggleLanguage').setAttribute('aria-expanded',String(on));
}
$('#toggleLanguage').onclick=e=>{
  e.stopPropagation();
  const open=$('#languageRow').hidden;
  if(open)renderEntries(song);
  setLanguageSlider(open);
  if(open && e.detail===0)($('#bLanguage').hidden?$('#entryChoices button'):$('#bLanguage input'))?.focus({preventScroll:true});
};
$('#hideLanguage').onclick=()=>{
  setLanguageSlider(false);
  $('#toggleLanguage').focus({preventScroll:true});
};
document.addEventListener('pointerdown',e=>{
  if(!$('#languageRow').hidden && !e.target.closest('#toggleLanguage,#languageRow'))setLanguageSlider(false);
});
$('#entryChoices').onclick=e=>{
  const key=e.target.closest('[data-entry]')?.dataset.entry;
  if(!key || !song)return;
  const choice=entryChoices(song).find(r=>keyOf(r)===key);
  if(!choice)return;
  setLanguageSlider(false);
  if(key!==song.key)switchEdition(choice);
  $('#toggleLanguage').focus({preventScroll:true});
};
function switchEdition(choice){
  const other=choice || (song && alternateLanguage(song));
  if (!other)return;
  const previous=song, back=asTrack(previous), t=now(), wasPaused=paused;
  const resume=mode==='run' && !ended && previous.timed && !previous.estimated &&
    other.syncedLyrics && Math.abs(previous.dur-other.duration)<=3;
  const rec=recordFromTrack(other);
  const started=performance.now();
  openRecord(rec,[back,...(previous.alts||[]).filter(r=>keyOf(r)!==previous.key)],(rowCode(other)==='ja' && !jaReader)||(rowCode(other)==='th' && !thaiReader));
  if(song.record!==rec)return;
  const active=song;
  if(!choice)pairTracks(active,back);
  if(active.lang==='ja' && !jaReader)loadJapanese().then(r=>addRomaji(active,r));
  if(active.lang==='th' && !thaiReader)loadThai().then(r=>{
    if(song!==active || !r)return;
    thaiReader=r;
    active.lines.forEach(l=>{if(!l.credit)l.u=toWords(l.text,l.jaTiming,'th');});
    prepareSweep(active);renderStage();applyOverlay(active);go(cur);
  });
  if(resume && active.timed && t<active.dur){
    startAt(t+(wasPaused?0:(performance.now()-started)/1000));
    if(wasPaused){running=false;setPaused(true);}
  }
};
$('#bSong').onclick = openSongInfo;
$('#verList').onclick = e => { const b = e.target.closest('.res'); if (!b) return; const r = song.alts.find(x => String(x.id) === b.dataset.id); closeAll(); if (r) openRecord(recordFromTrack(r), song.alts); };
const howUrl = APP_URL + '?title=[title]&artist=[artist]&music=[music]';
const aiPrompt = 'Create a shortcut named "ChangAlong" that does this:\n'
  + '1. Use the Recognize Music (Shazam) action to identify the song playing around me.\n'
  + '2. If no song is recognised, show the alert "No song found. Try again closer to the speaker." and stop.\n'
  + '3. Get the Title of the Shazam Media and URL-encode it.\n'
  + '4. Get the Artist of the same Shazam Media and URL-encode it.\n'
  + '5. Get Apple Music URL from the same Shazam Media and URL-encode that URL. Leave music empty when unavailable.\n'
  + '6. Insert the three encoded outputs into ' + howUrl + '\n'
  + '7. Open that URL (in the default browser).';
$('#tplUrl').textContent = howUrl;
$('#aiPrompt').textContent = aiPrompt;
$('#bCopyPrompt').onclick = async () => { try { await navigator.clipboard.writeText(aiPrompt); toast('Prompt copied'); } catch (e) { toast('Copy failed: select the text instead'); } };
$('#bHowListen').onclick = () => open('#shHow'); $('#bHowListen2').onclick = () => open('#shHow');
$('#bInfo').onclick = () => open('#shInfo');
$('#sG').addEventListener('click', e => { e.stopPropagation(); open('#shInfo'); });
$('#iTags').addEventListener('click', e => { if (e.target.closest('.tag')) open('#shInfo'); });

/* ---------- browse events ---------- */
const syncClear = () => { $('#bClear').hidden = !$('#q').value; };
$('#q').addEventListener('input', () => {
  syncClear(); cancelSearch(); const q = $('#q').value.trim();
  if (!q) { $('#results').innerHTML = ''; return; }
  lastSugg = matchLocal(q);
  $('#results').innerHTML = lastSugg.length ? '<div class="sec">Suggestions</div>' + lastSugg.map(suggRow).join('') : (/^[a-z]{2,8}$/i.test(q.replace(/\s+/g, '')) ? INIT_HINT : '');
});
$('#bClear').onclick = () => { cancelSearch(); $('#q').value = ''; syncClear(); $('#results').innerHTML = ''; lastResults = []; lastSugg = []; $('#q').focus(); };
$('#fSearch').onsubmit = e => { e.preventDefault(); $('#q').blur(); doSearch($('#q').value); };
$('#results').onclick = e => {
  const b = e.target.closest('.res'); if (!b) return;
  if (b.dataset.sugg != null) return openFromMeta(lastSugg[+b.dataset.sugg]);
  const r = lastResults.find(x => String(x.id) === b.dataset.id);
  if (r) {
    cancelSearch();
    openRecord(recordFromTrack(r), lastResults.filter(x => sameFamily(x.trackName,r.trackName)));
  }
};
$('#lists').onclick = e => {
  const b = e.target.closest('.res'); if (!b) return;
  cancelSearch();
  const rec = store.get('song.' + b.dataset.key, null);
  if (rec) openRecord(rec); else toast('Not cached: search for it again');
};
// The browser needs a user gesture. If fullscreen is unavailable, still give
// the lyrics the maximum viewport without restarting the song or its clock.
const fullButton=$('#bFull');
let expanded=false, nativeFull=false;
function paintFull(value){
  expanded=value;
  $('#sing').classList.toggle('expanded',value);
  fullButton.setAttribute('aria-pressed',String(value));
  fullButton.title=value?'Exit full screen':'Full screen';
  fullButton.setAttribute('aria-label',fullButton.title);
  requestAnimationFrame(()=>{
    refitAll();
    if(song && follow && !$('#sing').hidden)scrollToLine(Math.max(0,lastPrep>=0?lastPrep:cur),true);
  });
}
function exitFull(){
  const exit=document.exitFullscreen || document.webkitExitFullscreen;
  if(nativeFull && exit) {
    try{Promise.resolve(exit.call(document)).catch(()=>{});}catch{}
  }
  nativeFull=false;
  paintFull(false);
}
function syncFull(){
  const active=document.fullscreenElement || document.webkitFullscreenElement;
  if(active===document.documentElement && active){
    nativeFull=true;
    if(!expanded || $('#sing').hidden)exitFull();
  }else if(nativeFull){
    nativeFull=false;
    paintFull(false);
  }
}
document.addEventListener('fullscreenchange',syncFull);
document.addEventListener('webkitfullscreenchange',syncFull);
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(!$('#languageRow').hidden)$('#hideLanguage').click();
  else if(expanded)exitFull();
});
fullButton.onclick=()=>{
  if(expanded)return exitFull();
  paintFull(true);
  const root=document.documentElement;
  const enter=root.requestFullscreen || root.webkitRequestFullscreen;
  if(!enter || window.navigator?.standalone || window.matchMedia?.('(display-mode: standalone)').matches)return;
  try{Promise.resolve(enter.call(root)).then(syncFull).catch(()=>{});}catch{}
};
$('#bHome').onclick = () => {if(expanded)exitFull();show('browse');};
$('#nowbar').onclick = () => { cancelSearch(); show('sing'); };

/* ---------- arriving from the Shortcut: ?title=&artist= ---------- */
// The Shortcut opens a new Safari tab each time. If this tab came from the Shortcut and a ChàngAlong tab is waiting
// (Listen was pressed there moments ago), hand the song to that tab and close this one. Safari lets a page close
// a tab only if it has no back history, so if closing doesn't work this tab just carries on as before.
// Extract only a track ID and storefront. Never fetch a URL supplied by a Shortcut.
async function shortcutDuration(music,title,artist) {
  if(!music || !title || !artist)return;
  try{
    const url=new URL(/^[1-9]\d{4,11}$/.test(music) ? 'https://music.apple.com/sg/song/'+music : music);
    if(url.origin!=='https://music.apple.com')return;
    const parts=url.pathname.split('/').filter(Boolean);
    const [country,kind]=parts;
    if(!/^[a-z]{2}$/i.test(country) || !['album','song'].includes(kind))return;
    const id=kind==='album'?url.searchParams.get('i'):parts.at(-1);
    if(!/^[1-9]\d{4,11}$/.test(id))return;
    const key='appleTrack.'+country+'.'+id;
    let track=store.get(key,null);
    if(!track){
      const d=await jsonp('https://itunes.apple.com/lookup?country='+country+'&id='+id,2500);
      const r=d?.results?.find(t=>t.kind==='song' && String(t.trackId)===id);
      if(!r || !(r.trackTimeMillis>0 && r.trackTimeMillis<3600000))return;
      track={trackName:r.trackName,artistName:r.artistName,seconds:r.trackTimeMillis/1000};
      store.set(key,track);
    }
    if(sameSong(track,title) && versionTag(track.trackName)===versionTag(title) &&
       edition(track.trackName)===edition(title) && sameSinger(track,[artist]))return track.seconds;
  }catch{ /* Missing catalogue links fall back to the original title and artist. */ }
}
async function fromShortcut() {
  const p = new URLSearchParams(location.search);
  const title = (p.get('title') || '').trim(), artist = (p.get('artist') || '').trim(), q = (p.get('q') || '').trim();
  const music=(p.get('music')||p.get('appleMusicId')||'').slice(0,2048);
  if (!title && !q) return false;
  history.replaceState(null, '', location.pathname);
  const request=store.get('shortcutRequest',null);
  const now=Date.now();
  // A callback must never hand new metadata to an older matcher. Legacy
  // tabs only write listenAt, so also reject tickets superseded by those tabs.
  const waiting=request?.version===VERSION && request.id && request.id!==listenId &&
    now>=request.at && now-request.at<180000 && request.at>store.get('listenAt',0);
  store.set('shortcutRequest',null);
  store.set('listenAt',0);
  if (waiting && history.length<=1) {
    const key='shortcutSong';
    store.set(key,{title,artist,q,music,at:now,id:request.id});
    if(store.get(key,null)?.id===request.id) {
      window.close();
      // If Safari kept this tab open, handle an unclaimed song here.
      await new Promise(r=>setTimeout(r,600));
      if(store.get(key,null)?.id!==request.id)return true;
      store.set(key,null);
    }
  }
  return loadShortcutSong(title, artist, q, music);
}
let listenId='';
function takePending() {
  if(!listenId)return;
  const key='shortcutSong';
  const pd=store.get(key,null);
  if(pd?.id!==listenId)return;
  listenId='';
  store.set(key,null);
  if(Date.now()-pd.at>300000)return;
  show('browse'); loadShortcutSong(pd.title, pd.artist, pd.q, pd.music);
}
addEventListener('visibilitychange', () => { if (!document.hidden) takePending(); });
addEventListener('pageshow', takePending); addEventListener('focus', takePending);
addEventListener('storage', e => { if (listenId && e.key==='pk.shortcutSong' && !document.hidden) takePending(); });
for (const id of ['#bListen', '#bListen2']) $(id).addEventListener('click', () => {
  listenId=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  store.set('shortcutRequest',{version:VERSION,id:listenId,at:Date.now()});
});
// A title-only fallback is a suggestion for the recording picker. It must
// never change the automatic match or strip a guest from an artist check.
const pickerTitle=t=>simplified(t).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function studioTitle(t){
  const title=pickerTitle(t);
  if(!title || regionalEdition(title) ||
     /\b(?:mv|music video|lofi|slowed|sped up|edit|instrumental)\b/i.test(title))return '';
  return title.replace(/\s*(?:\((?:feat(?:uring)?|ft)\.?\s+[^()]+\)|\[(?:feat(?:uring)?|ft)\.?\s+[^\[\]]+\])$/i,'').trim();
}
function studioChoice(rows,tracks,title,artist){
  const base=studioTitle(title);
  if(!base || !artist || !tracks?.length)return;
  const studio=r=>!regionalEdition(r.collectionName||r.albumName||'') &&
    !/\b(?:mv|music video|lofi|edit)\b/i.test(r.collectionName||r.albumName||'');
  const anchor=tracks.filter(t=>pickerTitle(t.trackName)===pickerTitle(title) && sameSinger(t,[artist]) && studio(t));
  const releases=tracks.filter(t=>pickerTitle(t.trackName)===base && studio(t));
  if(!anchor.length || !releases.length || [...anchor,...releases].some(t=>
     !t.artistId || !t.artistName || !(t.trackTimeMillis>0) || !Number.isFinite(Date.parse(t.releaseDate))))return;
  const ref=anchor[0], day=ref.releaseDate.slice(0,10);
  const close=t=>Math.abs(t.trackTimeMillis-ref.trackTimeMillis)<=1000;
  if(!anchor.every(t=>t.artistId===ref.artistId && close(t) && t.releaseDate.startsWith(day)))return;
  // Require the same release day and length. Later covers and unrelated
  // earlier hits with a common title must not establish an original singer.
  const others=releases.filter(t=>t.artistId!==ref.artistId && !sameSinger(t,[artist]));
  if(others.some(t=>t.releaseDate.slice(0,10)<day))return;
  const peers=others.filter(t=>t.releaseDate.startsWith(day));
  if(!peers.length || !peers.every(t=>t.artistId===peers[0].artistId && close(t)))return;
  // Avoid symmetric guesses between two singles with identical dates.
  const albums=group=>new Set(group.map(t=>albumKeyForCredit(t.collectionName)).filter(Boolean));
  const releasesByPeer=albums(peers);
  const charted=[...(window.KTV_CATALOG||[]),...popCharts].some(([name,singer])=>
    pickerTitle(name)===base && sameSinger(peers[0],[singer]));
  if(!charted && !(releasesByPeer.size>albums(anchor).size && releasesByPeer.size>=2 &&
     releasesByPeer.has(squash(base))))return;
  const candidates=rows.filter(r=>pickerTitle(r.trackName)===base && !r.regionalHint &&
    !r.instrumental && (r.syncedLyrics || r.plainLyrics) && studio(r) &&
    peers.some(t=>sameSinger(r,[t.artistName]) && Math.abs(r.duration-t.trackTimeMillis/1000)<=1));
  const languages=new Set(candidates.map(lyricLang));
  if(languages.size!==1 || (KANA.test(base) && !languages.has('ja')) ||
     (HANGUL.test(base) && !languages.has('ko')) || (THAI.test(base) && !languages.has('th')))return;
  return candidates.find(r=>r.syncedLyrics) || candidates[0];
}
async function prioritizeStudio(list,title,artist){
  if(!artist || list.sure || list.matched || list.hint)return;
  const base=studioTitle(title);
  const credits=singerParts(artist);
  const hasArtist=rows=>rows.some(r=>studioTitle(r.trackName)===base &&
    (sameSinger(r,[artist]) || singerParts(r.artistName||'').some(a=>credits.includes(a))));
  if(!base || hasArtist(list) || hasArtist(list.near||[]))return;
  const haveTitle=list.some(r=>pickerTitle(r.trackName)===base);
  if(!haveTitle && base===pickerTitle(title))return;
  // Search the bare title only for the manual picker, never the auto-open path.
  const extra=haveTitle ? [] : api('/search?track_name='+encodeURIComponent(base))
    .then(rows=>rank(rows).filter(r=>pickerTitle(r.trackName)===base)).catch(()=>[]);
  const country=KANA.test(base)?'JP':zhPart(base)?'TW':HANGUL.test(base)?'KR':THAI.test(base)?'TH':'SG';
  const key='studio1.'+JSON.stringify([country,base]);
  async function catalog(){
    const saved=store.get(key,null);
    if(saved && Date.now()-saved.at<7*86400000)return saved.tracks;
    const data=await itSearch(base,country);
    if(!data?.length)return [];
    const tracks=data.filter(t=>studioTitle(t.trackName)===base).map(
      ({artistId,artistName,trackName,collectionName,releaseDate,trackTimeMillis})=>
        ({artistId,artistName,trackName,collectionName,releaseDate,trackTimeMillis}));
    if(tracks.length){
      const keys=[key,...store.get('studioKeys',[]).filter(k=>k!==key)];
      for(const old of keys.slice(24))try{localStorage.removeItem('pk.'+old);}catch{}
      store.set('studioKeys',keys.slice(0,24));
      store.set(key,{at:Date.now(),tracks});
    }
    return tracks;
  }
  let timer;
  const result=await Promise.race([Promise.all([catalog(),extra]),
    new Promise(done=>{timer=setTimeout(()=>done(null),650)})]).finally(()=>clearTimeout(timer));
  if(!result)return;
  const [tracks,additional]=result;
  if(hasArtist(additional))return;
  const best=studioChoice([...list,...additional],tracks,title,artist);
  if(!best)return;
  if(additional.length)list.push(...additional);
  list.splice(list.indexOf(best),1);
  list.unshift(best);
  return best.artistName;
}
async function loadShortcutSong(title, artist, q, music) {
  if (q) { $('#q').value=q; syncClear(); return doSearch(q); }
  const seq = cancelSearch();
  $('#q').value = q || [title, artist].filter(Boolean).join(' '); syncClear();
  $('#results').innerHTML = '<p class="msg">Finding lyrics for “' + esc(title || q) + '”…</p>';
  try {
    const step = m => { if (seq === searchSeq) $('#results').innerHTML = '<p class="msg">'+esc(m)+'</p>'; };
    const list = await findByMeta(title, artist, step, undefined, music);
    if (seq !== searchSeq) return;
    const suggestion=await prioritizeStudio(list,title,artist).catch(()=>null);
    if(seq!==searchSeq)return;
    if (!list.length) { renderResults(list, title || q); return true; }
    renderResults(list, title || q);
    if (!list.sure) {
      const missingLive=versionTag(title)==='Live' && !list.some(r=>sameSong(r,title) && versionTag(r.trackName+' '+(r.albumName||''))==='Live');
      const note=suggestion ? 'Same title, different artist. Is it '+esc(suggestion)+'?' : missingLive ? 'No matching live recording found. Other versions may have different timing.' : 'Select the correct recording for “'+esc(title)+'”.';
      $('#results').insertAdjacentHTML('afterbegin','<p class="msg">'+note+'</p>');
      return true;
    }
    openRecord(recordFromTrack(list[0]), list, false, !music && !edition(title) && !versionTag(title));
    toast((list.ai ? 'Closest match: ' : 'Found ') + list[0].trackName);
  } catch (e) { if (seq === searchSeq) $('#results').innerHTML = '<p class="msg">Couldn’t reach the lyrics server. Check your connection, then search below.</p>'; }
  return true;
}

// A service worker can upgrade in the background. Only replace the page on
// an idle home screen or when the listener has chosen a different recording.
let pendingRelease='', switchingRelease=false;
function switchRelease(next) {
  if(!pendingRelease || switchingRelease)return switchingRelease;
  try {
    const version=pendingRelease;
    if(next)sessionStorage.setItem('ca.resume',JSON.stringify({...next,version,at:Date.now()}));
    else sessionStorage.removeItem('ca.resume');
    switchingRelease=true;
    location.replace(location.pathname+'?caUpdate='+encodeURIComponent(version));
    return true;
  } catch {switchingRelease=false;return false;}
}
function resumeRelease() {
  const version=new URLSearchParams(location.search).get('caUpdate');
  if(!version)return false;
  history.replaceState(null,'',location.pathname);
  try {
    const next=JSON.parse(sessionStorage.getItem('ca.resume'));
    sessionStorage.removeItem('ca.resume');
    if(next?.version!==version || !next.rec?.key || Date.now()-next.at>120000)return false;
    openRecord(next.rec,next.alts);
    return true;
  } catch {return false;}
}
function updateIfIdle() {
  if(!pendingRelease || document.hidden || song || $('#browse').hidden || $('#q').value ||
     document.activeElement===$('#q') || $('#results').textContent || $('#veil').classList.contains('show') ||
     Date.now()-store.get('shortcutRequest',null)?.at<180000)return;
  switchRelease();
}
function watchReleases() {
  const sw=navigator.serviceWorker;
  let lastCheck=Date.now(),idleTimer;
  const ask=()=>sw.controller?.postMessage('app-version');
  const schedule=()=>{
    clearTimeout(idleTimer);
    if(pendingRelease)idleTimer=setTimeout(updateIfIdle,2500);
  };
  sw.addEventListener('message',e=>{
    if(e.source!==sw.controller || e.data?.type!=='app-version')return;
    const v=e.data.version;
    if(!/^\d+\.\d+\.\d+$/.test(v) || v.localeCompare(VERSION,'en',{numeric:true})<=0)return;
    pendingRelease=v;
    schedule();
  });
  sw.addEventListener('controllerchange',ask);
  sw.register('sw.js',{updateViaCache:'none'}).then(reg=>{
    ask();
    const check=()=>{
      if(document.hidden)return;
      schedule();
      if(Date.now()-lastCheck<60000)return;
      lastCheck=Date.now();
      reg.update().catch(()=>{});
    };
    setInterval(check,300000);
    document.addEventListener('visibilitychange',check);
    addEventListener('pageshow',check);
    addEventListener('online',check);
    for(const event of ['pointerdown','keydown','input','focusout'])document.addEventListener(event,schedule);
  }).catch(e=>log('sw failed',e.name));
}

// One random first-party ID per browser. When storage is blocked, only read
// the total. Never send the page URL, Shortcut parameters or song details.
async function refreshVisitors(preview){
  if(!MEANING_ORIGIN)return;
  function browserId(){
    let id=store.get('visitor.v1',null);
    if(!id){
      id=crypto.randomUUID();
      store.set('visitor.v1',id);
    }
    return store.get('visitor.v1',null)===id?id:null;
  }
  let id;
  try{
    if(!preview && !navigator.webdriver)id=navigator.locks ? await navigator.locks.request('changalong-visitor',browserId) : browserId();
  }catch{}
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5000);
  try{
    const res=await fetch(MEANING_ORIGIN+(preview?'/visitors?preview=1':'/visitors'),{method:id?'POST':'GET',body:id||undefined,
      signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!res.ok)return;
    const {total}=await res.json();
    if(!Number.isSafeInteger(total) || total<0)return;
    $('#visitorLabel').textContent=total===1?'unique visitor':'unique visitors';
    $('#visitorCount').textContent=total.toLocaleString('en-SG');
    $('#visitors').hidden=false;
  }finally{clearTimeout(timer);}
}

/* ---------- boot ---------- */
const visitorMode=new URLSearchParams(location.search).get('visitorMode');
const previewVisitors=visitorMode==='test' || (visitorMode!=='live' && store.get('previewVisitors',false));
if(visitorMode==='test'||visitorMode==='live'){
  store.set('previewVisitors',previewVisitors);
  const clean=new URL(location.href);
  clean.searchParams.delete('visitorMode');
  history.replaceState(null,'',clean);
}
$('.stage-wrap').addEventListener('scroll', e => { e.currentTarget.scrollTop = 0; });
applyPrefs(); renderLists(); show('browse'); requestAnimationFrame(tick);
if(!resumeRelease())fromShortcut();
if (!PP()) toast('Pinyin engine failed to load');
if ('serviceWorker' in navigator && location.protocol === 'https:') watchReleases();
setTimeout(()=>refreshVisitors(previewVisitors).catch(()=>{}),1000);
log('ready');
}
