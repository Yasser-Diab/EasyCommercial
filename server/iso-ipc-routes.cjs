const crypto=require('node:crypto');
const {PDFDocument}=require('pdf-lib');
const {fail,str,parse}=require('./certificate-access.cjs');
const ipc=require('./iso-ipc.cjs');
function register(router,{database:db,revision,printInput,branding,renderPdf,project,audit}){
 const projectSetup=require('./iso-ipc-project.cjs');
 router.get('/projects/:projectId/iso-ipc-settings',(req,res)=>{const {project:row}=project(req,'view');res.json(projectSetup.get(db,row.id));});
 router.put('/projects/:projectId/iso-ipc-settings',(req,res)=>{const {project:row,access}=project(req,'manage_settings');res.json(db.transaction(()=>{const saved=projectSetup.save(db,row.id,req.body,access.user);audit(db,access.user,'iso_ipc_document_settings_updated',{projectId:row.id});return saved;}));});
 const source=(req,capability='export')=>{const {row,access}=revision(req,capability),input=printInput(require('./certificate-revisions.cjs').certificateDocumentInput(db,row),access.user,{...req.query,receipts:'1'});return {row,access,input};};
 router.get('/:id/iso-ipc/options',(req,res)=>{const {input,access}=source(req);res.json(ipc.options(db,input,access));});
 router.post('/:id/iso-ipc/attachments',async(req,res,next)=>{try{const {row}=source(req),file=await require('./inspections/assets.cjs').prepare(req.body);if(file.mime!=='application/pdf')fail(400,'Choose a supporting PDF document');const id=crypto.randomUUID();db.run('INSERT INTO cert_ipc_attachments(id,certificate_id,name,mime,content) VALUES(?,?,?,?,?)',[id,row.id,file.name,file.mime,new Uint8Array(file.content)]);res.json({id:'upload:'+id,label:file.name,type:'file'});}catch(error){next(error);}});
 async function output(req,res,next){try{
  const {row,access,input}=source(req),available=ipc.options(db,input,access),requested=req.query.attachments?ipc.selection(req.query.attachments):[];
  if(!Array.isArray(requested)||requested.length>60||new Set(requested).size!==requested.length)fail(400,'Choose up to 60 distinct supporting documents');
  const attachments=[];
  for(const id of requested){const option=available.attachments.find(a=>a.id===id);if(!option)fail(404,'Supporting document not found in this certificate project');let buffer;
   if(id.startsWith('inspection:')){const result=await require('./inspections/report.cjs').artifact(db,access,Number(id.slice(11)),{locale:input.header.locale},branding(),renderPdf);buffer=Buffer.from(result.pdf);}
   else if(id.startsWith('asset:'))buffer=Buffer.from(require('./inspections/assets.cjs').get(db,access,id.slice(6),input.project_id).content);
   else buffer=Buffer.from(db.get('SELECT content FROM cert_ipc_attachments WHERE id=? AND certificate_id=?',[id.slice(7),row.id]).content);
   const doc=await PDFDocument.load(buffer);attachments.push({...option,buffer,pages:doc.getPageCount()});
  }
  const model=ipc.build(db,input,access,req.query,attachments.map(({buffer,...a})=>a));let buffer,pageCount=0,detailPages=0,hasCover=false;
  if(req.params.format==='xlsx'){buffer=await ipc.writeXlsx(model);}else{
   let base;if(model.iso.sections.length){const rendered=await require('./certificate-documents.cjs').renderCertificatePdf(model);base=rendered.buffer;pageCount=rendered.pageCount;detailPages=rendered.detailPages;hasCover=rendered.hasCover;}
   if(attachments.length){const combined=await PDFDocument.create();for(const bytes of [base,...attachments.map(a=>a.buffer)].filter(Boolean)){const pdf=await PDFDocument.load(bytes);for(const page of await combined.copyPages(pdf,pdf.getPageIndices()))combined.addPage(page);}buffer=Buffer.from(await combined.save());pageCount=combined.getPageCount();}else buffer=base;
  }
  const fresh=db.get('SELECT version,status FROM cert_revisions WHERE id=?',[row.id]);if(fresh.version!==row.version||fresh.status!==row.status)fail(409,'The certificate changed during export. Refresh and try again');
  const ext=req.params.format==='xlsx'?'xlsx':'pdf',filename=('ISO-IPC '+model.officialNumber+' - '+model.identities.project).replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ') +'.'+ext;
  res.set({'Cache-Control':'no-store','X-Certificate-Page-Count':String(pageCount),'X-Certificate-Detail-Pages':String(detailPages),'X-Certificate-Has-Cover':hasCover?'1':'0','Content-Disposition':(req.params.format==='preview'?'inline':'attachment')+'; filename="ISO-IPC.'+ext+'"; filename*=UTF-8\'\''+encodeURIComponent(filename),'X-Content-Type-Options':'nosniff'}).type(ext==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buffer);
 }catch(error){next(error);}}
 for(const format of ['preview','pdf','xlsx'])router.get('/:id/iso-ipc/'+format,(req,res,next)=>{req.params.format=format;return output(req,res,next);});
}
module.exports={register};
