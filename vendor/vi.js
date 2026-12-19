// Approximate northern Vietnamese cues for singers, one cue per syllable.
// Keep punctuation and unsupported words in the original lyric only.
window.Vietnamese=(()=>{
  const tones={'\u0300':'↘','\u0301':'↗','\u0303':'~↗','\u0309':'↘↗','\u0323':'↓'};
  const initials={ngh:'ng',ng:'ng',nh:'ny',ch:'ch',tr:'ch',gh:'g',gi:'z',kh:'kh',ph:'f',th:'th',qu:'kw',
    b:'b',c:'k',d:'z',đ:'d',g:'g',h:'h',k:'k',l:'l',m:'m',n:'n',p:'p',r:'z',s:'s',t:'t',v:'v',x:'s'};
  const vowels={a:'ah',ă:'ah',â:'uh',e:'eh',ê:'ay',i:'ee',y:'ee',o:'aw',ô:'oh',ơ:'uh',u:'oo',ư:'uu',
    ia:'ee-uh',iê:'ee-uh',yê:'ee-uh',ya:'ee-uh',ua:'oo-uh',uô:'oo-uh',ưa:'uu-uh',ươ:'uu-uh'};
  const glides={ai:'eye',ay:'eye',ây:'uhy',ao:'ow',au:'ow',âu:'uhw',eo:'ehw',êu:'ayw',iu:'eew',
    ưu:'uuw',oi:'oy',ôi:'oy',ơi:'uhy',ui:'ooy',ưi:'uuy',iêu:'ee-ow',yêu:'ee-ow',uôi:'oo-uhy',ươi:'uu-uhy',ươu:'uu-uhw'};
  function read(token) {
    let tone='';
    const word=token.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g,m=>{tone=tones[m];return ''})
      .normalize('NFC').replace(/^[^\p{L}]+|[^\p{L}]+$/gu,'');
    if(!word || /^(?:the|to|you|me|my|in|on|oh|and|be|it|so|he|she|we|can|no|is|go|out|up|us|im)$/.test(word)&&!tone)return '';
    const onset=word.match(/^(ngh|ng|nh|ch|tr|gh|gi|kh|ph|th|qu|[bcdđghklmnprstvx])/u)?.[0]||'';
    let lead=initials[onset]||'',rest=word.slice(onset.length);
    if(onset==='gi' && !/^[aăâeioôơuưy]/.test(rest))rest='i'+rest;
    if(/^o[aăe]|^u[âêyơ]/.test(rest)){lead+='w';rest=rest.slice(1)}
    if(Object.hasOwn(glides,rest))return lead+glides[rest]+tone;
    const end=rest.match(/(ng|nh|ch|[cmnpt])$/)?.[0]||'';
    const v=rest.slice(0,rest.length-end.length);
    if(!Object.hasOwn(vowels,v))return '';
    const tail=end==='nh' && /[aiy]/.test(v)?'n':end==='c'||end==='ch'?'k':end;
    return lead+vowels[v]+tail+tone;
  }
  function detect(text){
    const words=String(text).normalize('NFC').toLowerCase().match(/\p{L}+/gu)||[];
    const marked=words.filter(w=>/[đăơưạ-ỹ]/.test(w));
    return marked.length>=Math.min(3,Math.ceil(words.length/3)) && marked.length>0 && marked.length*14>=words.length && marked.some(read);
  }
  return {detect,read};
})();
