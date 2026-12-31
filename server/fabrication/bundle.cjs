const crypto=require('node:crypto'),JSZip=require('jszip'),ExcelJS=require('exceljs');
const {fail}=require('../certificate-access.cjs');
const jobs=new Map();
const ownerKey=order=>(order.standalone?'standalone:':'wo:')+order.id;
function visible(job){return {id:job.id,state:job.state,completed:job.completed,total:job.total,error:job.error,filename:job.filename};}
function find(id,user,order){const job=jobs.get(id);if(!job||job.user!==user.id||job.order!==ownerKey(order))fail(404,'Fabrication export not found');return job;}
async function spreadsheet(snapshot,requestedUnit){
 const {outputUnit,outputMeasure}=await import('./domain/output-units.mjs');
 const unit=outputUnit(requestedUnit),value=v=>v==null||v===''?null:Number.isFinite(Number(v))?Number(outputMeasure(v,unit)):v;
 const {catalogueSystemName}=await import('./profile-names.mjs');
 const book=new ExcelJS.Workbook();book.creator='Easy Commercial';
 const {orderPlans,groupCuts,ranges}=await import('./bar-report.mjs');
 const cuts=book.addWorksheet('Order by profile'),stock=book.addWorksheet('Stock plans');
 cuts.addRow(['System','Profile','Finish','Revision','Method','Cut ID','Member','Length '+unit,'Quantity','Angles','Total length '+unit,'Status']);
 stock.addRow(['System','Profile','Finish','Revision','Method','Bars','Repeats','Stock '+unit,'Sequence (cut IDs)','Kerf '+unit,'Trim '+unit,'Reusable '+unit,'Scrap tail '+unit]);
 for(const {system,entries,unplaced} of orderPlans(snapshot.results,snapshot.stock)){
  for(const entry of entries){
   const meta=[catalogueSystemName(system),entry.code,entry.finish,entry.revision??'',entry.method??''];
   const {totals,patterns}=groupCuts(entry);
   for(const c of totals)cuts.addRow([...meta,c.id,c.dir,value(c.length),c.qty,c.angle,value(c.qty*c.length),'Allocated']);
   for(const {numbers,bar,sequence} of patterns)stock.addRow([...meta,ranges(numbers),numbers.length,value(entry.stock),sequence.map(c=>c.id).join(' → '),value(bar.kerf),value(bar.trim),value(bar.reusable?bar.rest:0),value(bar.reusable?0:bar.rest)]);
  }
  for(const c of unplaced)cuts.addRow([catalogueSystemName(system),c.code,'','','','','',value(c.length),c.quantity,c.angle,'',c.reason]);
 }
 for(const sheet of [cuts,stock]){
   sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];
   sheet.columns.forEach((col,i)=>{col.width=i===8&&sheet===stock?52:20;col.alignment={wrapText:true};});
 }

 for(const [title,type] of [['Profile cuts','Profile'],['Glass order','Glazing'],['Accessories','Accessory']]){
  const sheet=book.addWorksheet(title);sheet.addRow(['Tag','System','Finish','Glass specification','Description','Supplier code','Width / length '+unit,'Height '+unit,'Count','Unit','Cut angles','Group']);
  for(const r of snapshot.results)for(const p of r.lines)if(!p.excluded&&p.type===type)sheet.addRow([r.tag,catalogueSystemName(r.opening.selection.system),r.opening.color||'',r.opening.glass||'',p.name,p.code||'',value(p.first),value(p.second),p.total,p.unit==='mm'?unit:p.unit,p.angle||'',p.group||'']);
  sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter={from:'A1',to:'L1'};sheet.columns.forEach((c,i)=>{c.width=[20,28,20,32,42,22,22,18,14,16,18,16][i];});
 }
 const costSheet=book.addWorksheet('Material costs');costSheet.addRow(['Tag','Material','Code','Quantity','Unit','Catalogue kg/m','Net kg','Unit price','Cost','Currency']);
 const glassSheet=book.addWorksheet('Glass layers');glassSheet.addRow(['Tag','Glazing description','Layer','Company','Brand','Reference','Colour','Thickness mm','Quantity','Unit','Price','Cost','Currency']);
 for(const r of snapshot.results)for(const c of r.costing?.lines||[]){costSheet.addRow([r.tag,c.label,c.code||'',c.length_m??c.area_m2??c.quantity,c.kind==='profile'?'lm':c.unit||'m²',c.weight_per_meter,c.weight_kg,c.price,c.cost,c.currency]);if(c.kind==='glass')for(const l of c.details||[])glassSheet.addRow([r.tag,c.label,l.kind,l.company,l.brand,l.reference,l.color,l.thickness_mm,l.quantity,l.unit,l.price,l.cost,l.currency]);}
 for(const sheet of [costSheet,glassSheet]){sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach(c=>{c.width=22;});}
 return book.xlsx.writeBuffer();
}
function start({service,db,current,options,branding,renderPdf,user}){
 for(const [id,job] of jobs)if(Date.now()-job.created>30*60*1000&&job.state!=='running')jobs.delete(id);
 if([...jobs.values()].some(j=>j.user===user.id&&j.state==='running'))fail(409,'A fabrication file package is already being prepared');
 const snapshot=service.outputSnapshot(db,current,options);
 if(!snapshot.results.length||snapshot.results.some(r=>r.issues?.length))fail(422,'Calculate and review every opening before preparing all workshop files');
 const batches=service.outputTicketBatches(snapshot,{reference:current.reference,revision:options.revision,ticket_size:options.ticket_size});
 const work=['assembly-summary','appendix','accessory-appendix','cutting','optimization','glass','accessories','materials'].map(kind=>({kind})).concat(batches.map(range=>({kind:'tickets',...range})));
 // Build HTML while this database snapshot is current. Rendering can continue
 // in the background without reading changing drafts between documents.
 const pages=work.map(item=>service.output(db,current,{...options,...item},branding,snapshot));
 const id=crypto.randomUUID(),job={id,user:user.id,order:ownerKey(current),created:Date.now(),state:'running',completed:0,total:pages.length+1,filename:(snapshot.reference||current.reference)+' - Workshop files.zip'};jobs.set(id,job);
 setImmediate(async()=>{try{
  const zip=new JSZip();let sequence=0;
  for(const page of pages){sequence++;const pdf=await require('./render-document.cjs').renderDocument(page,renderPdf,{report_language:options.locale==='ar'?'ar':'en',prepared_by:user.display_name||user.username});zip.file(String(sequence).padStart(2,'0')+' - '+page.filename,pdf);job.completed++;}
  zip.file('Cutting and material orders.xlsx',await spreadsheet(snapshot,options.summary_unit));job.completed++;job.bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});job.state='ready';
 }catch(error){job.state='error';job.error=error.message;}});
 return visible(job);
}
module.exports={start,status:(id,user,order)=>visible(find(id,user,order)),download(id,user,order){const job=find(id,user,order);if(job.state!=='ready')fail(409,'The file package is not ready');return job;}};
