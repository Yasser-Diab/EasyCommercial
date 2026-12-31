const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const release = require('../config/release.json');
const {version} = require('../package.json');
const variants = require('../config/app-variants.json');
const code = v => v.split('.').reduce((n,x)=>n*1000+Number(x),0);

function androidTools() {
  const sdk = [process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,
    path.join(process.env.LOCALAPPDATA||'', 'Android/Sdk'),'D:/HendasaAndroid/sdk'].filter(Boolean)
    .map(root=>path.join(root,'build-tools/36.0.0')).find(p=>fs.existsSync(path.join(p,'aapt.exe')));
  const jdk=[process.env.EC_JAVA_HOME,process.env.JAVA_HOME].filter(Boolean)
    .map(p=>path.join(p,'bin/java.exe')).find(p=>fs.existsSync(p));
  assert(sdk,'Install Android SDK Build Tools 36.0.0 or configure ANDROID_HOME');
  return {sdk,java:jdk||'java.exe'};
}
function inspectApk(file, expected=version, track='android') {
  const {sdk,java}=androidTools();
  const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',windowsHide:true});
  const data=run(path.join(sdk,'aapt.exe'),['dump','badging',file]);
  const [,id,build,name]=data.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m)||[];
  assert.equal(id,variants.baseAppId,'Incorrect APK application ID');
  assert.equal(name,expected,'APK versionName differs from release');
  assert.equal(Number(build),code(expected),'APK versionCode differs from release');
  assert(!/^application-debuggable/m.test(data),'Debug APK refused');
  const sign=run(java,['-jar',path.join(sdk,'lib/apksigner.jar'),'verify','--print-certs',file]);
  const signers=[...sign.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([\da-f]+)/gmi)];
  assert.deepEqual(signers.map(m=>m[1].toLowerCase()),[track==='legacy'?release.androidLegacySigner:release.androidSigner],'Unexpected APK signer');
  run(path.join(sdk,'zipalign.exe'),['-c','4',file]);
  return {version:name,versionCode:Number(build)};
}
function verifyWindows(file,expected=version) {
  const result=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "Import-Module \"$PSHOME\\Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1\"; $s=Get-AuthenticodeSignature -LiteralPath $env:EC_ASSET; @{status=[string]$s.Status;version=(Get-Item -LiteralPath $env:EC_ASSET).VersionInfo.ProductVersion} | ConvertTo-Json -Compress"],
    {env:{...process.env,EC_ASSET:path.resolve(file)},encoding:'utf8',windowsHide:true}));
  assert.equal(result.version,expected,'Incorrect installer version');
  assert.equal(result.status,'NotSigned','Unexpected Windows signature. Review the build identity before distribution.');
}
function checkVersions(){
  assert.equal(variants.version,version);
  assert.equal(require('../capacitor.config.json').appVersion,version);
  const lock=require('../package-lock.json');
  assert.equal(lock.version,version);assert.equal(lock.packages[''].version,version);
  const gradle=fs.readFileSync('android/app/build.gradle','utf8');
  assert.equal(gradle.match(/versionName "([^"]+)"/)?.[1],version);
  assert.equal(Number(gradle.match(/versionCode\s+(\d+)/)?.[1]),code(version));
}
module.exports={inspectApk,verifyWindows,checkVersions,code};
