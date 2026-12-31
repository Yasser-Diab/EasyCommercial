const path=require('node:path'),fs=require('node:fs');
const folders=new Set(Object.values(require('../server/report-export-context.cjs').folders).concat('Project reports'));
function safePart(raw,fallback){
 const part=String(raw||'').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'_').trim().replace(/[. ]+$/,'')
 if(!part||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))return fallback
 return part
}
function destination(settings,payload,documents){
 const project=payload.projectExportKey&&settings.projectExportDirectories?.[payload.projectExportKey]
 const root=project||settings.reportSaveDirectory||(payload.batch&&documents)
 if(!root||(!payload.projectExportKey&&!payload.batch&&!folders.has(payload.documentFolder)))return null
 const groups=[]
 if(payload.batch&&!project){
   const customer=safePart(payload.customerName,'')
   const name=safePart(payload.projectName,'')
   if(customer)groups.push(customer)
   if(name&&name!==customer)groups.push(name)
   if(!groups.length)throw Error('A project or customer is required for Save all')
 }
 const folder=folders.has(payload.documentFolder)?payload.documentFolder:'Project reports'
 const directory=path.join(path.resolve(root),...groups,folder)
 return {directory,fileName:safePart(payload.fileName,'report.pdf')}
}
// A failed write (or a locked destination) must leave the existing export intact.
function replaceFile(target,bytes){
 if(!bytes?.length)throw Error('The generated report file is empty.')
 const directory=path.dirname(target)
 fs.mkdirSync(directory,{recursive:true})
 const temporary=path.join(directory,'.ec-'+require('node:crypto').randomUUID()+'.tmp')
 try{
   fs.writeFileSync(temporary,bytes,{flag:'wx',flush:true})
   fs.renameSync(temporary,target)
 }finally{
   try{fs.unlinkSync(temporary)}catch(e){if(e.code!=='ENOENT')throw e}
 }
}
function register({ipcMain,dialog,mainWindow,read,update}){
 ipcMain.handle('project-export-folder:get',(_e,{key}={})=>({directory:read().projectExportDirectories?.[String(key)]||'',defaultDirectory:read().reportSaveDirectory||''}));
 ipcMain.handle('project-export-folder:choose',async(_e,{key,name}={})=>{key=String(key||'').slice(0,1000);if(!key)throw new Error('Choose a project first');const selected=await dialog.showOpenDialog(mainWindow(),{title:'Choose export folder — '+String(name||'Project').slice(0,200),properties:['openDirectory','createDirectory']});if(selected.canceled||!selected.filePaths[0])return {canceled:true};const directory=path.resolve(selected.filePaths[0]);update({projectExportDirectories:{...read().projectExportDirectories,[key]:directory}},{apply:false});return {directory};});
 ipcMain.handle('project-export-folder:clear',(_e,{key}={})=>{const directories={...read().projectExportDirectories};delete directories[String(key)];update({projectExportDirectories:directories},{apply:false});return {directory:''};});
}
module.exports={destination,replaceFile,safePart,register};
