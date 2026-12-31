// Verify the final resource table, including AAPT's renamed resources.
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const JSZip=require('jszip');
const [apk,aapt]=process.argv.slice(2);
function dump(...args){return execFileSync(aapt,['dump',...args],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});}
async function verify(){
  const zip=await JSZip.loadAsync(fs.readFileSync(apk));
  const table=dump('resources',apk).split(/^\s*resource /m);
  const manifest=dump('xmltree',apk,'--file','AndroidManifest.xml');
  const find=name=>{
    const field=table.find(t=>t.split(/\r?\n/)[0].trim().endsWith(' '+name));
    assert(field,'Missing '+name);
    return {id:field.split(' ')[0],files:new Map([...field.matchAll(/\(([^)]+)\) \(file\) (\S+)/g)].map(m=>[m[1],m[2]]))};
  };
  const foreground=find('mipmap/ic_launcher_foreground');
  const bg=find('color/ic_launcher_background');
  const densities=['mdpi','hdpi','xhdpi','xxhdpi','xxxhdpi'];
  assert.deepEqual([...foreground.files.keys()].sort(),[...densities].sort(),'Foreground must only contain density-specific PNGs');
  for(const key of ['ic_launcher','ic_launcher_round','ic_launcher_foreground']){
    const {id,files}=find('mipmap/'+key);
    if(key!=='ic_launcher_foreground'){
      const role=key==='ic_launcher'?'icon':'roundIcon';
      assert(manifest.split('\n').some(line=>line.includes(':'+role+'(')&&line.includes('=@'+id)),role);
      const xml=dump('xmltree',apk,'--file',files.get('anydpi-v26'));
      assert(xml.includes('adaptive-icon')&&xml.includes('=@'+foreground.id)&&xml.includes('=@'+bg.id),key);
    }
    for(const [index,density] of densities.entries()){
      const png=await zip.file(files.get(density)).async('nodebuffer');
      const size=[1,1.5,2,3,4][index]*(key==='ic_launcher_foreground'?108:48);
      assert.equal(png.subarray(1,4).toString(),'PNG');
      assert.equal(png.readUInt32BE(16),size);
      assert.equal(png.readUInt32BE(20),size);
      assert(png.length>1000,'Missing brand mark '+key);
    }
  }
  console.log('Verified APK launcher, round icon, adaptive layers and 15 density-specific PNGs.');
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
