param([switch]$SignOnly,[string]$BackupTo,[string]$RestoreFrom)
$ErrorActionPreference='Stop'
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1" -ErrorAction Stop
Set-Location (Split-Path -Parent $PSScriptRoot)
. "$PSScriptRoot\android-environment.ps1"
$tools=Join-Path $env:ANDROID_HOME 'build-tools\36.0.0'
$keytool=Join-Path $env:JAVA_HOME 'bin\keytool.exe'
. "$PSScriptRoot\production-signing.ps1"
Initialize-ECSigningDirectory
$dir=$script:ECSigningDir
$key=Join-Path $dir 'easycommercial.p12'
$pass=Join-Path $dir 'password.dpapi'
$cert=(Get-Content config/release.json -Raw | ConvertFrom-Json).androidSigner
function Assert-CommandSuccess { if ($LASTEXITCODE -ne 0) { throw "Command failed ($LASTEXITCODE)" } }
function Read-PrivateValue([string]$Message) {
  $secret=Read-Host $Message -AsSecureString
  return [Net.NetworkCredential]::new('',$secret).Password
}
try {
  if ($RestoreFrom) {
    if ((Test-Path $key) -or (Test-Path $pass)) { throw 'Signing identity already exists' }
    $env:EC_PASS=Read-PrivateValue 'Password for encrypted backup'
    Assert-ECAndroidIdentity $RestoreFrom (ConvertTo-SecureString $env:EC_PASS -AsPlainText -Force)
    Copy-Item -LiteralPath $RestoreFrom -Destination $key
    ConvertTo-SecureString $env:EC_PASS -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Encoding ascii $pass
    Write-Host 'Restored signing identity'
    return
  }
  $legacy=(Get-Content -Raw -Encoding UTF8 config/release.json | ConvertFrom-Json).androidTrack -eq 'legacy'
  if ($legacy) {
    Initialize-ECLegacyIdentity
    $key=Join-Path $dir 'legacy.p12'
    $pass=Join-Path $dir 'legacy.dpapi'
    $cert=(Get-Content -Raw -Encoding UTF8 config/release.json | ConvertFrom-Json).androidLegacySigner
  }
  if (!(Test-Path $key) -or !(Test-Path $pass)) {throw "Restore the original EC Android signing identity on this Windows account before release"}
  $secure=Get-Content -LiteralPath $pass | ConvertTo-SecureString
  Assert-ECAndroidIdentity $key $secure -Legacy:$legacy
  if ($BackupTo) {
    if ((Test-Path $BackupTo) -or $BackupTo -notmatch '\.p12$') {throw 'Choose a new .p12 file outside the project'}
    $env:EC_BACKUP=Read-PrivateValue 'New backup password (at least 16 characters)'
    if ($env:EC_BACKUP.Length -lt 16 -or $env:EC_BACKUP -cne (Read-PrivateValue 'Repeat password')) {throw 'Passwords must match and have at least 16 characters'}
    $env:EC_PASS=[Net.NetworkCredential]::new('',$secure).Password
    & $keytool -importkeystore -srckeystore $key -srcstoretype PKCS12 -srcstorepass:env EC_PASS -srcalias easycommercial -destkeystore $BackupTo -deststoretype PKCS12 -deststorepass:env EC_BACKUP -destkeypass:env EC_BACKUP -noprompt
    Assert-CommandSuccess
    & $keytool -list -keystore $BackupTo -alias easycommercial -storepass:env EC_BACKUP
    Assert-CommandSuccess
    return
  }
  $version=(Get-Content package.json -Raw | ConvertFrom-Json).version
  $parts=$version.Split('.')
  $code=1000000*[int]$parts[0]+1000*[int]$parts[1]+[int]$parts[2]
  if (!$SignOnly) {
    $env:VITE_APP_VERSION=$version
    npm.cmd run cap:sync
    Assert-CommandSuccess
    & "$PSScriptRoot\generate_android_icons.ps1"
    Push-Location android
    try {
      & .\gradlew.bat :app:assembleRelease --max-workers=3 --console=plain
      Assert-CommandSuccess
    } finally {Pop-Location}
  }
  $unsigned='android\app\build\outputs\apk\release\app-release-unsigned.apk'
  $data=& "$tools\aapt.exe" dump badging $unsigned
  Assert-CommandSuccess
  if (!$data[0].Contains("name='com.sherifalihassan.priceoffer' versionCode='$code' versionName='$version'")) {throw "Unexpected APK: $($data[0])"}
  if ($data -match '^application-debuggable') {throw 'Debug build refused'}
  New-Item -ItemType Directory -Force -Path dist-android | Out-Null
  $apk=if ($legacy) {"dist-android\EasyCommercial-Android-Legacy-v$version.apk"} else {"dist-android\EasyCommercial-Android-v$version.apk"}
  $env:EC_PASS=[Net.NetworkCredential]::new('',$secure).Password
  & "$tools\apksigner.bat" sign --ks $key --ks-key-alias easycommercial --ks-pass env:EC_PASS --key-pass env:EC_PASS --out $apk $unsigned
  Assert-CommandSuccess
  Remove-Item Env:EC_PASS
  $verification=& "$tools\apksigner.bat" verify --verbose --print-certs $apk
  Assert-CommandSuccess
  if (!($verification -match "certificate SHA-256 digest: $cert")) {throw 'Unexpected signing certificate'}
  $verification | Select-String 'Verified using|certificate SHA-256'
  & "$tools\zipalign.exe" -c 4 $apk
  Assert-CommandSuccess
  node scripts/verify_android_launcher.cjs $apk "$tools\aapt2.exe"
  Assert-CommandSuccess
  node scripts/cloudflare.cjs android $apk $code
  Assert-CommandSuccess
} finally {
  Remove-Item Env:EC_PASS,Env:EC_BACKUP -ErrorAction SilentlyContinue
}

