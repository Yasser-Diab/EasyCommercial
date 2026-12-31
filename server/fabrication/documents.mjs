import {createRequire} from 'node:module';
import {partGroup} from './domain/locale.mjs';
import {barReport} from './bar-report.mjs';
import {outputMeasure,outputUnitLabel} from './domain/output-units.mjs';
import {accessoryTakeoff} from './domain/orders.mjs';
import {glassTakeoff,ticketBatchRanges} from './domain/tickets.mjs';
import {arabicBrief} from './profile-library.mjs';
import {materialReport} from './material-report.mjs';
const require=createRequire(import.meta.url);
export const documentKinds=['assembly-summary','assembly','appendix','accessory-appendix','cutting','optimization','glass','accessories','materials','tickets'];
export function ticketSnapshot(data,context){return {...data,rev:context.revision||0,job:{reference:data.reference||context.reference,customer:context.customer,project:context.project,status:context.revision?'issued':'draft'}};}
export function ticketBatches(data,context){return ticketBatchRanges(ticketSnapshot(data,context),context.ticket_size?.layout==='shipping'?'shipping':context.ticket_size?.layout==='components'?'all':'frame');}
export function extraDocument(data,context,options){
 if(['cutting','appendix'].includes(options.kind))return cuttingList(data,options);
 if(options.kind==='materials'&&data.results.some(r=>r.costing))return materialReport(data,options);
 const {escape:e,row,grid,dimensionPair}=require('../project-operations/reports.cjs'),locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en;
 const fmt=v=>v==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(v),size=(w,h)=>dimensionPair([outputMeasure(w,options.summary_unit),outputMeasure(h,options.summary_unit)],locale);
 const name=p=>t(p.nameAr||arabicBrief({label:p.name,role:partGroup(p)}),p.nameEn||p.name);
 const table=(head,rows)=>'<table><thead>'+row(head,'th')+'</thead><tbody>'+rows.map(c=>row(c)).join('')+'</tbody></table>';
 if(options.kind==='glass'){
  const glass=glassTakeoff(data.results);return {title:t('طلب الزجاج','Glass order'),body:glass.groups.map(g=>'<section class="fab-opening"><h3>'+e(g.spec||t('زجاج','Glass'))+'</h3>'+table(['Tag',t('البيان','Description'),t('العرض × الارتفاع ','Width × height ')+outputUnitLabel(options.summary_unit,locale),t('العدد','Count'),t('المساحة م²','Area m²')],g.members.map(p=>[p.tag,t(p.group==='fixedGlass'?'زجاج الثابت':'زجاج الضلفة',p.label),size(p.width,p.height),fmt(p.total),p.curved?t('حسب الرسم','Per drawing'):fmt(p.width*p.height*p.total/1e6)]))+grid([[t('إجمالي العدد','Total count'),g.count],[t('المساحة م²','Area m²'),fmt(g.area)]])+'</section>').join('')+(glass.pending.length?'<p>'+e(t('بنود زجاج تحتاج استكمال: ','Incomplete glass items: ')+glass.pending.length)+'</p>':'')};
 }
 if(options.kind==='accessories'){
  const parts=accessoryTakeoff(data.results);return {title:t('طلب الإكسسوارات والمستهلكات','Accessories and consumables order'),body:table(['Tag',t('البيان','Description'),t('كود المورد','Supplier code'),t('الكمية','Quantity'),t('الوحدة','Unit')],parts.map(p=>[p.tags.join(' · '),name(p),p.code||'',fmt(p.totalLength!=null?p.totalLength/1000:p.total),p.totalLength!=null?t('م.ط','l.m'):p.unit||t('عدد','pcs')]))};
 }
 if(options.kind==='optimization')return barReport(data,context,options);
 return null;
}
export const documentCss=`.summary-context{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3mm;margin-block:3mm;font-size:11pt}.summary-context>div{min-width:0}.summary-context small{display:block;font-weight:700;font-size:10pt;color:#405467}.fab-opening{break-inside:avoid}.fab-opening.fab-cut-group{break-inside:auto}th{overflow-wrap:normal;word-break:normal}td{white-space:pre-line}`;
import {cuttingList} from './cutting-list.mjs';
