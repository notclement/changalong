param([switch]$Json,[switch]$OrganicOnly)
$ErrorActionPreference='Stop'
$credential=Import-Clixml -LiteralPath (Join-Path $env:LOCALAPPDATA 'ChangAlong\usage.xml')
$headers=@{Authorization='Bearer '+$credential.GetNetworkCredential().Password}
$report=Invoke-RestMethod -Uri 'https://changalong-meanings.clement-392.workers.dev/visitor-report' -Headers $headers -MaximumRedirection 0
if ($OrganicOnly) {
  $report=[pscustomobject]@{start=$report.start;day=$report.day;timeZone=$report.timeZone;organic=$report.organic;opens=$report.opens;daily=@($report.daily | Select-Object day,new_browsers,active,opens,organic_30d)}
}
if ($Json) { $report | ConvertTo-Json -Depth 5; return }
"Singapore $($report.start) to $($report.day)    Unique browsers $($report.organic)    Opens $($report.opens)"
if (!$OrganicOnly) { "Daily seeds combined $($report.seeds)    Preview count $($report.total)" }
$report.daily | Format-Table -AutoSize
