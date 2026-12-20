param([switch]$Json)
$ErrorActionPreference='Stop'
$path=Join-Path $env:LOCALAPPDATA 'ChangAlong\usage.xml'
$credential=Import-Clixml -LiteralPath $path
$headers=@{Authorization='Bearer '+$credential.GetNetworkCredential().Password}
$data=Invoke-RestMethod -Uri 'https://changalong-meanings.clement-392.workers.dev/usage' -Headers $headers -MaximumRedirection 0
if ($Json) { $data | ConvertTo-Json -Depth 6; return }
"DeepSeek usage through $($data.utc)"
"Credit status $($data.status)"
$data.balances | Format-Table currency,total_balance
foreach ($scope in 'total','month') {
  $row=$data.$scope
  "$scope - $($row.calls) requests, $($row.unpriced) unpriced, estimated USD $([decimal]$row.estimated_usd)"
}
$data.byFeature | Format-Table feature,calls,metered,unpriced,cached_input,uncached_input,output,@{Label='Est. USD';Expression={[decimal]$_.estimated_usd}}
$data.daily | Format-Table day,feature,calls,unpriced,cached_input,uncached_input,output,@{Label='Est. USD';Expression={[decimal]$_.estimated_usd}}
