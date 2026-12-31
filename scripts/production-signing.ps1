# Only the build user's Windows profile can decrypt the passwords.
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1" -ErrorAction Stop
$script:ECSigningDir = Join-Path (Split-Path -Parent $PSScriptRoot) '.ec-signing'
function Initialize-ECSigningDirectory {
  $path = $script:ECSigningDir
  if (!(Test-Path -LiteralPath $path)) { New-Item -ItemType Directory -Path $path | Out-Null }
  $folder = Get-Item -Force -LiteralPath $path
  if (!$folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Expected a local signing directory' }
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $acl = New-Object Security.AccessControl.DirectorySecurity
  $acl.SetOwner($sid)
  $acl.SetAccessRuleProtection($true,$false)
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
  [IO.Directory]::SetAccessControl($path,$acl)
  foreach ($item in Get-ChildItem -LiteralPath $path -Force) {
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'Unexpected folder or link in .ec-signing'}
    $rights=Get-Acl -LiteralPath $item.FullName
    if ($rights.AreAccessRulesProtected -or ($rights.Access | Where-Object {!$_.IsInherited})) {throw 'Signing files must inherit the private directory permissions'}
  }
}
function Assert-ECAndroidIdentity([string]$Path,[securestring]$Password,[switch]$Legacy) {
  $expected=(Get-Content -Raw -LiteralPath "$PSScriptRoot\..\config\release.json" | ConvertFrom-Json).androidSigner
  if ($Legacy) { $expected=(Get-Content -Raw -LiteralPath "$PSScriptRoot\..\config\release.json" | ConvertFrom-Json).androidLegacySigner }
  try {
    $env:EC_PASS=[Net.NetworkCredential]::new('',$Password).Password
    $listing=& "$env:JAVA_HOME\bin\keytool.exe" '-J-Duser.language=en' -list -v -keystore $Path -storetype PKCS12 -alias easycommercial -storepass:env EC_PASS
    if ($LASTEXITCODE -or (($listing -join '' -replace ':','') -notmatch $expected) -or ($listing -join '' -notmatch 'PrivateKeyEntry')) {throw 'Restore the original EasyCommercial Android release signing key'}
  } finally {Remove-Item Env:EC_PASS -ErrorAction SilentlyContinue}
}
function Initialize-ECLegacyIdentity {
  $dir=$script:ECSigningDir
  $key="$dir\legacy.p12"
  $pass="$dir\legacy.dpapi"
  if (!(Test-Path -LiteralPath $key) -and !(Test-Path -LiteralPath $pass)) {
    $source=Join-Path $env:USERPROFILE '.android\debug.keystore'
    if (!(Test-Path -LiteralPath $source)) {throw 'Restore the Android identity used by the installed EC 2.3.5 migration build.'}
    $bytes=New-Object byte[] 32
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try {
      $rng.GetBytes($bytes)
      $env:EC_IMPORT=[Convert]::ToBase64String($bytes)
      $env:EC_ANDROID_SOURCE='android'
      $secure=ConvertTo-SecureString $env:EC_IMPORT -AsPlainText -Force
      $temporary=Join-Path $dir ([Guid]::NewGuid().ToString()+'.p12')
      & "$env:JAVA_HOME\bin\keytool.exe" -importkeystore -srckeystore $source -srcstorepass:env EC_ANDROID_SOURCE -srcalias androiddebugkey -destkeystore $temporary -deststoretype PKCS12 -destalias easycommercial -deststorepass:env EC_IMPORT -destkeypass:env EC_IMPORT -noprompt
      if ($LASTEXITCODE) {throw 'EC key import failed'}
      Assert-ECAndroidIdentity $temporary $secure -Legacy
      $secure | ConvertFrom-SecureString | Set-Content -LiteralPath $pass -Encoding ascii
      [IO.File]::Move($temporary,$key)
    } finally {
      $rng.Dispose()
      Remove-Item Env:EC_IMPORT,Env:EC_ANDROID_SOURCE -ErrorAction SilentlyContinue
      if ($temporary -and (Test-Path -LiteralPath $temporary)) {Remove-Item -LiteralPath $temporary}
    }
  }
  Assert-ECAndroidIdentity $key (Get-Content -LiteralPath $pass | ConvertTo-SecureString) -Legacy
}
