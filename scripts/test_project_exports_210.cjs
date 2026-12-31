const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
module.exports=async({db,origin,user,project,document})=>{
 const context=require('../server/report-export-context.cjs'),files=require('../electron/project-export-files.cjs');
 const expected=context.resolve(db,{path:'/api/documents/invoice/pdf',query:{document_id:document}});assert.ok(expected.key.endsWith('|project:'+project.id));assert.equal(expected.folder,'Invoices');assert.equal(expected.name,project.name);
 assert.equal(context.resolve(db,{path:'/api/project-operations/projects/'+project.id+'/orders/99/shipments/55/pdf',body:{kind:'loading'}}).folder,'Delivery notes');
 const response=await fetch(origin+'/api/documents/invoice/xlsx?document_id='+document,{headers:{Authorization:'Bearer '+user.certificate_session}});assert.equal(response.status,200);assert.equal(JSON.parse(decodeURIComponent(response.headers.get('X-Project-Export'))).key,expected.key);await response.arrayBuffer();
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'project-exports-210-')),handlers={},key='server|project:'+project.id;let settings={reportSaveDirectory:path.join(dir,'Default exports')};
 try{
  files.register({ipcMain:{handle:(name,fn)=>handlers[name]=fn},dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[dir]})},mainWindow:()=>null,read:()=>settings,update:patch=>settings={...settings,...patch}});
  assert.equal(files.destination(settings,{projectExportKey:key,fileName:'test.pdf'}).directory,path.join(settings.reportSaveDirectory,'Project reports'),'No project folder uses the Settings default');
  await handlers['project-export-folder:choose'](null,{key,name:project.name});assert.equal(handlers['project-export-folder:get'](null,{key}).directory,dir);
  const delivery=files.destination(settings,{projectExportKey:key,documentFolder:'Delivery notes',fileName:'Delivery.pdf'}),loading=files.destination(settings,{projectExportKey:key,documentFolder:'Loading orders',fileName:'Loading.pdf'});assert.notEqual(delivery.directory,loading.directory);assert.equal(path.dirname(delivery.directory),dir);
  const target=path.join(delivery.directory,delivery.fileName)
  files.replaceFile(target,'older export');files.replaceFile(target,'latest export')
  assert.throws(()=>files.replaceFile(target,Buffer.alloc(0)))
  assert.equal(fs.readFileSync(target,'utf8'),'latest export')
  assert.deepEqual(fs.readdirSync(delivery.directory),['Delivery.pdf'])
  const batch={batch:true,customerName:'Client',projectName:'Site',documentFolder:'Delivery notes',projectExportKey:key}
  assert.equal(files.destination(settings,batch).directory,delivery.directory)
  assert.equal(files.destination({},batch,dir).directory,path.join(dir,'Client','Site','Delivery notes'))
  assert.equal(files.destination({reportSaveDirectory:dir},{...batch,projectName:'..'}).directory,path.join(dir,'Client','Delivery notes'))
  assert.equal(files.destination(settings,{projectExportKey:key,documentFolder:'../../escape',fileName:'../bad.pdf'}).directory,path.join(dir,'Project reports'));
  handlers['project-export-folder:clear'](null,{key});assert.equal(files.destination(settings,{projectExportKey:key,fileName:'test.pdf'}).directory,path.join(settings.reportSaveDirectory,'Project reports'));assert.equal(files.destination({}, {projectExportKey:key,fileName:'test.pdf'}),null);
  console.log('210 export folders: project identity, response metadata, separate document folders, persistent selection, safe replacement and batch routing and Settings default-folder fallback passed.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
};
