param([switch]$Migration,[switch]$SkipSync)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
. "$PSScriptRoot\android-environment.ps1"
$version=(Get-Content package.json -Raw|ConvertFrom-Json).version
$env:EC_ISOLATED_TEST=if($Migration){'0'}else{'1'}
try{
 if(!$SkipSync){
  npm.cmd run cap:sync
  if($LASTEXITCODE){throw 'Capacitor sync failed'}
  & "$PSScriptRoot\generate_android_icons.ps1"
 }
 Push-Location android
 try{
  & .\gradlew.bat :app:assembleDebug --max-workers=3 --console=plain
  if($LASTEXITCODE){throw 'Preview build failed'}
 }finally{Pop-Location}
 $apk='android\app\build\outputs\apk\debug\app-debug.apk'
 $identity=& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --print-certs $apk
 if($LASTEXITCODE){throw 'Invalid APK'}
 if($Migration -and !($identity -match 'certificate SHA-256 digest: 47fcd0e9c4ae60266e8e063d27a2c68368d3d26fe30dab8afd4025f1dfa46256')){throw 'Legacy signer does not match. Keep current installations intact.'}
 $kind=if($Migration){'Legacy-Migration'}else{'Preview'}
 $id=if($Migration){'com.sherifalihassan.priceoffer'}else{'com.sherifalihassan.priceoffer.preview'}
 $badge=& "$env:ANDROID_HOME\build-tools\36.0.0\aapt.exe" dump badging $apk
 if(!$badge[0].Contains("name='$id'") -or !$badge[0].Contains("versionName='$version'")){throw 'Unexpected application ID or version'}
 New-Item -ItemType Directory -Force -Path dist-android|Out-Null
 Copy-Item -LiteralPath $apk -Destination "dist-android\EasyCommercial-$kind-$version-debug.apk"
}finally{Remove-Item Env:EC_ISOLATED_TEST -ErrorAction SilentlyContinue}
