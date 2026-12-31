param([Parameter(Mandatory=$true)][string]$PrivateDirectory,[switch]$PublishImporter,[switch]$Send,[switch]$Resume)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$target=(Resolve-Path -LiteralPath $PrivateDirectory).Path
if($target.StartsWith((Get-Location).Path,[StringComparison]::OrdinalIgnoreCase)){throw 'Use restricted storage outside the checkout'}
$env:CLOUDFLARE_ACCOUNT_ID='b66ed1366e699f6a4945ee5bd301219d'
$env:WRANGLER_SEND_METRICS='false'
$config=Get-Content -Raw cloud/company.json|ConvertFrom-Json
if($config.account_id -ne $env:CLOUDFLARE_ACCOUNT_ID -or $config.name -ne 'ec-company-store' -or $config.main -ne 'import.mjs'){throw 'Wrong migration target'}
$protected=Join-Path $target 'import.dpapi'
if(!(Test-Path -LiteralPath $protected)){
  if(!$PublishImporter){throw 'Protected key required'}
  $bytes=New-Object byte[] 48
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try {$rng.GetBytes($bytes)} finally {$rng.Dispose()}
  ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $protected -Encoding ascii
}
$temp=Join-Path $target ("wrangler-"+[guid]::NewGuid().ToString()+'.json')
try{
  $key=[Net.NetworkCredential]::new('',(Get-Content -LiteralPath $protected | ConvertTo-SecureString)).Password
  if($PublishImporter){
    [IO.File]::WriteAllText($temp,(@{INGEST_KEY=$key}|ConvertTo-Json -Compress))
    try{
      & node_modules\.bin\wrangler.cmd deploy --config cloud/company.json --profile easycommercial --secrets-file $temp
      if($LASTEXITCODE){throw 'Import service deploy failed'}
    }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
  }
  $env:EC_IMPORT_BEARER=$key
  if($Resume){node scripts/cloud-transfer.cjs "$target\baseline" --resume}
  elseif($Send){node scripts/cloud-transfer.cjs "$target\baseline" --send}
  else{node scripts/cloud-transfer.cjs "$target\baseline"}
  if($LASTEXITCODE){throw 'Transfer failed. Resume using the same snapshot.'}
}finally{Remove-Item Env:EC_IMPORT_BEARER -ErrorAction SilentlyContinue}
