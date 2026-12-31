'use strict'
const fs = require('node:fs/promises')
const path = require('node:path')
const {spawn} = require('node:child_process')

// WinRT needs an STA owner and a running message pump for the lifetime of the
// picker. The application supplies only the file path, separate from the code.
async function showShare(file, checkOnly=false) {
  const exe = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=await fs.readFile(path.join(__dirname,'share-picker.ps1'),'utf8')
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,['-NoProfile','-NonInteractive','-STA','-WindowStyle','Hidden','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{
      windowsHide:true,stdio:['ignore','pipe','ignore'],
      env:{...process.env,EC_SHARE_FILE:path.resolve(file),EC_SHARE_CHECK:checkOnly?'1':'0'}})
    const timeout=setTimeout(()=>{child.kill();reject(Error('Windows Share timed out'))},20000)
    let output=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',data=>{
      output+=data
      if(output.includes('EC_SHARE_READY')){
        clearTimeout(timeout)
        resolve()
      }
    })
    child.once('error',error=>{clearTimeout(timeout);reject(error)})
    child.once('close',code=>{
      clearTimeout(timeout)
      if(checkOnly&&code===0)resolve()
      else reject(Error('Windows Share unavailable'))
    })
  })
}
async function stagePdf(root,{fileName,bytes}) {
  if (!(bytes instanceof Uint8Array) || bytes.length>150*1024*1024 || Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-') throw Error('Invalid PDF')
  const safeName = path.basename(String(fileName||'')).replace(/\.pdf$/i,'').replace(/[^\p{L}\p{N}\p{M} ._()\-]/gu,'-').slice(0,110).trim()
  await fs.mkdir(root,{recursive:true})
  // Other apps may read the file asynchronously. Clean up only our own stale copies.
  for (const entry of await fs.readdir(root,{withFileTypes:true})) {
    if (!entry.isDirectory() || !/^pdf-[a-z0-9]{6}$/i.test(entry.name)) continue
    const dir=path.join(root,entry.name)
    try {
      if (Date.now()-(await fs.stat(dir)).mtimeMs < 86400000) continue
      for (const f of await fs.readdir(dir)) if (/\.pdf$/i.test(f)) await fs.unlink(path.join(dir,f))
      await fs.rmdir(dir)
    } catch { /* a sharing target may still have the attachment open */ }
  }
  const dir=await fs.mkdtemp(path.join(root,'pdf-'))
  const file=path.join(dir,(safeName||'Document')+'.pdf')
  await fs.writeFile(file,bytes,{flag:'wx'})
  return file
}
function register({app,ipcMain,windowForApp}) {
  ipcMain.handle('share-pdf',async(event,payload)=>{
    const win=windowForApp()
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame) throw Error('Unknown share request')
    const file=await stagePdf(path.join(app.getPath('temp'),'EasyCommercial-Share'),payload)
    try {await showShare(file)} catch {throw Error('Windows could not open Share for this PDF.')}
    return true
  })
}
module.exports={register,stagePdf,showShare}

