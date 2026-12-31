# Preflight is read-only. The candidate and its rollback file stay in restricted storage.
param(
  [Parameter(Mandatory=$true)][string]$PrivateDirectory,
  [Parameter(Mandatory=$true)][string]$Snapshot,
  [Parameter(Mandatory=$true)][string]$Delta,
  [switch]$DryRun,
  [switch]$ApplyFinal,
  [switch]$WritersFrozen
)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$target=(Resolve-Path -LiteralPath $PrivateDirectory).Path
if($target.StartsWith((Get-Location).Path,[StringComparison]::OrdinalIgnoreCase)){throw 'Restricted storage outside the checkout required'}
foreach($name in @($Snapshot,$Delta)){
  if ($name -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]+$'){throw 'Use relative names inside restricted storage'}
}
if($ApplyFinal -and (!$WritersFrozen -or $DryRun)){throw 'Final transfer requires a frozen source and a separate rehearsal'}
$config=Get-Content -Raw cloud/company.json|ConvertFrom-Json
$env:CLOUDFLARE_ACCOUNT_ID='b66ed1366e699f6a4945ee5bd301219d'
$env:WRANGLER_SEND_METRICS='false'
if($config.account_id -ne $env:CLOUDFLARE_ACCOUNT_ID -or $config.name -ne 'ec-company-store' -or $config.main -ne 'import.mjs'){throw 'Wrong company service'}
$secret=Get-Content -LiteralPath (Join-Path $target 'import.dpapi') | ConvertTo-SecureString
$work=Join-Path $target ('final-'+[guid]::NewGuid().ToString()+'.json')
try {
  $env:EC_IMPORT_BEARER=[Net.NetworkCredential]::new('', $secret).Password
  $preview=& node scripts/cloud-transfer.cjs "$target\baseline" --preflight "$target\$Snapshot" "$target\$Delta"
  if($LASTEXITCODE){throw 'Final transfer preflight failed'}
  $facts=$preview|ConvertFrom-Json
  Write-Output $facts
  if(!$ApplyFinal -and !$DryRun){return}
  if($ApplyFinal -and !$facts.ready){throw 'Transfer not ready'}
  Remove-Item Env:EC_IMPORT_BEARER
  $config.main=(Resolve-Path -LiteralPath 'cloud/finalize.mjs').Path.Replace('\','/')
  $config.vars|Add-Member -NotePropertyMembers @{HEAD_SHA=$facts.head;DELTA_SHA=$facts.delta;FINAL_HOST='ec-company-store.yasserdyabhgad1.workers.dev'}
  [IO.File]::WriteAllText($work,($config|ConvertTo-Json -Depth 15))
  if($DryRun){
    & node_modules\.bin\wrangler.cmd deploy --profile easycommercial --config $work --dry-run --outdir "$target\worker-preview"
    if($LASTEXITCODE){throw 'Preparation failed'}
    return
  }
  # The existing INGEST_KEY Worker secret is retained by Wrangler. No credentials in configuration.
  & node_modules\.bin\wrangler.cmd deploy --profile easycommercial --config $work
  if($LASTEXITCODE){throw 'Final worker deployment failed'}
  $env:EC_IMPORT_BEARER=[Net.NetworkCredential]::new('', $secret).Password
  & node scripts/cloud-transfer.cjs "$target\baseline" --verify-final "$target\$Snapshot" "$target\$Delta"
  if($LASTEXITCODE){throw 'Do not switch traffic. Preserve the same source and candidate for retry.'}
}finally{
  Remove-Item Env:EC_IMPORT_BEARER -ErrorAction SilentlyContinue
  if(Test-Path -LiteralPath $work){Remove-Item -LiteralPath $work -Force}
}
