// Offline checks of the same caption path used after selecting a recording.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const saved=new Map(), requests=[];
const source=fs.readFileSync('app.js','utf8').split('/* ---------- boot')[0];
function boot(){
  const nodes={}, noop=()=>{};
  const el=id=>nodes[id]??={addEventListener:noop,querySelectorAll:()=>[]};
  const ctx=vm.createContext({console,innerWidth:390,location:{origin:'https://sing.clement.sg',pathname:''},
    document:{querySelector:el,querySelectorAll:()=>[],addEventListener:noop},
    addEventListener:noop,localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
  ctx.window=ctx;
  ctx.request=async s=>{requests.push(s.key);return null};
  vm.runInContext(source+
    'translatedLines=window.request;applyPrefs=()=>{};follow=false;'+
    'window.load=async (key,title,lyrics,alt)=>{song={key,title,languageOption:alt,lines:lyrics.map(text=>({text,credit:CREDIT.test(text)}))};await updateCaptions(song)};'+
    'window.enabled=()=>prefs.translations;}',ctx);
  ctx.toggle=v=>el('#segTranslations').onclick({target:{closest:()=>({dataset:{v}})}});
  return ctx;
}
(async()=>{
  assert.equal(boot().enabled(),true);
  saved.set('pk.translations','false');
  const app=boot();
  assert.equal(app.enabled(),true);
  const en='I will be with you and we will find our way';
  await app.load('l1','星',[en,'作曲：甲'],{trackName:'星',plainLyrics:'夜空に星が輝く'});
  await app.load('l2','Star',['I love you','Stay with me']);
  assert.deepEqual(requests,[]);
  await app.load('l3','Star',['夜空に星が輝く'],{trackName:'Star',plainLyrics:en});
  for(const [i,line] of ['爱','사랑해','君のこと','รัก','Mưa của trời mây','Je veux danser'].entries())
    await app.load('l'+(4+i),'English Version',[en,line]);
  assert.deepEqual(requests,['l3','l4','l5','l6','l7','l8','l9']);
  app.toggle('off');
  const next=boot();
  assert.equal(next.enabled(),false);
  await next.load('l10','Moon',['月亮']);
  assert.equal(requests.length,7);
  next.toggle('on');
  assert.equal(boot().enabled(),true);
  console.log('Translation default, opt-out, language selection and mixed lyrics passed');
})().catch(e=>{console.error(e);process.exitCode=1});
