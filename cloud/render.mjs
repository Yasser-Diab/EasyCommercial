// EC templates only. No remote URL or client-supplied script rendering endpoint.
import puppeteer from '@cloudflare/puppeteer';
import {Buffer} from 'node:buffer';
import {fitReportSignatures} from '../server/report-signature-layout.cjs';
import {prepareOperationsPrint} from '../server/project-operations/print-layout.cjs';
import {prepareFabricationLabelsPrint} from '../server/fabrication/print-layout.cjs';
import {prepareInspectionPrint} from '../server/inspections/print-layout.cjs';
import {paginateCertificate} from '../server/certificate-document-html.cjs';
import {paginate as payment} from '../server/certificate-studio/html.cjs';
import {paginate as studio} from '../server/studio-pagination.cjs';
import {paginate as ipc} from '../server/iso-ipc.cjs';

export async function render(binding,html,flags={}){
  const browser=await puppeteer.launch(binding);
  try{
    const page=await browser.newPage();
    await page.setViewport({width:1400,height:900});
    // Only embedded resources. No cookies, credentialed requests or navigation.
    await page.setRequestInterception(true);
    page.on('request',r=>/^(data:|about:blank$|blob:)/.test(r.url())?r.continue():r.abort());
    await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; font-src data:; base-uri \'none\'; form-action \'none\'">'+html.replace(/<!doctype[^>]*>/i,''),{waitUntil:'load'});
    await page.evaluate('document.fonts.ready.then(()=>true)');
    await page.evaluate('window.fitReportSignatures=('+fitReportSignatures.toString()+');true');
    let result={},options={printBackground:true,preferCSSPageSize:true,margin:{top:0,right:0,left:0,bottom:0}};
    if(flags.legacy){
      if(!flags.inspection)await page.evaluate('window.fitReportSignatures()');
      for(const fn of [prepareOperationsPrint,prepareFabricationLabelsPrint,...(flags.inspection?[prepareInspectionPrint]:[])])
        await page.evaluate('('+fn.toString()+')()');
      const setup=flags.setup;
      options={...options,format:'A4',landscape:!!flags.landscape,preferCSSPageSize:!!(setup||flags.inspection),
        displayHeaderFooter:!flags.inspection,headerTemplate:'<div></div>',footerTemplate:flags.footer};
      if(!flags.inspection)options.margin=setup?Object.fromEntries(Object.entries(setup.margins).map(([k,v])=>[k,v+'mm'])):
        {top:'0.35in',bottom:'1.35in',left:'0.35in',right:'0.35in'};
    }else{
      const fn=flags.payment?payment:flags.studio?studio:flags.isoIpc?ipc:paginateCertificate;
      result=await page.evaluate('('+fn.toString()+')('+JSON.stringify(flags)+')');
    }
    await page.evaluate('Promise.all(Array.from(document.images,x=>x.decode().catch(()=>{}))).then(()=>true)');
    const buffer=flags.studio==='html'?Buffer.from(await page.content()):Buffer.from(await page.pdf(options));
    return {...result,buffer};
  }finally{await browser.close()}
}
