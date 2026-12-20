param([switch]$Json,[switch]$OrganicOnly,[switch]$Dashboard)
$ErrorActionPreference='Stop'
$credential=Import-Clixml -LiteralPath (Join-Path $env:LOCALAPPDATA 'ChangAlong\usage.xml')
$headers=@{Authorization='Bearer '+$credential.GetNetworkCredential().Password}
$report=Invoke-RestMethod -Uri 'https://changalong-meanings.clement-392.workers.dev/visitor-report' -Headers $headers -MaximumRedirection 0
if ($Dashboard) {
  $path=Join-Path $env:LOCALAPPDATA 'ChangAlong\visitors.html'
  $data=($report | ConvertTo-Json -Depth 5 -Compress).Replace('<','\u003c')
  $template=@'
<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ChangAlong | Visitor report</title>
<style>
body{background:#140d1c;color:#fcf6ed;font:16px/1.5 system-ui;margin:auto;padding:5vw;max-width:880px}
header,section{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:20px}
header{padding-bottom:22px;border-bottom:1px solid #44374d}
em{font-style:normal;color:#ff7548}b{font-size:22px}
h1{font-size:34px;margin:26px 0 2px;letter-spacing:-1px}
p,small,th{color:#c2b6cb;font-weight:400}
p{margin:0 0 22px}section{background:#24192e;padding:24px;border-radius:18px}
strong{display:block;font-size:40px;line-height:1.2;font-variant-numeric:tabular-nums}
input{accent-color:#ff7548;width:18px;height:18px;vertical-align:-3px}
label{cursor:pointer;padding:10px 0}article{overflow:auto}
table{margin:26px 0 16px;width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}
th,td{text-align:right;padding:12px 10px;border-bottom:1px solid #392944}
th:first-child,td:first-child{text-align:left;padding-left:0}th{font-size:13px}
</style>
<header><b>Ch&agrave;ng<em>Along</em></b><small>Private visitor report &middot; Singapore</small></header>
<h1>Last 30 days</h1><p id="period"></p>
<section><div><small id="metric"></small><strong id="value"></strong></div><div><small>Page opens</small><strong id="opens"></strong></div>
<label><input type="checkbox" id="include" checked> Include seeds</label></section>
<article><table><thead></thead><tbody></tbody></table></article>
<small>Each rolling total counts a browser once across 30 days. Seeds add to the score only. Run visitors.ps1 -Dashboard again to refresh this snapshot.</small>
<script>
const report=__DATA__,toggle=document.querySelector('#include');
document.querySelector('#period').textContent=report.start+' to '+report.day;
document.querySelector('#opens').textContent=report.opens.toLocaleString();
function row(data,tag){return '<tr>'+data.map(v=>'<'+tag+'>'+v.toLocaleString()+'</'+tag+'>').join('')+'</tr>'}
function draw(){
 const on=toggle.checked;
 document.querySelector('#metric').textContent=on?'Activity score':'Unique browsers';
 document.querySelector('#value').textContent=(on?report.total:report.organic).toLocaleString();
 document.querySelector('thead').innerHTML=row(['Date','New browsers','Active browsers','Opens',...(on?['Daily seeds','30d seeds','30d score']:['30d browsers'])],'th');
 document.querySelector('tbody').innerHTML=report.daily.map(d=>row([d.day,d.new_browsers,d.active,d.opens,...(on?[d.seeds,d.seeds_30d,d.organic_30d+d.seeds_30d]:[d.organic_30d])],'td')).join('');
}
toggle.onchange=draw;draw();
</script></html>
'@
  $template.Replace('__DATA__',$data) | Set-Content -LiteralPath $path -Encoding UTF8
  Write-Output $path
  return
}
if ($OrganicOnly) {
  $report=[pscustomobject]@{start=$report.start;day=$report.day;timeZone=$report.timeZone;organic=$report.organic;opens=$report.opens;daily=@($report.daily | Select-Object day,new_browsers,active,opens,organic_30d)}
}
if ($Json) { $report | ConvertTo-Json -Depth 5; return }
"Singapore $($report.start) to $($report.day)    Unique browsers $($report.organic)    Opens $($report.opens)"
if (!$OrganicOnly) { "Daily seeds combined $($report.seeds)    Activity score $($report.total)" }
$report.daily | Format-Table -AutoSize
