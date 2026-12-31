// Exercise a real NSIS download over loopback, without launching the installer.
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const live = process.argv.includes('--live');
const delta=process.argv.includes('--delta');
const priorVersion=process.env.EC_PREVIOUS_VERSION || '2.3.4';
require('node:assert/strict').match(priorVersion,/^\d+\.\d+\.\d+$/);
const prior='EasyCommercial-Setup-'+priorVersion+'.exe';
const previous='releases/published/win';
let count=0,bytes=0,native=0,full=false;
const path = require('node:path');
const assert = require('node:assert/strict');
const {NsisUpdater} = require('electron-updater');
const {ElectronHttpExecutor} = require('electron-updater/out/electronHttpExecutor');
const httpExecutor = new ElectronHttpExecutor();
const liveAgent=new https.Agent({keepAlive:true,maxSockets:4});
httpExecutor.createRequest = (options, callback) => {
 const req=(live ? https : http).request({...options,agent:live?liveAgent:false}, res=>{
  if(live)res.once('aborted',()=>console.error('Aborted response',res.headers['content-range'],res.headers['cf-ray']));
  if(live&&res.statusCode===206){
    count++;
    if(res.headers['x-ec-range']==='native')native++;
    res.on('data',chunk=>{bytes+=chunk.length});
  }
  if(live&&res.statusCode>=400) console.error('Failed update request',res.statusCode,options.path,options.headers?.Range||options.headers?.range);
  callback(res);
 });
 // The Node transport used by the test adds a per-request socket timeout.
 // Remove that listener once the request releases its pooled socket.
 if(live)req.prependOnceListener('socket',socket=>{
   const prior=socket.listeners('timeout');
   queueMicrotask(()=>{
     const added=socket.listeners('timeout').filter(fn=>!prior.includes(fn));
     req.once('close',()=>{for(const fn of added)socket.off('timeout',fn)});
   });
 });
 return req;
};
const {validateWindows} = require('../server/cloudflare.cjs');
const {version} = require('../package.json');
const root = path.resolve('dist-installer/EasyCommercial');
const data = fs.mkdtempSync(path.resolve('dist-installer/check-'));
const name = 'EasyCommercial-Setup-' + version + '.exe';
const server = http.createServer((req,res)=>{
  const asset = req.url.split('?')[0].slice(1);
  if (![name,'latest.yml',name+'.blockmap',prior+'.blockmap'].includes(asset)) return res.writeHead(404).end();
  const file=path.join(asset===prior+'.blockmap'?previous:root,asset);
  if(!fs.existsSync(file))return res.writeHead(404).end();
  const size=fs.statSync(file).size;
  const range=req.headers.range;
  if(!range){
    res.setHeader('Content-Length',size);fs.createReadStream(file).pipe(res);return;
  }
  import('./worker-response.mjs').then(({rangeFor})=>{
    const [start,end]=rangeFor(range,size);
    count++;bytes+=end-start+1;
    res.writeHead(206,{'Accept-Ranges':'bytes','Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+size});
    fs.createReadStream(file,{start,end}).pipe(res);
  });
});
async function run(installed) {
  const updater = new NsisUpdater(null,{
    isPackaged:true,version:installed,whenReady:async()=>{},userDataPath:data,baseCachePath:data,
    appUpdateConfigPath:path.join(root,'win-unpacked/resources/app-update.yml'),onQuit:()=>{}
  });
  updater.httpExecutor = httpExecutor;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  updater.disableDifferentialDownload = !delta;
  if(delta){
    updater.logger={debug(){},info(){},warn:console.warn,error:console.error};
    const dir=path.join(data,'easy-commercial-updater');
    fs.mkdirSync(dir,{recursive:true});
    fs.copyFileSync(path.join(previous,prior),path.join(dir,'installer.exe'));
  }
  const {transfer}=require('../server/update-transfer.cjs');
  httpExecutor.download=async (url,dest,options)=>{full=true;return transfer({url:url.href,file:dest,sha512:options.sha512,size:fs.statSync(path.join(root,name)).size})};
  updater.disableWebInstaller = true;
  updater.setFeedURL({provider:'generic',useMultipleRangeRequest:false,url:live ? require('../server/cloudflare.cjs').feedUrl() : 'http://127.0.0.1:'+server.address().port+'/'});
  const result = await updater.checkForUpdates();
  assert.equal(result.isUpdateAvailable,require('../electron/versioning.cjs').compareVersions(version,installed)>0);
  if(result.isUpdateAvailable) {
    validateWindows(result.updateInfo);
    let ready = false;
    updater.once('update-downloaded',()=>{ready=true;});
    const [downloaded]=await updater.downloadUpdate();
    const sha=require('node:crypto').createHash('sha512').update(fs.readFileSync(downloaded)).digest('base64');
    assert.equal(sha,result.updateInfo.sha512);
    assert.equal(sha,require('node:crypto').createHash('sha512').update(fs.readFileSync(path.join(root,name))).digest('base64'));
    assert.ok(ready);
  }
}
server.listen(0,'127.0.0.1',async()=>{
  try {
    for(const installed of (delta?[priorVersion]:[version,'99.0.0',priorVersion])) await run(installed);
    if(delta){
      console.log({count,bytes,native,full});
      assert(!full&&count>0&&bytes<fs.statSync(path.join(root,name)).size);
    }
    console.log('Update download verified. No installation performed.');
  } catch(e) {console.error(e); process.exitCode=1;}
  finally {liveAgent.destroy();server.close(); fs.rmSync(data,{recursive:true,force:true});}
});
