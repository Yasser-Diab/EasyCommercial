# Code-only releases. No upload of data, activation challenges or credentials.
param([switch]$Deploy,[string]$PrivateDirectory)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:CLOUDFLARE_ACCOUNT_ID='b66ed1366e699f6a4945ee5bd301219d'
$env:WRANGLER_SEND_METRICS='false'
$env:WRANGLER_HIDE_BANNER='true'
if($PrivateDirectory){
  $target=(Resolve-Path -LiteralPath $PrivateDirectory).Path
  & node scripts/cloud-production.cjs live "$target\final1"
}else{
  & node scripts/cloud-production.cjs live
}
if($LASTEXITCODE){throw 'Worker build failed'}
$cfg=Get-Content -Raw tmp/cloud-worker/live.json|ConvertFrom-Json
if($cfg.name -ne 'ec-company-store' -or $cfg.account_id -ne $env:CLOUDFLARE_ACCOUNT_ID -or $cfg.d1_databases[0].database_id -ne 'b9930c94-e212-4239-a172-3eb2b82ddea1'){throw 'Unexpected tenant'}
if($cfg.r2_buckets[0].bucket_name -ne 'ec-private-files-prod' -or $cfg.vars.EC_LIVE -ne 'yes'){throw 'Unexpected cloud bindings'}
if(!$Deploy){
  Write-Output 'Production configuration built without deploying.'
  return
}
& node_modules\.bin\wrangler.cmd deploy --profile easycommercial --config tmp/cloud-worker/live.json
if($LASTEXITCODE){throw 'Deployment failed'}
