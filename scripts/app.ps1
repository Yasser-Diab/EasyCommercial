param([switch]$Setup,[switch]$Check,[string]$AndroidP12)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
. "$PSScriptRoot\production-signing.ps1"
Initialize-ECSigningDirectory
. "$PSScriptRoot\android-environment.ps1"
$dir=$script:ECSigningDir
function Import-ECIdentity([string]$File,[string]$Name,[string]$PassName,[securestring]$Password) {
  $src=(Resolve-Path -LiteralPath $File).Path
  if ((Test-Path -LiteralPath "$dir\$Name") -or (Test-Path -LiteralPath "$dir\$PassName")) {throw "Refusing to overwrite $Name"}
  if (!$Password) {$Password=Read-Host "Password for $Name" -AsSecureString}
  if (!$Password.Length) {throw 'Use an encrypted PKCS12 backup with a non-empty password'}
  Assert-ECAndroidIdentity $src $Password
  [IO.File]::Copy($src,"$dir\$Name",$false)
  $Password | ConvertFrom-SecureString | Set-Content -LiteralPath "$dir\$PassName" -Encoding ascii
  Write-Host "Verified and imported $Name"
}
$policy=Get-Content -Raw -Encoding UTF8 config/release.json | ConvertFrom-Json
if ($Setup) {
  if ($AndroidP12) {Import-ECIdentity $AndroidP12 'easycommercial.p12' 'password.dpapi'}
  if ($policy.androidTrack -eq 'legacy') {Initialize-ECLegacyIdentity}
  Write-Host 'Private signing folder ready. Windows uses an unsigned installer.'
  return
}
if ($AndroidP12) {throw 'Import certificates with npm.cmd run app:signing first'}
node scripts/cloudflare.cjs check
if ($LASTEXITCODE) {throw 'Release version or URL mismatch'}
if ($policy.androidTrack -eq 'legacy') {
  Initialize-ECLegacyIdentity
  Write-Host 'EC 2.3.5 migration signer verified. The existing release-signed Android channel will be preserved.'
} elseif ($policy.androidTrack -eq 'android') {
  Assert-ECAndroidIdentity "$dir\easycommercial.p12" (Get-Content "$dir\password.dpapi" | ConvertTo-SecureString)
} else {throw 'Unknown Android signing channel'}
Write-Host 'Windows unsigned. Installer version, blockmap and update digests are checked.'
if (!(Get-Command git.exe -ErrorAction SilentlyContinue)) {
  $gitDir=@("$env:ProgramFiles\Git\cmd","I:\codingTools\git\cmd","E:\codingTools\git\cmd") |
    Where-Object {Test-Path -LiteralPath "$_\git.exe"} | Select-Object -First 1
  if (!$gitDir) {throw 'Install Git for Windows or add git.exe to PATH'}
  $env:Path="$gitDir;$env:Path"
}
node scripts/release-git.cjs check
if ($LASTEXITCODE) {throw 'GitHub release check failed before building'}
if ($Check) {return}
$env:EC_ISOLATED_TEST='0'
$env:AM_APP_VARIANT='main'
npm.cmd run test:cloud
if ($LASTEXITCODE) {throw 'Cloud or chat checks failed'}
node scripts/release-git.cjs snapshot
if ($LASTEXITCODE) {throw 'Could not record the source commit for this build'}
npm.cmd run release:build
if ($LASTEXITCODE) {throw 'EasyCommercial installer build failed'}
$cloud = Get-Content -Raw -Encoding UTF8 electron/cloud-target.json | ConvertFrom-Json
if ($cloud.enabled) {
  node scripts/test-device-store.cjs dist-installer/EasyCommercial/win-unpacked/resources/app.asar
  if ($LASTEXITCODE) {throw 'Windows session restoration or explicit sign-out test failed'}
  & .\node_modules\.bin\electron.cmd scripts/check-cloud-desktop.cjs
  if ($LASTEXITCODE) {throw 'Packaged cloud sign-in or service check failed before publication'}
}
node scripts/release-git.cjs verify
if ($LASTEXITCODE) {throw 'Source verification failed before publication'}
npm.cmd run release:publish
if ($LASTEXITCODE) {throw 'EasyCommercial publication failed. Check the last completed step above.'}
node scripts/release-git.cjs push
if ($LASTEXITCODE) {throw 'The Cloudflare release completed. Retry only the source push with npm.cmd run app:push.'}
