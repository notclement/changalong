const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const {load}=await import('./japanese.js');
  global.fetch=async()=>new Response(fs.readFileSync(__dirname+'/vendor/ja-ipadic.bin'));
  const j=await load('test');
  for(const [s,t] of Object.entries({
    '東京の空':'tookyoo no sora','君の名は':'kimi no na wa','今日はいい天気です':'kyoo wa ii tenki desu',
    '僕は学校へ行く':'boku wa gakkoo e iku','コーヒー':'koohii','空を飛ぶ':'sora o tobu',
    'ずっと一緒に':'zutto issho ni','夜に駆ける':'yoru ni kakeru','ABC':''
  }))assert.equal(j.title(s),t);
  const input='東京の空 🎵 Hello';
  const units=j.pieces(input,[...input].map((_,i)=>[i,i+1]));
  assert.deepEqual(units[0].tm,[0,2]);
  assert.deepEqual(units.at(-1).tm,[7,12]);
  assert.equal(units.map(x=>x.h).join(''),input.replaceAll(' ',''));
  assert.equal(units.at(-1).p,'');
  global.fetch=async()=>new Response('',{status:404});
  await assert.rejects(load('test'));
})();
