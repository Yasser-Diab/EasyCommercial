import {ticketDimensions,ticketContent,ticketContentCss} from './ticket-content.mjs';
import {createRequire} from 'node:module';
import {makeTickets,ticketBatchRanges,ticketSummary} from './domain/tickets.mjs';
import {openingLocation,sourceItem,ticketHeading,compositionDescription} from './opening-presentation.mjs';
const require=createRequire(import.meta.url),QRCode=require('qrcode-svg'),bwip=require('bwip-js'),identities=require('./ticket-identities.cjs');
const {escape:e}=require('../project-operations/reports.cjs');
const safeFont=v=>String(v||'Arial,Tahoma,sans-serif').replace(/[<>;{}]/g,'');
export function ticketSize(input={}){
 const width=Number(input.width??100),height=Number(input.height??50);
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<60||width>300||height<40||height>300)throw Object.assign(new Error('Choose a ticket width from 60–300 mm and height from 40–300 mm'),{status:400});
 const margins=Object.fromEntries(['top','right','bottom','left'].map(edge=>[edge,Number(input.margins?.[edge]??2)]));
 if(Object.values(margins).some(n=>!Number.isFinite(n)||n<0||n>20)||width-margins.left-margins.right<50||height-margins.top-margins.bottom<30)throw Object.assign(new Error('Ticket insets must leave at least 50 × 30 mm for its content'),{status:400});
 return {width:Math.round(width*10)/10,height:Math.round(height*10)/10,margins};
}
export function labelDocument(db,data,context,options,branding){
 const locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en,{width,height,margins}=ticketSize(options.ticket_size),setup={paper:'Custom',orientation:width>height?'landscape':'portrait',width,height,margins:{top:0,right:0,bottom:0,left:0}};
 const snapshot={...data,rev:context.revision||0,job:{reference:data.reference||context.reference,customer:context.customer,project:context.project,status:context.revision?'issued':'draft'}};
 const requested=options.ticket_size?.layout==='shipping'?'shipping':options.ticket_size?.layout==='components'?'all':'frame',summary=ticketSummary(snapshot,requested),range=options.from?{from:options.from,to:options.to}:ticketBatchRanges(snapshot,requested)[0];
 if(summary.unresolved.length)throw Object.assign(new Error('Complete the opening composition and ticket measurements before printing labels'),{status:422});
 const cards=Object.values(makeTickets(snapshot,requested,{...range,lang:locale})).flat();
 if(!cards.length)throw Object.assign(new Error('There are no frame, leaf or subframe tickets in this selection'),{status:422});
 const records=db.transaction(()=>cards.map(c=>{
  const original=data.rows.find(r=>String(r.id)===String(c.qr.openingId)),description=data.results.find(r=>String(r.id)===String(c.qr.openingId))?.opening?.design_description?compositionDescription(data.results.find(r=>String(r.id)===String(c.qr.openingId)),null,locale):original?.label||c.description;
  const location=openingLocation(original,{},sourceItem(context.order_snapshot,{id:c.qr.openingId},original));
  const size=c.memberSize?c.memberSize:c.type==='leaf'?c.leafSize:c.type==='subframe'?c.subframeSize:c.frameSize;
  const identity={v:2,...(context.standalone_id?{standalone:context.standalone_id}:{}),order:context.order_id,revision:Number(context.revision)||0,draft_version:context.revision?0:data.version,opening:c.qr.openingId,kind:requested==='frame'?'opening':c.type,unit:c.unit,member:c.member||c.leaf||0};
  const dimensionRows=ticketDimensions(data.results.find(r=>String(r.id)===String(c.qr.openingId)),locale);
  const record=identities.register(db,identity,{version:2,scope:identity.kind,component_dimensions_mm:dimensionRows,standalone_id:context.standalone_id,order_id:context.order_id,order_reference:context.reference,fabrication_reference:data.reference||context.reference,revision:Number(context.revision)||0,customer_id:context.customer_id,customer_code:context.customer_code,customer:context.customer,project_id:context.project_id,project_code:context.project_code,project:context.project,source_document_id:context.source_document_id,opening_id:c.qr.openingId,source_item_id:original?.item_id,tag:c.tag||'',location,description,finish:original?.color||'',glass:original?.glass||'',kind:c.type,unit:c.unit,member:c.member||c.leaf||null,opening_mm:c.openingSize,component_mm:size||null,draft:c.draft});
  return {card:c,record,description,size,dimensions:dimensionRows,heading:ticketHeading(c.tag,location)};
 }));
 const pair=size=>`<span class="dimension-pair" dir="${locale==='ar'?'rtl':'ltr'}">${size.map(n=>'<bdi dir="ltr">'+e(new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(n))+'</bdi>').join('<span>×</span>')}</span>`;
 const labels=records.map(({card:c,record:r,description,size,dimensions,heading})=>{
  // 220 Code 128 modules including quiet zones. On a 203 dpi thermal
  // printer, 82.5 mm gives each narrow module about three whole dots.
  const barcode=bwip.toSVG({bcid:'code128',text:r.code,height:5.5,includetext:true,textsize:6,textxalign:'center',paddingwidth:10,paddingheight:0,scale:2}).replace('<svg ','<svg preserveAspectRatio="none" ');
  const qr=new QRCode({content:r.code,padding:4,width:90,height:90,ecl:'M'}).svg().replace('<svg ','<svg viewBox="0 0 90 90" ');
  const typeLabel=({opening:t('فتحة','Opening'),frame:t('حلق','Frame'),leaf:t('ضلفة','Leaf'),screen:t('سلك','Screen'),fixed:t('ثابت','Fixed'),blade:t('سكينة','Interlock'),subframe:t('علبة','Subframe')})[r.scope];
  const piece=typeLabel+(r.member?' '+r.member+'/'+c.leaves:'');
  return ticketContent({piece,unit:options.summary_unit,card:c,record:r,heading,description,dimensions,qr,barcode,width,height,margins,locale});
 }).join('');
 const color=/^#[a-f\d]{6}$/i.test(branding.companyNameColor||'')?branding.companyNameColor:'#173f48';
 return {html:`<!doctype html><html lang="${locale}" dir="${locale==='ar'?'rtl':'ltr'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${e(t('تيكت التصنيع','Fabrication tickets'))}</title><style>@page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box}html,body{padding:0;margin:0;width:${width}mm;font-family:${safeFont(branding.bodyFontStack)};background:#fff;color:#142c38;print-color-adjust:exact}.fabrication-label{position:relative;width:${width}mm;height:${height}mm;padding:${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;break-after:page;page-break-after:always;overflow:hidden}.fabrication-label:last-child{break-after:auto;page-break-after:auto}.ticket-body{height:calc(100% - 9mm);display:grid;grid-template-columns:minmax(0,1fr) 13mm;gap:2mm}.ticket-main{min-width:0;display:flex;flex-direction:column;justify-content:flex-start;gap:.6mm}.ticket-tag{display:flex;align-items:baseline;gap:2mm;font-family:${safeFont(branding.headingFontStack)};color:${color}}.ticket-tag strong{font-size:13pt;line-height:1.05;overflow-wrap:anywhere}.ticket-description{font-size:8.5pt;font-weight:700;line-height:1.15;max-height:${Math.max(9,height-43)}mm;overflow:hidden}.ticket-measurement{display:flex;align-items:baseline;justify-content:space-between;gap:2mm;line-height:1.1;border-block:1px solid #b1c7cd;padding-block:.7mm}.ticket-measurement>span{font-size:6.2pt;font-weight:650}.ticket-measurement strong{font-size:14pt;white-space:nowrap;font-variant-numeric:tabular-nums}.dimension-pair{display:inline-flex;gap:.2em;unicode-bidi:isolate;white-space:nowrap}.ticket-opening{font-size:6.5pt;line-height:1.15}.ticket-parties{font-size:6.2pt;line-height:1.2;margin-top:auto;overflow:hidden;max-height:${Math.max(7,height*.2-3)}mm}.ticket-corner{display:flex;flex-direction:column;align-items:center;gap:.6mm;font-size:7pt}.ticket-corner svg{width:12mm;height:12mm}.ticket-corner b{font-size:8pt;color:${color}}.ticket-corner small{font-size:5.8pt}.ticket-draft{color:#9a4216}.ticket-barcode{position:absolute;bottom:${margins.bottom}mm;left:${margins.left}mm;right:${margins.right}mm;height:8mm;background:white}.ticket-barcode svg{display:block;width:100%;height:100%}${ticketContentCss}</style></head><body>${labels}</body></html>`,filename:(data.reference||context.reference)+' - Tickets '+width+'x'+height+'mm.pdf',page_setup:setup,print_options:{inspection_layout:true,landscape:width>height},ticket_codes:records.map(r=>r.record.code)};
}
