// Read-only smoke test against the packaged Electron UI and the real gateway.
// Do not sign in, access company records or use a production browser profile.
const {app, BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ec-client-smoke-'));
app.setPath('userData',dir);
const root=path.resolve(process.argv[2]||'dist-installer/EasyCommercial/win-unpacked/resources/app.asar');
const config=require(path.join(root,'electron/cloud-target.json'));
const test=async()=>{
  assert.deepEqual(config,require('../electron/cloud-target.json'));
  assert.equal(config.enabled,true);
  assert.equal(require(path.join(root,'package.json')).version,require('../package.json').version);
  const win=new BrowserWindow({show:false,webPreferences:{
    partition:'ec-clean',contextIsolation:true,nodeIntegration:false,
    preload:path.join(root,'electron/preload.cjs'),
    additionalArguments:['--price-offer-api-base='+config.origin,'--price-offer-client-only=1','--price-offer-connection-mode=remote']
  }});
  require(path.join(root,'electron/cloud-device.cjs')).register({
    app,ipcMain:require('electron').ipcMain,safeStorage:require('electron').safeStorage,window:()=>win,enabled:true
  });
  const problems=[];
  win.webContents.session.webRequest.onBeforeRequest((d,cb)=>{
    const u=new URL(d.url);
    const unexpected=/^https?:$/.test(u.protocol)&&u.origin!==config.origin;
    if(unexpected)problems.push(u.origin);
    cb({cancel:unexpected});
  });
  await win.loadFile(path.join(root,'dist/index.html'));
  const result=await win.webContents.executeJavaScript('('+check.toString()+')('+JSON.stringify(config.origin)+')');
  assert.deepEqual(problems,[]);
  assert.deepEqual(result,[true,true,'cloudflare',401]);
  console.log('Packaged sign-in, native bridge, real HTTPS and anonymous access checks passed');
  win.destroy();
};
async function check(origin){
  const signIn=()=>document.querySelector('#root > div')?.shadowRoot?.querySelector('input[name=email]');
  for(let i=0;i<60&&!signIn();i++)await new Promise(r=>setTimeout(r,100));
  const visible=!!signIn()?.getBoundingClientRect().width;
  const native=typeof window.priceOfferDesktop?.renderCloudReport==='function';
  const h=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(15000)});
  const me=await fetch(origin+'/platform/me',{headers:{Authorization:'Bearer null','Content-Type':'application/json'},signal:AbortSignal.timeout(15000)});
  return [visible,native,(await h.json()).backend,me.status];
}
app.whenReady().then(test).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)});
