// All writes use the same named Durable Object and a synchronous transaction.
const DAY=86400000;
const singaporeDay=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);

export function initVisitors(sql){
  sql.exec('CREATE TABLE IF NOT EXISTS visitor_browsers (digest BLOB PRIMARY KEY, first_day TEXT, last_day TEXT, opens INTEGER)');
  sql.exec('CREATE INDEX IF NOT EXISTS by_visit ON visitor_browsers(last_day)');
  sql.exec('CREATE TABLE IF NOT EXISTS visitor_days30 (day TEXT PRIMARY KEY, rolling INTEGER NOT NULL, seeds INTEGER CHECK(seeds BETWEEN 1 AND 3), organic INTEGER DEFAULT 0, active INTEGER DEFAULT 0, opens INTEGER DEFAULT 0)');
}

export function tally(sql,digest,privateReport=false,now=Date.now(),preview=false){
  const day=singaporeDay(now);
  const start=new Date(Date.parse(day)-29*DAY).toISOString().slice(0,10);
  const last=sql.exec('SELECT max(day) AS day FROM visitor_days30').toArray()[0].day;
  // Fill quiet days on the next read, starting on launch day. Never reroll.
  if(!last || last<day){
    const end=Date.parse(day);
    for(let at=last ? Date.parse(last)+DAY : end;at<=end;at+=DAY){
      // Snapshot each window before updating last_day for the first visit.
      sql.exec('INSERT OR IGNORE INTO visitor_days30(day,seeds,rolling) SELECT ?,?,count(*) FROM visitor_browsers WHERE last_day>=?',
        new Date(at).toISOString().slice(0,10),1+Math.floor(Math.random()*3),
        new Date(at-29*DAY).toISOString().slice(0,10));
    }
  }
  if(digest){
    const prior=sql.exec('SELECT last_day FROM visitor_browsers WHERE digest=?',digest).toArray()[0];
    sql.exec('INSERT INTO visitor_browsers VALUES(?,?,?,1) ON CONFLICT(digest) DO UPDATE SET last_day=excluded.last_day, opens=opens+1',digest,day,day);
    sql.exec('UPDATE visitor_days30 SET organic=organic+?, active=active+?, rolling=rolling+?, opens=opens+1 WHERE day=?',
      prior?0:1,prior?.last_day===day?0:1,prior && prior.last_day>=start?0:1,day);
  }
  const totals=sql.exec('SELECT (SELECT rolling FROM visitor_days30 WHERE day=?) organic,sum(seeds) seeds,sum(opens) opens FROM visitor_days30 WHERE day BETWEEN ? AND ?',day,start,day).toArray()[0];
  const total=totals.organic+totals.seeds;
  if(!privateReport)return {total:preview ? total : totals.organic};
  return {start,day,timeZone:'Asia/Singapore',total,...totals,
    daily:sql.exec('SELECT day,organic AS new_browsers,seeds,active,opens,rolling AS organic_30d,sum(seeds) OVER (ORDER BY day ROWS BETWEEN 29 PRECEDING AND CURRENT ROW) AS seeds_30d FROM visitor_days30 ORDER BY day DESC').toArray()};
}

export async function visitorRequest(request,env){
  if(request.headers.get('Origin')!==env.APP_ORIGIN)return new Response(null,{status:403});
  const headers={'Access-Control-Allow-Origin':env.APP_ORIGIN,'Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json'};
  const service=env.MEANINGS.get(env.MEANINGS.idFromName('visitors'));
  let body;
  if(request.method==='POST'){
    if(request.headers.get('Content-Type')?.split(';')[0]!=='text/plain' ||
       Number(request.headers.get('Content-Length'))!==36)return new Response(null,{status:400});
    const id=await request.text();
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return new Response(null,{status:400});
    body=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  }else if(request.method!=='GET')return new Response(null,{status:405});
  const res=await service.fetch(new Request('https://private/visitors'+new URL(request.url).search,{method:request.method,body}));
  return new Response(res.body,{headers,status:res.status});
}
