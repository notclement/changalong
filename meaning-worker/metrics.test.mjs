import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{Meanings} from './worker.mjs';

const url='https://test.invalid/api/v1/metrics';
const headers={Authorization:'Bearer fixture'};
const env={USAGE_TOKEN:'fixture',APP_ORIGIN:'https://sing.clement.sg'};
for(const request of [new Request(url),new Request(url,{headers:{Authorization:'Bearer other'}}),
    new Request(url+'?q=1',{headers}),new Request(url,{headers,method:'POST'}),
    new Request('https://test.invalid/usage-summary',{headers:{Origin:env.APP_ORIGIN}})]){
  assert.equal((await worker.fetch(request,env)).status,404);
}
const read=()=>worker.fetch(new Request(url,{headers}),env);
assert.equal((await worker.fetch(new Request(url,{headers}),{})).status,404);
function service(){
  const db=new DatabaseSync(':memory:');
  const sql={exec:(q,...args)=>{
    const rows=db.prepare(q).all(...args);
    return {toArray:()=>rows};
  }};
  return new Meanings({storage:{sql,transactionSync:fn=>fn()}},env);
}
const services={global:service(),visitors:service()};
env.MEANINGS={idFromName:x=>x,get:name=>services[name]};
for(let i=0;i<2;i++)await services.visitors.fetch(new Request('https://private/visitors',
  {method:'POST',body:new Uint8Array(32)}));
const response=await read();
assert.equal(response.status,200);
assert.match(response.headers.get('cache-control'),/no-store/);
assert.equal(response.headers.has('access-control-allow-origin'),false);
const data=await response.json();
assert.deepEqual(data.unavailable,[]);
assert.equal(data.schemaVersion,1);
assert.equal(data.app.id,'changalong');
const {visitors,ai}=data.metrics;
assert.equal(visitors.uniqueBrowsers,1);
assert.equal(visitors.opens,2);
assert.equal(visitors.activityScore,1+visitors.seeds);
assert.equal(visitors.daily[0].activeBrowsers,1);
assert.equal(ai.monthToDate.calls,0);
assert.equal(ai.total.estimatedUsd,0);
assert.doesNotMatch(JSON.stringify(data),/fixture|digest|balance/i);
services.global={fetch:()=>{throw Error('private failure')}};
const partial=await read();
assert.equal(partial.status,200);
const body=await partial.json();
assert.deepEqual(body.unavailable,['ai']);
assert.equal(body.metrics.ai,null);
assert.equal(body.metrics.visitors.opens,2);
assert.doesNotMatch(JSON.stringify(body),/private failure/);
services.visitors={fetch:()=>new Response(null,{status:500})};
assert.equal((await read()).status,503);
