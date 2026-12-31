// Real Windows safeStorage and a separate Electron process per launch.
// All HTTPS is intercepted in a throwaway profile. Only generated fixtures are used.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const file='ec-device-v1.bin';

if(!process.versions.electron){
  const {execFileSync}=require('node:child_process');
  const root=path.resolve(process.argv[2]||'.');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ec-device-fixture-'));
  const proof=crypto.randomBytes(32).toString('hex');
  try{
    for(const phase of ['first','again','after-logout']){
      execFileSync(require('electron'),[__filename,profile,root,phase],
        {windowsHide:true,timeout:40000,stdio:'inherit',env:{...process.env,EC_FAKE_DEVICE:proof}});
      const stored=path.join(profile,file);
      if(phase==='first'){
        assert(fs.existsSync(stored));
        assert(!fs.readFileSync(stored).includes(Buffer.from(proof)));
      }else assert(!fs.existsSync(stored));
    }
    console.log('Windows safeStorage passed three cold process launches with a disposable account.');
  }finally{
    if(path.dirname(profile)===path.resolve(os.tmpdir())&&path.basename(profile).startsWith('ec-device-fixture-'))
      fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300});
  }
}else{
  const {app,BrowserWindow,ipcMain,safeStorage}=require('electron');
  const [profile,root,phase]=process.argv.slice(2);
  assert(profile&&path.basename(profile).startsWith('ec-device-fixture-')&&process.env.EC_FAKE_DEVICE);
  app.setPath('userData',profile);
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const w=new BrowserWindow({show:false,webPreferences:{
      preload:path.join(root,'electron/preload.cjs'),nodeIntegration:false,contextIsolation:true}});
    require(path.join(root,'electron/cloud-device.cjs')).register({app,ipcMain,safeStorage,window:()=>w,enabled:true});
    const requests=[];
    const target=require(path.join(root,'electron/cloud-target.json'));
    const auth=crypto.randomBytes(32).toString('hex');
    const reply=v=>Response.json(v,{headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
    await w.webContents.session.protocol.handle('https',async r=>{
      const url=new URL(r.url);
      if(url.origin!==target.origin)throw Error('Unexpected origin');
      if(r.method==='OPTIONS')return reply({});
      requests.push(url.pathname);
      switch(url.pathname){
        case '/platform/login':
          assert.equal(phase,'first');assert.equal((await r.json()).rememberDevice,true);
          return reply({token:auth,device:process.env.EC_FAKE_DEVICE});
        case '/platform/resume':
          assert.equal(phase,'again');
          assert(r.headers.get('authorization')==='Bearer '+process.env.EC_FAKE_DEVICE);
          return reply({token:auth});
        case '/platform/me':
          assert(r.headers.get('authorization')==='Bearer '+auth);
          return reply({email:'fixture@example.invalid',owner:false,companies:[]});
        case '/platform/logout':return reply({ok:true});
        default:throw Error('Unrecognized request');
      }
    });
    await w.loadFile(path.join(root,'dist/index.html'));
    const run=fn=>w.webContents.executeJavaScript('('+fn.toString()+')('+JSON.stringify(phase)+')');
    await run(async step=>{
      const portal=()=>document.querySelector('#root > div')?.shadowRoot;
      async function wait(f){
        for(let i=0;i<100;i++){const result=f();if(result)return result;await new Promise(resolve=>setTimeout(resolve,100))}
        throw Error('Expected sign-in state missing on '+step);
      }
      if(step!=='again'){
        await wait(()=>portal()?.querySelector('[name=email]'));
        if(step==='after-logout')return;
        for(const [name,value] of Object.entries({email:'fixture@example.invalid',password:'example-fixture-only'})){
          const input=portal().querySelector('[name='+name+']');
          input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        portal().querySelector('form').requestSubmit();
      }
      await wait(()=>portal()?.querySelector('.heading'));
      if(step==='again'){
        const logout=Array.from(portal().querySelectorAll('button')).find(b=>b.innerText.trim()==='Sign out');
        logout.click();
        await wait(()=>portal()?.querySelector('[name=email]'));
      }
    });
    assert.deepEqual(requests,phase==='first'?['/platform/login','/platform/me']:phase==='again'?['/platform/resume','/platform/me','/platform/logout']:[]);
    w.destroy();app.exit(0);
  }).catch(e=>{console.error(e.message);app.exit(1)});
}
