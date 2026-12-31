// Only the bundled top frame can manage this Windows user's saved device.
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

function register({app,ipcMain,safeStorage,window,enabled}){
  const home=pathToFileURL(path.join(__dirname,'..','dist','index.html')).href;
  const file=path.join(app.getPath('userData'),'ec-device-v1.bin');
  ipcMain.handle('ec-device', (event,method,device)=>{
    const web=window()?.webContents;
    if(!enabled||!web||event.sender!==web||event.senderFrame!==web.mainFrame||
       event.senderFrame.url.split(/[?#]/)[0]!==home)throw Error('Unavailable');
    if(method==='clear'){
      fs.rmSync(file,{force:true});
      fs.rmSync(file+'.tmp',{force:true});
      return;
    }
    if(method==='read'&&!fs.existsSync(file))return {};
    if(!safeStorage.isEncryptionAvailable())throw Error('Device storage unavailable');
    if(method==='read'){
      const value=safeStorage.decryptString(fs.readFileSync(file));
      if(!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid saved session');
      return {device:value};
    }
    if(method!=='save'||typeof device!=='string'||!/^[a-f0-9]{64}$/.test(device))throw Error('Invalid session');
    try{
      fs.writeFileSync(file+'.tmp',safeStorage.encryptString(device),{mode:0o600,flush:true});
      fs.renameSync(file+'.tmp',file);
    }finally{fs.rmSync(file+'.tmp',{force:true})}
  });
}
module.exports={register};
