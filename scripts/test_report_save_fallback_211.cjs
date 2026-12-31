const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'report-save-211-')),source=fs.readFileSync(path.resolve('electron/main.cjs'),'utf8'),start=source.indexOf("ipcMain.handle('save-report-file'"),end=source.indexOf("ipcMain.handle('start-local-server'",start),handlers={};let dialogs=0,settings={reportSaveDirectory:path.join(root,'Settings default'),projectExportDirectories:{}};
 try{
  vm.runInNewContext(source.slice(start,end),{ipcMain:{handle:(name,fn)=>handlers[name]=fn},readDesktopSettings:()=>settings,safeReportFileName:name=>path.basename(name),reportFolderForType:type=>type==='invoice'?'Invoices':'Reports',require:createRequire(path.resolve('electron/main.cjs')),fs,path,Buffer,dialog:{showSaveDialog:async()=>{dialogs++;return {canceled:true};}},mainWindow:null,app:{getPath:()=>root},updateDesktopSettings:()=>{},shell:{openPath:async()=>''}});
  const save=handlers['save-report-file'],payload={projectExportKey:'project-211',documentFolder:'Delivery notes',fileName:'Delivery.pdf',bytes:Buffer.from('test bytes'),format:'pdf'};
  let result=await save(null,payload);assert.equal(result.savedPath,path.join(settings.reportSaveDirectory,'Delivery notes','Delivery.pdf'));assert.equal(dialogs,0);assert.equal(fs.readFileSync(result.savedPath,'utf8'),'test bytes');
  result=await save(null,payload);assert.equal(path.basename(result.savedPath),'Delivery (2).pdf');assert.equal(dialogs,0);
  settings.projectExportDirectories['project-211']=path.join(root,'Project override');result=await save(null,payload);assert.equal(result.savedPath,path.join(root,'Project override','Delivery notes','Delivery.pdf'));assert.equal(dialogs,0);
  delete settings.projectExportDirectories['project-211'];result=await save(null,{...payload,projectExportKey:null,reportType:'invoice',documentFolder:null,fileName:'Invoice.pdf'});assert.equal(result.savedPath,path.join(settings.reportSaveDirectory,'Invoices','Invoice.pdf'));assert.equal(dialogs,0);
  settings.reportSaveDirectory='';result=await save(null,payload);assert.equal(result.canceled,true);assert.equal(dialogs,1);
  console.log('Real save-report-file handler: Settings default without project override, project precedence, no dialogs when configured, collision-safe names, non-project reports and unset-folder Save As passed.');
 }finally{assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
