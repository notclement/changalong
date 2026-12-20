// Only aggregate counters go into the ledger. Prices in nanodollars per token.
// https://api-docs.deepseek.com/quick_start/pricing/ (Flash, December 2026)
// Peak estimates can overstate charges on Chinese public holidays.
export function initUsage(sql){
  sql.exec('CREATE TABLE IF NOT EXISTS ai_usage (day TEXT, feature TEXT, started INTEGER, calls INTEGER, metered INTEGER, hit INTEGER, miss INTEGER, output INTEGER, nanos INTEGER, PRIMARY KEY(day,feature))');
}
const count=n=>Number.isSafeInteger(n) && n>=0;
export function charge(usage,at){
  const input=usage?.prompt_tokens, output=usage?.completion_tokens;
  const hit=usage?.prompt_cache_hit_tokens ?? usage?.prompt_tokens_details?.cached_tokens;
  if(!count(input)||!count(output)||!count(hit)||hit>input)return null;
  const miss=input-hit;
  if(usage.prompt_cache_miss_tokens!=null && usage.prompt_cache_miss_tokens!==miss)return null;
  const h=at.getUTCHours(), day=at.getUTCDay();
  const peak=day>=1 && day<=5 && ((h>=1 && h<4)||(h>=6 && h<10));
  return {hit,miss,output,nanos:(hit*3+miss*150+output*600)*(peak?2:1)};
}

export async function meter(sql,feature,call){
  const at=new Date(),day=at.toISOString().slice(0,10);
  try{
    sql.exec('INSERT INTO ai_usage VALUES (?,?,?,1,0,0,0,0,0) ON CONFLICT(day,feature) DO UPDATE SET calls=calls+1',day,feature,at.getTime());
  }catch{console.warn('Usage counter unavailable');return call();}
  const result=await call();
  // Count billable completions even if later validation rejects the answer.
  const bill=charge(result?.usage,at);
  if(bill){
    try{
      sql.exec('UPDATE ai_usage SET metered=metered+1,hit=hit+?,miss=miss+?,output=output+?,nanos=nanos+? WHERE day=? AND feature=?',
        bill.hit,bill.miss,bill.output,bill.nanos,day,feature);
    }catch{console.warn('Usage totals unavailable');}
  }
  return result;
}
export function report(sql){
  const fields='coalesce(sum(calls),0) calls,coalesce(sum(metered),0) metered,coalesce(sum(calls-metered),0) unpriced,coalesce(sum(hit),0) cached_input,coalesce(sum(miss),0) uncached_input,coalesce(sum(output),0) output,coalesce(sum(nanos),0)/1000000000.0 estimated_usd';
  const rows=(prefix,suffix)=>sql.exec('SELECT '+prefix+fields+' FROM ai_usage '+suffix).toArray();
  return {utc:new Date().toISOString(),total:rows('min(started) first_call_ms,','')[0],
    month:rows('',"WHERE day>=strftime('%Y-%m-01','now')")[0],
    byFeature:rows('feature,','GROUP BY feature ORDER BY feature'),
    daily:rows('day,feature,',"WHERE day>=date('now','-30 days') GROUP BY day,feature ORDER BY day DESC,feature")};
}
