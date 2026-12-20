// Only return aggregate fields intended for the shared dashboard.
function visitors({timeZone,start,day,organic,seeds,total,opens,daily}){
  return {timeZone,start,end:day,uniqueBrowsers:organic,seeds,activityScore:total,opens,
    daily:daily.filter(row=>row.day>=start && row.day<=day).map(row=>({
      day:row.day,newBrowsers:row.new_browsers,activeBrowsers:row.active,opens:row.opens,
      seeds:row.seeds,uniqueBrowsers30d:row.organic_30d,seeds30d:row.seeds_30d
    }))};
}

function usage(row){
  return {calls:row.calls,metered:row.metered,unpriced:row.unpriced,
    cachedInputTokens:row.cached_input,uncachedInputTokens:row.uncached_input,
    outputTokens:row.output,estimatedUsd:row.estimated_usd};
}

function ai({utc,total,month,byFeature,daily}){
  return {provider:'DeepSeek',timeZone:'UTC',asOf:utc,firstCallMs:total.first_call_ms,
    total:usage(total),monthToDate:usage(month),
    byFeature:byFeature.map(row=>({feature:row.feature,...usage(row)})),
    daily:daily.map(row=>({day:row.day,feature:row.feature,...usage(row)}))};
}

async function read(env,name,path,project){
  const service=env.MEANINGS.get(env.MEANINGS.idFromName(name));
  const response=await service.fetch(new Request('https://private/'+path));
  if(!response.ok)throw new Error('Report unavailable');
  return project(await response.json());
}

export async function appMetrics(env){
  const [traffic,cost]=await Promise.allSettled([
    read(env,'visitors','visitor-report',visitors),
    read(env,'global','usage-summary',ai)
  ]);
  const metrics={visitors:traffic.value??null,ai:cost.value??null};
  const unavailable=Object.keys(metrics).filter(key=>metrics[key]===null);
  return Response.json({
    schemaVersion:1,app:{id:'changalong',name:'ChàngAlong',url:env.APP_ORIGIN},
    generatedAt:new Date().toISOString(),metrics,unavailable
  },{status:unavailable.length===2?503:200,headers:{'Cache-Control':'private, no-store'}});
}
