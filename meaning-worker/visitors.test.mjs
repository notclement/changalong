import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker,{Meanings} from './worker.mjs';
import {tally} from './visitors.mjs';

const db=new DatabaseSync(':memory:');
const sql={exec(q,...values){
  const rows=db.prepare(q).all(...values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v));
  return {toArray:()=>rows};
}};
const env={APP_ORIGIN:'https://sing.clement.sg',USAGE_TOKEN:'test-only'};
const storage={sql,transactionSync:fn=>fn()};
let service=new Meanings({storage},env);
env.MEANINGS={idFromName:k=>k,get:k=>{assert.equal(k,'visitors');return service;}};
const query=(body,origin=env.APP_ORIGIN,path='/activity',token='')=>worker.fetch(new Request('https://test.invalid'+path,{
  headers:{Origin:origin,Authorization:'Bearer '+token,...(body?{'Content-Length':String(body.length)}:{})},
  method:body?'POST':'GET',body}),env);
const report=async()=> (await query(undefined,'','/visitor-report',env.USAGE_TOKEN)).json();
assert.equal((await query(undefined,'','/visitor-report')).status,404);
assert.equal((await query('invalid')).status,400);
assert.equal((await query(undefined,'https://example.org')).status,403);
for(const path of ['/visitors','/visitors?preview=1','/activity?organic=1','/activity?preview=1']){
  assert.equal((await query(undefined,env.APP_ORIGIN,path)).status,404);
}
const initial=await (await query()).json();
assert.deepEqual(Object.keys(initial),['total']);
assert.ok(initial.total>=1 && initial.total<=3);
const id=crypto.randomUUID();
await Promise.all(Array.from({length:32},()=>query(id)));
service=new Meanings({storage},env);
await query(id);
const posted=await (await query(crypto.randomUUID())).json();
const stats=await report();
assert.equal(stats.organic,2);
assert.equal(stats.opens,34);
assert.deepEqual(posted,{total:stats.total});
assert.deepEqual(await (await query()).json(),posted);
assert.equal((await report()).opens,34);
assert.equal(stats.total,initial.total+2);
assert.equal(stats.daily[0].active,2);
assert.equal(JSON.stringify(stats).includes(id),false);
assert.equal(sql.exec('SELECT count(*) n FROM visitor_browsers WHERE length(digest)=32').toArray()[0].n,2);
db.exec('DELETE FROM visitor_browsers; DELETE FROM visitor_days30');
const visit=(date,visitor)=>tally(sql,visitor,true,Date.parse(date));
const browser=new Uint8Array(32);
const a=visit('2026-12-20T15:59:59Z',browser);
const b=visit('2026-12-20T16:00:00Z',browser);
assert.equal(a.day,'2026-12-20');
assert.equal(b.day,'2026-12-21');
assert.equal(b.daily[0].new_browsers,0);
assert.equal(b.daily[0].active,1);
const c=visit('2027-01-03T01:00:00Z');
assert.equal(c.daily.length,15);
assert.ok(c.daily.every(d=>Number.isInteger(d.seeds) && d.seeds>=1 && d.seeds<=3));
assert.deepEqual(c.daily.slice(-2),b.daily);
assert.deepEqual(visit('2027-01-03T04:00:00Z'),c);
assert.equal(c.total,c.daily.reduce((n,d)=>n+d.new_browsers+d.seeds,0));
console.log('Visitor tally, daily seeds, repeat traffic, report and rollover passed');

assert.equal(b.organic,1);
const other=new Uint8Array(32).fill(1);
visit('2027-01-04T00:00:00Z',other);
const last=visit('2027-01-19T15:59:59Z');
assert.equal(last.start,'2026-12-21');
assert.equal(last.organic,2);
assert.equal(last.opens,2);
const expired=visit('2027-01-19T16:00:00Z');
assert.equal(expired.start,'2026-12-22');
assert.equal(expired.organic,1);
assert.equal(expired.opens,1);
assert.equal(expired.seeds,last.seeds-b.daily[0].seeds+expired.daily[0].seeds);
assert.equal(expired.seeds,expired.daily[0].seeds_30d);
assert.equal(expired.daily[1].organic_30d,2);
const returned=visit('2027-01-19T16:01:00Z',browser);
assert.equal(returned.organic,2);
assert.equal(returned.daily[0].new_browsers,0);
assert.equal(visit('2027-01-19T16:02:00Z',browser).organic,2);
assert.equal(visit('2027-03-01T16:00:00Z').organic,0);
console.log('Overlapping 30-day windows, return visits and seed expiry passed');
