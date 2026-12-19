// IPADIC costs select a pronunciation in context, including particles は and へ.
// kana.js is the bundled toRomaji export of wanakana 5.3.1 (see vendor licenses).
import {toRomaji} from './vendor/kana.js';
const N=1316;
export async function load(version) {
  const r=await fetch('./vendor/ja-ipadic.bin?v='+version);
  if(!r.ok) throw Error('Japanese dictionary unavailable');
  const raw=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return reader(new Uint8Array(raw,0,N*N), new TextDecoder().decode(new Uint8Array(raw,N*N)));
}
export function reader(matrix,lexicon) {
  // Index by first character only. Parse entries lazily to limit mobile memory.
  const offsets=new Map();
  for(let pos=0;pos<lexicon.length;){
    const ch=lexicon[pos], end=lexicon.indexOf('\n',pos)+1 || lexicon.length;
    if(!offsets.has(ch)) offsets.set(ch,[pos,end]);
    else offsets.get(ch)[1]=end;
    pos=end;
  }
  const cache=new Map();
  function entries(ch,next){
    if(!offsets.has(ch)) return [];
    const key=ch+(next||'');
    if(cache.has(key))return cache.get(key);
    const [start,end]=offsets.get(ch);
    const lines=[];
    for(let pos=start;pos<end;){
      const stop=lexicon.indexOf('\n',pos)+1 || lexicon.length;
      if(lexicon[pos+1]===' ' || lexicon[pos+1]===next) lines.push(lexicon.slice(pos,stop).trim());
      pos=stop;
    }
    const words=lines.map(line=>{
      const [h,id,c,k]=line.split(' ');
      return {h,id:+id,c:+c,k};
    });
    if(cache.size>=2048) cache.delete(cache.keys().next().value);
    cache.set(key,words);
    return words;
  }
  function split(text){
    const paths=Array.from({length:text.length+1},()=>new Map());
    paths[0].set(0,{id:0,cost:0});
    for(let i=0;i<text.length;i++){
      const options=entries(text[i],text[i+1]).filter(w=>text.startsWith(w.h,i));
      options.push({h:text[i],id:1285,c:13500,k:/[ぁ-ゖァ-ヺー]/.test(text[i])?text[i]:''});
      for(const {h,id,c,k} of options){
        const at=paths[i+h.length];
        for(const prev of paths[i].values()){
          const cost=prev.cost+c+(matrix[prev.id*N+id]-128)*96;
          if(!at.has(id)||at.get(id).cost>cost) at.set(id,{cost,prev,id,h,k});
        }
      }
    }
    const total=v=>v.cost+matrix[v.id*N]*96;
    let node=[...paths.at(-1).values()].reduce((a,b)=>total(a)<total(b)?a:b);
    const parts=[];
    for(;node.prev;node=node.prev)parts.push({h:node.h,k:node.k});
    return parts.reverse();
  }
  function pieces(text,ct){
    const out=[];
    let i=0;
    for(const token of text.match(/[一-龥々ぁ-ゖァ-ヺー]+|\s+|[^一-龥々ぁ-ゖァ-ヺー\s]+/gu)||[]){
      if(!token.trim()){i+=[...token].length;continue;}
      const words=/^[一-龥々ぁ-ゖァ-ヺー]/.test(token)?split(token):[{h:token,k:''}];
      for(let j=0;j<words.length;j++){
        let {h,k}=words[j];
        while(k && words[j+1]?.k && (/[ッっ]$/.test(k)||/^[ゃゅょャュョー]/.test(words[j+1].k))){
          h+=words[++j].h;k+=words[j].k;
        }
        const p=toRomaji(k).replace(/wo/g,'o');
        const end=i+[...h].length;
        const tm=ct?.[i] && ct[end-1]?[ct[i][0],ct[end-1][1]]:null;
        out.push({h,p,tm,ja:!!p,tx:!p,zh:false,weight:Math.max(1,k.length)});
        i=end;
      }
    }
    return out;
  }
  function title(t){
    const units=pieces(t);
    return units.some(u=>u.p)?units.map(u=>u.p||u.h).join(' '):'';
  }
  return {pieces,title};
}

