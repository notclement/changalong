// Loaded only on the first Thai song. The original script stays intact even
// when a loanword, a name or an unusual spelling has no reliable reading.
import entries from './vendor/thai-data.js';

const lexicon = new Map(entries.split('\n').map(row=>row.split(' ')));
const segmenter = typeof Intl.Segmenter==='function' ? new Intl.Segmenter('th',{granularity:'word'}) : null;
const thai = /[ก-ฮ]/;

// Prefer a complete dictionary word. For compounds, find the fewest known
// components without detaching combining marks. Unknown text stays readable.
function split(run) {
  // Some lyric uploads type แ as two เ characters or use decomposed ำ.
  // Normalize only for lookup. Keep the source string for timing offsets.
  if (run.includes('เเ') || run.includes('ํา')) {
    const canonical=run.replaceAll('เเ','แ').replaceAll('ํา','ำ');
    if(lexicon.has(canonical)) return [run];
  }
  if (lexicon.has(run)) return [run];
  const n=run.length, cost=new Array(n+1), next=new Array(n);
  cost[n]=0;
  for(let i=n-1;i>=0;i--){
    cost[i]=cost[i+1]+100;
    next[i]=i+1;
    for(let j=Math.min(i+16,n);j>=i+2;j--){
      if (cost[j]+1>=cost[i] || /[ัิ-ฺ็-๎]/.test(run[j]||'')) continue;
      if(lexicon.has(run.slice(i,j))){cost[i]=cost[j]+1;next[i]=j;}
    }
  }
  const result=[];
  for(let i=0;i<n;){
    let end=next[i];
    if(end===i+1)while(end<n && next[end]===end+1)end++;
    result.push(run.slice(i,end));
    i=end;
  }
  return result;
}

// Some karaoke files separate every Thai character, even combining marks.
// Only join a sequence of four or more otherwise isolated Thai characters.
export function compact(text) {
  return text.replace(/(^|\s)([ก-ฺเ-๎](?:[ \t]+[ก-ฺเ-๎]){3,})(?=\s|$)/gu,
    (_,space,run)=>space+run.replace(/[ \t]/g,''));
}

export function pieces(text) {
  const out=[];
  let last='';
  for(const [run] of text.matchAll(/[ก-ฺเ-ๅ็-๎]+|ๆ|[^\sก-ฺเ-๎]+|\s+/gu)){
    if(run==='ๆ'){out.push({h:run,p:last});continue;}
    if(!thai.test(run)){
      out.push({h:run,p:''});
      if(run.trim()) last='';
      continue;
    }
    const words=segmenter ? Array.from(segmenter.segment(run),s=>s.segment) : [run];
    for(const word of words){
      const reading=[];
      for(const h of split(word)){
        const p=lexicon.get(h)||lexicon.get(h.replaceAll('เเ','แ').replaceAll('ํา','ำ'))||'';
        out.push({h,p});
        reading.push(p);
      }
      last=reading.every(Boolean) ? reading.join('-') : '';
    }
  }
  return out;
}

export function title(text) {
  if(!thai.test(text))return '';
  const words=pieces(compact(text));
  return words.some(x=>x.p) ? words.map(x=>x.p||x.h).join(' ').replace(/\s+/g,' ').trim() : '';
}
