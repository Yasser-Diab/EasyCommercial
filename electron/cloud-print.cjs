// Rendering only. No database connection, listening server, or filesystem
// path is supplied by a remote request.
const {renderCertificatePdf}=require('../server/certificate-documents.cjs');
const files=require('../server/studio-files.cjs');
const {PDFDocument}=require('pdf-lib');
async function render(job){
  if(!['pdf','html','certificate'].includes(job?.type)||typeof job.html!=='string'||Buffer.byteLength(job.html)>24*1024*1024)
    throw Error('Invalid print request');
  const certificate=job.type==='certificate';
  const result=await renderCertificatePdf({cloudPrint:true,studio:certificate?undefined:job.type,studioHtml:job.html,
    receipts:[],printOptions:certificate?job.options:null});
  if(result.warnings?.some(w=>/overflow|تجاوز/.test(w)))throw Error(result.warnings.join(' · '));
  let {buffer,pageCount,detailPages,hasCover}=result;
  if(!certificate&&job.type==='pdf')buffer=await files.pdf(result,job.attachments||[],job.bookmarks);
  if(certificate&&job.files?.length){
    const doc=await PDFDocument.load(buffer);
    for(const file of job.files){
      const src=await PDFDocument.load(Buffer.from(file.pdf,'base64'));
      for(const page of await doc.copyPages(src,src.getPageIndices()))doc.addPage(page);
    }
    buffer=Buffer.from(await doc.save());
    pageCount=doc.getPageCount();
  }
  return {buffer,pageCount,detailPages,hasCover};
}
module.exports={render};
