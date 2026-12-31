'use strict'
// Run with Electron. A hidden, isolated window exercises the production
// preload and native dialog IPC with deterministic responses.
const {app,BrowserWindow,ipcMain}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const root=path.resolve(process.argv[2]||'.')
const dir=fs.mkdtempSync(path.join(app.getPath('temp'),'ec-input-check-'))
app.setPath('userData',dir)
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,webPreferences:{preload:path.join(root,'electron/preload.cjs'),contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
 const answers=[0,1,0]
 const calls=[]
 const dialog={async showMessageBox(parent,options){
   assert.equal(parent,win)
   calls.push(options)
   await new Promise(r=>setTimeout(r,25))
   return {response:answers.shift()}
 }}
 require(path.join(root,'electron/input-focus.cjs')).register({ipcMain,dialog,windowForApp:()=>win})
 await win.loadURL('data:text/html,<html lang="en"><input id="a"><input id="b"></html>')
 const code=require('esbuild').buildSync({entryPoints:['src/input-focus.js'],bundle:true,write:false,globalName:'inputs',format:'iife'}).outputFiles[0].text
 const contents=win.webContents
 const results=await contents.executeJavaScript(code+';inputs.installInputFocus();a.focus();a.value="123";a.setSelectionRange(1,1);[confirm("Remove?"),confirm("Delete?"),alert("OK"),a.selectionStart]')
 assert.deepEqual(results.slice(0,2),[false,true])
 assert.equal(results[3],1)
 assert.equal(calls.length,3)
 assert.equal(calls[0].defaultId,0)
 assert.equal(calls[0].buttons[0],'Cancel')
 assert.equal(await contents.executeJavaScript('priceOfferDesktop.restoreInputFocus()'),false)
 await contents.executeJavaScript('a.remove();b.focus();')
 await contents.insertText('123')
 assert.equal(await contents.executeJavaScript('b.value'),'123')
 assert.equal(win.isVisible(),false)
 console.log('Electron dialog cancel, confirm, alert, caret, removed field and hidden-window guard passed')
 win.destroy()
 app.exit(0)
}).catch(err=>{console.error(err);app.exit(1)})

