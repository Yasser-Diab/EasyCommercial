const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const asar=require('@electron/asar');
const dir=path.resolve('dist-installer/EasyCommercial/win-unpacked');
const files=fs.readdirSync(dir,{recursive:true});
const inside=asar.listPackage(path.join(dir,'resources/app.asar'));
const leaked=[...files,...inside].filter(name=>/(?:^|[\\/])(?:@capacitor[\\/][^\\/]+[\\/]android[\\/]build|\.ec-signing|\.wrangler)(?:[\\/]|$)/i.test(name));
assert.equal(leaked.length,0,'Unexpected release content '+leaked.slice(0,4).join(', '));
// Leave headroom for both the user's install path and the NSIS rollback prefix.
const longest=files.reduce((a,b)=>a.length>=b.length?a:b,'');
assert(longest.length<160,'Windows rollback path too long '+longest);
console.log('Verified Windows payload. Longest relative path '+longest.length+' characters. No Gradle build intermediates.');
