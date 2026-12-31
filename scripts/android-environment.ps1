$ErrorActionPreference='Stop'
$javaCommand=Get-Command java.exe -ErrorAction SilentlyContinue
$fromPath=if ($javaCommand) {Split-Path -Parent (Split-Path -Parent $javaCommand.Source)}
$homes=@($env:EC_JAVA_HOME,$env:JAVA_HOME,$fromPath,'D:\EasyCommercial-build\jdk-21.0.13.1+2')
$jdk=$homes | Where-Object { $_ -and (Test-Path -LiteralPath "$_\bin\javac.exe") -and (Get-Content "$_\release" -ErrorAction SilentlyContinue | Select-String '^JAVA_VERSION="21[."]') } | Select-Object -First 1
$sdks=@($env:ANDROID_HOME,$env:ANDROID_SDK_ROOT,"$env:LOCALAPPDATA\Android\Sdk",'D:\HendasaAndroid\sdk')
$sdk=$sdks | Where-Object { $_ -and (Test-Path -LiteralPath "$_\build-tools\36.0.0\aapt.exe") -and (Test-Path -LiteralPath "$_\platforms\android-35\android.jar") } | Select-Object -First 1
if (!$jdk -or !$sdk) {throw 'Set EC_JAVA_HOME to a JDK 21 and ANDROID_HOME to an SDK with platform 35 and build tools 36.0.0'}
$env:JAVA_HOME=$jdk
$env:ANDROID_HOME=$sdk
$env:ANDROID_SDK_ROOT=$sdk
$env:GRADLE_USER_HOME=if($env:EC_GRADLE_HOME){$env:EC_GRADLE_HOME}else{"$env:USERPROFILE\.gradle"}
