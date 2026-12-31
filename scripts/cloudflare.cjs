const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict'),yaml=require('js-yaml');
const {feedUrl,validateWindows}=require('../server/cloudflare.cjs');
const {compareVersions}=require('../electron/versioning.cjs');
const {inspectApk,verifyWindows,checkVersions,code}=require('./release-identity.cjs');
const config=require('../server/update-config.json'), policy=require('../config/release.json');
const {version}=require('../package.json');
const dir='dist-installer/EasyCommercial/', stage='releases/workers/'+version+'/';
const mobile=policy.androidTrack==='legacy'?'legacy':'android';
const apkName=(v,track)=>'EasyCommercial-Android-'+(track==='legacy'?'Legacy-':'')+'v'+v+'.apk';
const exe='EasyCommercial-Setup-'+version+'.exe', apk=apkName(version,mobile);
const digest=(data,algo='sha256',encoding='hex')=>crypto.createHash(algo).update(data).digest(encoding);
const hash=(f,...args)=>digest(fs.readFileSync(f),...args);
const supported=/^(?:EasyCommercial-Setup-\d+\.\d+\.\d+\.exe(?:\.blockmap)?|EasyCommercial-Android-(?:Legacy-)?v\d+\.\d+\.\d+\.apk)$/;
const manifests=['latest.yml','latest-android.json','beta.yml','beta-android.json','latest-legacy.json','beta-legacy.json'];
const metaName=(platform,channel)=>(channel==='testing'?'beta':'latest')+(platform==='win'?'.yml':'-'+platform+'.json');
const channel=process.env.EC_RELEASE_CHANNEL||'stable';
function platformOf(name){return name.includes('-Legacy-')?'legacy':name.endsWith('.apk')?'android':'win'}
function validMeta(name,info){
  if(name.endsWith('.yml'))return validateWindows(info).url;
  assert(/^\d+\.\d+\.\d+$/.test(info.version)&&info.versionCode===code(info.version)&&
    info.size>0&&/^[0-9a-f]{64}$/.test(info.sha256)&&info.url===apkName(info.version,name.endsWith('-legacy.json')?'legacy':'android'),'Invalid Android manifest');
  return info.url;
}
function windows(production){
  const info=yaml.load(fs.readFileSync(dir+'latest.yml','utf8'));
  const file=validateWindows(info);
  const embedded=yaml.load(fs.readFileSync(dir+'win-unpacked/resources/app-update.yml','utf8'));
  assert(embedded.url===feedUrl()&&info.version===version&&file.size===fs.statSync(dir+exe).size&&
    file.sha512===hash(dir+exe,'sha512','base64'),'Rebuild Windows with matching feed and version');
  assert(fs.statSync(dir+exe+'.blockmap').size,'Missing blockmap');
  if(production){
    verifyWindows(dir+exe);
    assert(!embedded.publisherName,'Unsigned feed cannot advertise an Authenticode publisher');
  }
  return {info,root:dir,names:[exe,exe+'.blockmap']};
}
function android(input,build){
  if(input){
    assert(/\.apk$/i.test(input)&&Number(build)===code(version),'Supply the signed APK and its matching versionCode');
    inspectApk(input,version,mobile);
    fs.mkdirSync(stage,{recursive:true});
    if(path.resolve(input)!==path.resolve(stage+apk))fs.copyFileSync(input,stage+apk);
    fs.writeFileSync(stage+metaName(mobile,'stable'),JSON.stringify({version,versionCode:Number(build),url:apk,
      sha256:hash(stage+apk),size:fs.statSync(stage+apk).size,releaseDate:new Date().toISOString()},null,2));
  }
  const info=JSON.parse(fs.readFileSync(stage+metaName(mobile,'stable')));
  assert(validMeta(metaName(mobile,'stable'),info)===apk&&info.size===fs.statSync(stage+apk).size&&
    info.sha256===hash(stage+apk),'APK integrity error');
  inspectApk(stage+apk,version,mobile);
  return {info,root:stage,names:[apk]};
}
function selectHistory(index,active){
  // Keep the active version in each channel plus at least two previous versions per platform.
  const names=Object.keys(index);
  const keep=new Set(active);
  for(const p of ['win','android','legacy']){
    const candidates=names.filter(n=>platformOf(n)===p&&!n.endsWith('.blockmap'));
    candidates.sort((a,b)=>compareVersions(b.match(/\d+\.\d+\.\d+/)[0],a.match(/\d+\.\d+\.\d+/)[0]));
    for(const n of candidates.slice(0,Math.max(3,policy.keepVersions)))keep.add(n);
  }
  for(const n of [...keep])if(n.endsWith('.exe')&&index[n+'.blockmap'])keep.add(n+'.blockmap');
  return Object.fromEntries([...keep].map(n=>[n,index[n]]));
}
async function remote(name,optional=false){
  const url=new URL(name,feedUrl());url.searchParams.set('check',Date.now());
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(300000)});
  if(optional&&r.status===404)return null;
  assert(r.ok,'Cloudflare HTTP '+r.status+' for '+name);
  return Buffer.from(await r.arrayBuffer());
}
async function snapshot(){
  const current={};
  for(const name of [...manifests,'release-index.json']){
    const bytes=await remote(name,true);
    if(bytes)current[name]=bytes;
  }
  return current;
}
function revision(snapshot){return Object.entries(snapshot).map(([n,b])=>n+digest(b)).join('|')}
function rollbackBuild(platform,target){
  assert(/^\d+\.\d+\.\d+$/.test(target),'Choose an archived release version');
  const root='releases/archive/';
  const records=JSON.parse(fs.readFileSync(root+channel+'-'+target+'.json','utf8'));
  const meta=metaName(platform,channel);
  const info=yaml.load(records[meta]);
  assert.equal(info.version,target,'Archived version does not match');
  const name=validMeta(meta,info);
  const names=platform==='win'?[name,name+'.blockmap']:[name];
  const hashes=JSON.parse(records['release-index.json']);
  for(const n of names)assert.equal(hash(root+n),hashes[n],'Archive changed '+n);
  if(platform==='win'){
    verifyWindows(root+name,target);
    assert.equal(hash(root+name,'sha512','base64'),info.sha512);
  }else{
    inspectApk(root+name,target,platform);
    assert.equal(hash(root+name),info.sha256);
  }
  return {info,root,names};
}
async function publish(platforms,dry,rollback=''){
  const worker=config.bucket;
  const workerOnly=platforms.length===0;
  if(!rollback && platforms.includes('legacy'))assert.equal(mobile,'legacy');
  if(!rollback && platforms.includes('android'))assert.equal(mobile,'android');
  if(workerOnly)assert(!rollback,'Worker maintenance cannot roll back a release');
  assert(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(worker)&&feedUrl()==='https://'+worker+'.'+policy.workerDomain+'/','Unexpected Worker target');
  const builds=platforms.map(p=>[p,rollback?rollbackBuild(p,rollback):p==='win'?windows(!dry):android()]);
  fs.mkdirSync('releases',{recursive:true});
  const lock='releases/.publish.lock';
  const fd=fs.openSync(lock,'wx');
  let tmp;
  try{
    fs.mkdirSync('dist-installer',{recursive:true});
    tmp=fs.mkdtempSync(path.resolve('dist-installer/worker-'));
    const assets=path.join(tmp,'assets');fs.mkdirSync(assets);
    const live=await snapshot(),current={...live},catalog=JSON.parse(live['release-index.json']||'{}');
    delete current['release-index.json'];
    if(workerOnly) {
      // Serve exactly the current channels. Never introduce a local build or
      // retire existing downloads as a side effect of changing the Worker.
      assert(current['latest.yml']&&current['latest-android.json'],'Both live manifests are required');
      console.log('Worker maintenance only. Preserving the live Windows and Android manifests.');
    }
    const archive='releases/archive/';
    fs.mkdirSync(archive,{recursive:true});
    const local=new Map();
    // The original EC bootstrap link was printed in employee instructions before retention existed.
    const bootstrap='EasyCommercial-Setup-2.3.3.exe';
    const legacy=archive+bootstrap;
    const legacyHash='d3766ffda2d367ac12a138c190afb54f829d2479d322044d2c756be898cb8884';
    if(!workerOnly&&!catalog[bootstrap]&&fs.existsSync(legacy)&&hash(legacy)===legacyHash)catalog[bootstrap]=legacyHash;
    for(const [name,h] of Object.entries(catalog))assert(supported.test(name)&&/^[a-f0-9]{64}$/.test(h),'Invalid archived asset');
    for(const [meta,bytes] of Object.entries(current)){
      const info=yaml.load(bytes.toString()),name=validMeta(meta,info);
      for(const item of name.endsWith('.exe')?[name,name+'.blockmap']:[name]){
        const candidate='releases/published/'+platformOf(item)+'/'+item;
        if(!catalog[item]){
          const cached=item===name&&fs.existsSync(candidate)&&(name.endsWith('.exe')?
            hash(candidate,'sha512','base64')===info.sha512:hash(candidate)===info.sha256);
          const bytes=cached?fs.readFileSync(candidate):await remote(item);
          catalog[item]=digest(bytes);
          fs.writeFileSync(archive+item,bytes);
        }
        if(fs.existsSync(candidate)&&hash(candidate)===catalog[item])local.set(item,candidate);
      }
    }
    async function restore(name){
      const file=local.get(name)||archive+name;
      if(!fs.existsSync(file)||hash(file)!==catalog[name]){
        const bytes=await remote(name);
        assert.equal(digest(bytes),catalog[name],'Retained asset mismatch '+name);
        fs.writeFileSync(archive+name,bytes);local.set(name,archive+name);
      }else local.set(name,file);
      return local.get(name);
    }
    for(const [name,bytes] of Object.entries(current)){
      const info=yaml.load(bytes.toString()),file=await restore(validMeta(name,info));
      if(name.endsWith('.yml')) assert.equal(hash(file,'sha512','base64'),info.sha512);
      else assert.equal(hash(file),info.sha256);
    }
    for(const [p,build] of builds){
      const meta=metaName(p,channel);
      if(live[meta]){
        const old=yaml.load(live[meta].toString());
        if(rollback)assert(compareVersions(rollback,old.version)<0,'Rollback must target an earlier signed release');
        else assert(compareVersions(version,old.version)>=0,'Refusing a downgrade. Rebuild known-good source at a higher version.');
        if(!rollback&&p!=='win'&&version!==old.version)assert(build.info.versionCode>old.versionCode,'Android code must increase');
      }
      if(rollback)assert(live[meta],'Cannot roll back a missing channel');
      for(const n of build.names){
        const h=hash(build.root+n);
        assert(!catalog[n]||catalog[n]===h,'Immutable artifact changed. Increment version first: '+n);
        catalog[n]=h;local.set(n,build.root+n);
      }
      const info=rollback?build.info:{...build.info,ec:{channel,notes:policy.notes,mandatory:policy.mandatory,minimumServerVersion:policy.minimumServerVersion}};
      current[meta]=Buffer.from(p==='win'?yaml.dump(info,{lineWidth:-1}):JSON.stringify(info,null,2));
    }
    if(platforms.includes('legacy')){
      for(const n of ['latest-android.json','beta-android.json'])if(live[n])assert(live[n].equals(current[n]),'Keep release-signed Android devices on their original channel');
    }
    const active=Object.entries(current).map(([n,b])=>validMeta(n,yaml.load(b.toString())));
    if(catalog[bootstrap]===legacyHash)active.push(bootstrap);
    const retained=workerOnly?catalog:selectHistory(catalog,active);
    const files={};
    let count=0;
    function add(name,data){
      const parts=[],step=20*1024*1024;
      for(let i=0;i<data.length;i+=step){
        const bytes=data.subarray(i,i+step),part='part-'+(count++)+'.bin';
        fs.writeFileSync(path.join(assets,part),bytes);parts.push({name:part,size:bytes.length});
      }
      files['/'+name]={size:data.length,parts,sha256:digest(data),cache:supported.test(name)?'public, max-age=86400':'no-store',
        type:name.endsWith('.yml')?'text/yaml':name.endsWith('.json')?'application/json':name.endsWith('.apk')?'application/vnd.android.package-archive':'application/octet-stream'};
    }
    for(const n of Object.keys(retained)){
      assert(retained[n],'Missing archive identity '+n);
      const file=await restore(n);add(n,fs.readFileSync(file));
      if(path.resolve(archive+n)!==path.resolve(file))fs.copyFileSync(file,archive+n);
    }
    // Electron's blockmap downloads are predictable. Serve each changed range as
    // one native stream instead of walking a 20 MiB asset for every tiny request.
    const {computeOperations,OperationKind}=require('electron-updater/out/differentialDownloader/downloadPlanBuilder');
    const unpack=name=>JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(archive+name+'.blockmap')));
    const sources=Object.keys(retained).filter(n=>n.endsWith('.exe')&&retained[n+'.blockmap']);
    let optimized=0;
    for(const target of new Set(active.filter(n=>sources.includes(n)))){
      const file=files['/'+target],bytes=fs.readFileSync(archive+target);
      const ranges=Object.create(null),to=unpack(target);
      for(const source of sources.filter(n=>n!==target)){
        const from=unpack(source);
        if(from.version!==to.version)continue;
        const ops=computeOperations(from,to,{info(){},debug(){},warn(){}});
        for(const {kind,start,end} of ops){
          if(kind!==OperationKind.DOWNLOAD||end-start>20*1024*1024||optimized>=3500)continue;
          assert(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=bytes.length);
          const key=start+'-'+(end-1);
          if(ranges[key])continue;
          const data=bytes.subarray(start,end);
          const asset='range-'+digest(data)+'.bin';
          fs.writeFileSync(path.join(assets,asset),data);
          ranges[key]=asset;optimized++;
        }
      }
      file.ranges=ranges;
    }
    console.log('Prepared',optimized,'native update ranges');
    current['release-index.json']=Buffer.from(JSON.stringify(retained));
    if(workerOnly){
      for(const meta of manifests)if(live[meta])assert(current[meta].equals(live[meta]));
      // Retain the exact remote state for comparison and recovery.
      if(!dry)fs.writeFileSync(archive+'before-worker-'+Date.now()+'.json',
        JSON.stringify(Object.fromEntries(Object.entries(live).map(([k,v])=>[k,v.toString()])),null,2));
    }
    for(const [n,b] of Object.entries(current))add(n,b);
    for(const p of ['win','android','legacy']){
      const meta=metaName(p,'stable');
      if(!current[meta])continue;
      const name=validMeta(meta,yaml.load(current[meta].toString()));
      files['/download/'+(p==='win'?'windows':p==='legacy'?'android-legacy':'android')]={...files['/'+name],cache:'no-store',download:name};
    }
    fs.writeFileSync(path.join(tmp,'files.json'),JSON.stringify(files));
    for(const s of ['update-worker.mjs','worker-response.mjs'])fs.copyFileSync('scripts/'+s,path.join(tmp,s));
    const cfg=path.join(tmp,'wrangler.json');
    fs.writeFileSync(cfg,JSON.stringify({name:worker,account_id:policy.accountId,main:'update-worker.mjs',
      compatibility_date:'2026-06-01',workers_dev:true,preview_urls:false,assets:{directory:'./assets',binding:'ASSETS',run_worker_first:true}}));
    console.log('Channel',channel,'retained',Object.keys(retained),'routes',Object.keys(files));
    if(!dry)assert.equal(revision(await snapshot()),revision(live),'Another publisher changed the feed. Retry.');
    execFileSync(process.execPath,[path.resolve('node_modules/wrangler/bin/wrangler.js'),'deploy','--profile',policy.profile,'--config',cfg,...(dry?['--dry-run']:[])],{stdio:'inherit'});
    if(dry)return;
    for(const n of [...Object.keys(current),...(workerOnly?Object.keys(retained):builds.flatMap(([,b])=>b.names))]){
      let valid=false;
      for(let t=0;t<6&&!valid;t++){
        if(t)await new Promise(resolve=>setTimeout(resolve,5000));
        try{
          const bytes=await remote(n,true);
          valid=!!bytes&&digest(bytes)===files['/'+n].sha256;
        }catch(error){
          if(t===5)throw error;
          console.warn('Retrying verification of '+n+' after '+error.message);
        }
      }
      assert(valid,'Post-deploy verification failed: '+n);
    }
    for(const [p,build] of builds){
      const folder='releases/published/'+(channel==='testing'?'testing/':'')+p+'/';
      fs.mkdirSync(folder,{recursive:true});const meta=metaName(p,channel);
      for(const n of build.names)fs.copyFileSync(build.root+n,folder+n);
      fs.writeFileSync(folder+meta,current[meta]);fs.writeFileSync(folder+'names.json',JSON.stringify([...build.names,meta]));
    }
    const record=Object.fromEntries(Object.entries(current).map(([k,v])=>[k,v.toString()]));
    const logName=workerOnly?'worker-'+Date.now():rollback?'withdrawal-'+Date.now():channel+'-'+version;
    fs.writeFileSync(archive+logName+'.json',JSON.stringify(record,null,2));
  }finally{
    fs.closeSync(fd);fs.unlinkSync(lock);
    if(tmp&&path.dirname(tmp)===path.resolve('dist-installer')&&path.basename(tmp).startsWith('worker-'))fs.rmSync(tmp,{recursive:true,force:true});
  }
}
async function main(){
  const [cmd,arg,opt,...rest]=process.argv.slice(2);
  assert(!rest.length&&['stable','testing'].includes(channel),'Invalid release arguments');
  if(cmd==='setup'){
    assert(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(opt||'')&&feedUrl(arg)==='https://'+opt+'.'+policy.workerDomain+'/','Worker config mismatch');
    return fs.writeFileSync('server/update-config.json',JSON.stringify({url:feedUrl(arg),bucket:opt},null,2)+'\n');
  }
  checkVersions();feedUrl();
  if(cmd==='check')return;
  if(cmd==='worker'){
    assert((arg===undefined||arg==='--dry-run')&&opt===undefined,'Use updates:worker with optional --dry-run only');
    return publish([],arg==='--dry-run');
  }
  if(cmd==='win')windows(false);
  else if(cmd==='win-checked')windows(true);
  else if(cmd==='android')android(arg,opt);
  else if(cmd==='verify'){windows(true);android()}
  else if(cmd==='rollback'){
    assert(['android','win','all'].includes(arg)&&/^\d+\.\d+\.\d+$/.test(opt||''),'Specify win, android or all and an archived version');
    return publish(arg==='all'?['win',mobile]:[arg==='android'?mobile:arg],false,opt);
  }
  else if(cmd==='publish'){
    assert(['android','win','all'].includes(arg)&&(!opt||opt==='--dry-run'),'Specify win, android or all and optional --dry-run');
    return publish(arg==='all'?['win',mobile]:[arg==='android'?mobile:arg],opt==='--dry-run');
  }else throw Error('Unknown release operation');
  console.log('Verified',cmd,version);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={selectHistory,validMeta,metaName};
