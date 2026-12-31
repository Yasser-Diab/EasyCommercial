import {createRequire} from 'node:module';
import {optimizeCuts} from './domain/nesting.mjs';
const require=createRequire(import.meta.url);
export function materialReport(data,options){
 const {row,grid}=require('../project-operations/reports.cjs'),locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en;
 const fmt=n=>n==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(n),net=[],lookup=new Map(),systems=new Map();
 for(const r of data.results){
  const system=r.opening.selection.system;systems.set(system,[...(systems.get(system)||[]),r]);
  for(const c of r.costing?.lines||[]){
   if(c.kind==='glass')for(const l of c.details||[])net.push([r.tag,l.label,fmt(l.quantity),l.unit,'—',fmt(l.price),l.cost==null?t('غير مسعر','Unpriced'):fmt(l.cost)+' '+l.currency]);
   else {net.push([r.tag,c.code||c.label,fmt(c.length_m??c.quantity),c.kind==='profile'?'lm':c.unit,fmt(c.weight_kg),fmt(c.price),c.cost==null?t('غير مسعر','Unpriced'):fmt(c.cost)+' '+c.currency]);if(c.kind==='profile')lookup.set(system+'|'+c.code,c);}
  }
 }
 const stock=[];
 for(const [system,results] of systems){const plan=optimizeCuts(results,data.stock?.[system]||{});for(const entry of plan.entries){
  const c=lookup.get(system+'|'+entry.code),metres=entry.stock*entry.plan.length/1000,weight=c?.weight_per_meter==null?null:metres*c.weight_per_meter,cost=c?.unit==='lm'&&c.price!=null?metres*c.price:weight!=null&&c?.price!=null?weight*c.price:null;
  stock.push([system,entry.code,entry.finish,entry.plan.length,fmt(entry.stock/1000),fmt(metres),fmt(weight),fmt(entry.scrap/1000),fmt(entry.remnant/1000),cost==null?t('غير مسعر','Unpriced'):fmt(cost)+' '+c.currency]);
 }}
 const table=(headers,rows)=>'<table><thead>'+row(headers,'th')+'</thead><tbody>'+rows.map(c=>row(c)).join('')+'</tbody></table>';
 return {css:'.material-flow{break-inside:auto;page-break-inside:auto}.material-flow h3{break-after:avoid}.material-flow thead{display:table-header-group}.material-flow tr{break-inside:avoid}.summary-context{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3mm;margin-block:3mm}.summary-context small{display:block;font-weight:700}',title:t('حصر وتكلفة خامات التصنيع','Manufacturing materials and costs'),body:'<section class="material-flow"><h3>'+t('صافي الخامات المستخدمة','Net materials used')+'</h3>'+table(['Tag',t('الخامة / الكود','Material / code'),t('الكمية','Quantity'),t('الوحدة','Unit'),t('الوزن كجم','Weight kg'),t('سعر الوحدة','Unit price'),t('التكلفة','Cost')],net)+'</section><section class="material-flow"><h3>'+t('خامات الشراء حسب خطة القص','Purchased stock from the cutting plan')+'</h3>'+table([t('النظام','System'),t('الكود','Code'),t('اللون','Finish'),t('الأعواد','Bars'),t('طول العود م','Bar length m'),t('إجمالي م','Total m'),t('الوزن كجم','Weight kg'),t('هالك م','Scrap m'),t('متبقي صالح م','Reusable m'),t('التكلفة','Cost')],stock)+'</section>'+grid([[t('أوزان القطاعات','Profile weights'),t('من الكتالوج فقط؛ الوزن غير المتاح لا يُحسب صفراً.','Catalogue only; missing weights are not treated as zero.')],[t('حساب الزجاج والدبل','Glass and spacer pricing'),t('الزجاج وPVB بالمتر المربع، والاسبيسر بالمتر الطولي.','Glass and PVB per square metre; spacers per linear metre.')]])};
}
