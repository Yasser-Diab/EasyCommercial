import {axis} from './summary-components.mjs';
import {createRequire} from 'node:module';
import {catalogueCode} from './profile-identities.mjs';
import {catalogueSystemName} from './profile-names.mjs';
import {optimizeCuts} from './domain/nesting.mjs';
import {outputUnitLabel,outputMeasure} from './domain/output-units.mjs';
const {escape:e,row}=createRequire(import.meta.url)('../project-operations/reports.cjs');

export function orderPlans(results,stock={}){
 const systems=new Map();
 for(const r of results){
   const system=r.opening.selection?.system||'';
   if(!systems.has(system))systems.set(system,[]);
   const lines=r.lines.filter(l=>l.type==='Profile'&&!l.excluded)
    .map(l=>({...l,code:catalogueCode(system,l.code||'')}));
   systems.get(system).push({...r,lines});
 }
 return [...systems].map(([system,rows])=>{
   const config=stock[system]||{},profiles={};
   for(const [code,v] of Object.entries(config.profiles||{})){
     const canonical=catalogueCode(system,code).trim().toUpperCase();
     if(profiles[canonical]&&JSON.stringify(profiles[canonical])!==JSON.stringify(v))throw new Error('Check conflicting stock settings for '+canonical);
     profiles[canonical]=v;
   }
   return {system,...optimizeCuts(rows,{...config,profiles})};
 });
}
const direction=name=>({width:'H',height:'V'})[axis({name})]||'';
export function groupCuts(entry){
 const totals=new Map(),patterns=new Map();
 for(const bar of entry.plan){
   const sequence=bar.cuts.map(c=>{
     const dir=direction(c.direction),angle=String(c.angle||'').replace(/\s/g,'');
     const key=JSON.stringify([c.length,dir,angle]);
     if(!totals.has(key))totals.set(key,{id:totals.size+1,length:c.length,dir,angle,qty:0});
     const cut=totals.get(key);cut.qty++;return cut;
   });
   const key=sequence.map(c=>c.id).join('.');
   if(!patterns.has(key))patterns.set(key,{sequence,bar,numbers:[]});
   patterns.get(key).numbers.push(bar.number);
 }
 return {totals:[...totals.values()],patterns:[...patterns.values()]};
}
export function ranges(numbers){
 const runs=[];
 for(const n of numbers){
   const last=runs.at(-1);
   if(last&&n===last[1]+1)last[1]=n;
   else runs.push([n,n]);
 }
 return runs.map(([a,b])=>a===b?String(a):a+'–'+b).join(', ');
}
export function barReport(data,context,options){
 const ar=options.locale==='ar',t=(a,b)=>ar?a:b;
 const unit=outputUnitLabel(options.summary_unit,options.locale),m=v=>outputMeasure(v,options.summary_unit);
 const table=(head,body)=>'<table><thead>'+row(head,'th')+'</thead><tbody>'+body.map(r=>row(r)).join('')+'</tbody></table>';
 let count=0,pieces=0,loss=0,reuse=0,blocked=0;
 const sections=orderPlans(data.results,context.stock).map(({system,entries,unplaced})=>{
   blocked+=unplaced.length;
   const groups=entries.map(entry=>{
     const {totals,patterns}=groupCuts(entry),qty=totals.reduce((a,c)=>a+c.qty,0);
     count+=entry.plan.length;pieces+=qty;loss+=entry.scrap;reuse+=entry.remnant;
     const title=[catalogueSystemName(system),entry.code,entry.finish,entry.method,entry.revision?'R'+entry.revision:''].filter(Boolean).join(' · ');
     const head='<h3><bdi>'+e(title)+'</bdi> · '+entry.plan.length+' '+t('عود','bars')+' · '+qty+' '+t('قطعة','pieces')+'</h3>';
     const notes='<p>'+e([t('الوحدة ','Unit ')+unit,t('العود ','Stock ')+m(entry.stock),t('سمك القطع ','Kerf ')+m(entry.kerf),t('تهذيب كل طرف ','Trim per end ')+m(entry.endTrim),t('أقل متبقٍ صالح ','Keep from ')+m(entry.reuse),t('إجمالي الهالك ','Total waste ')+m(entry.scrap),t('صالح للاستخدام ','Reusable ')+m(entry.remnant)].join('   ·   '))+'</p>';
     const demand=table(['#',t('الطول','Length'),t('العدد','Quantity'),t('الاتجاه','Member'),t('زوايا القص','Angles'),t('إجمالي الطول','Total length')],totals.map(c=>[c.id,m(c.length),c.qty,c.dir==='H'?t('رؤوس','Heads'):c.dir==='V'?t('قوائم','Stiles'):'—',c.angle||'—',m(c.length*c.qty)]));
     const diagrams=patterns.map(({sequence,numbers,bar})=>{
       const segment=(type,len,txt='')=>len?'<span class="bar-'+type+'" style="width:'+(len*100/entry.stock)+'%">'+e(txt)+'</span>':'';
       const trim=segment('trim',entry.endTrim),tail=segment(bar.reusable?'keep':'trim',bar.rest,bar.rest/entry.stock>.093?m(bar.rest):'');
       const cuts=sequence.map(c=>segment('piece',c.length,c.length/entry.stock>.093?m(c.length):'')+segment('kerf',entry.kerf)).join('');
       const ops=[];
       for(const c of sequence){if(ops.at(-1)?.id===c.id)ops.at(-1).n++;else ops.push({...c,n:1});}
       return '<div class="bar-row"><strong>'+e(entry.code)+' · '+t('الأعواد','Bars')+' <bdi>'+ranges(numbers)+'</bdi>  ('+numbers.length+')</strong><div class="bar-graphic" dir="ltr">'+trim+cuts+tail+trim+'</div><div dir="ltr">'+ops.map(c=>'<bdi>#'+c.id+'  '+m(c.length)+(c.n>1?' × '+c.n:'')+'</bdi>').join(' → ')+'</div><div>'+e([t('فاقد القطع ','Kerf loss ')+m(bar.kerf),t('التهذيب ','Trims ')+m(bar.trim),(bar.reusable?t('متبقٍ صالح ','Reusable tail '):t('هالك الطرف ','Scrap tail '))+m(bar.rest)+' '+unit].join(' · '))+'</div></div>';
     }).join('');
     return '<section class="order-bars">'+head+notes+demand+diagrams+'</section>';
   }).join('');
   return groups+(unplaced.length?'<section class="order-bars"><h3>'+e(system)+' · '+t('لم توزع على الأعواد','Unallocated cuts')+'</h3>'+table([t('الكود','Code'),t('الطول','Length'),t('العدد','Quantity'),t('السبب','Reason')],unplaced.map(c=>[c.code||'—',m(c.length),c.quantity,c.reason==='tooLong'?t('أطول من المتاح','Exceeds stock'):t('بيانات غير مكتملة','Incomplete')]))+'</section>':'');
 }).join('');
 const summary=[count+' '+t('عود','bars'),pieces+' '+t('قطعة موزعة','allocated cuts'),t('الهالك ','Waste ')+m(loss)+' '+unit,t('متبقٍ صالح ','Reusable ')+m(reuse)+' '+unit].join('  ·  ');
 return {title:t('توزيع القطع على الأعواد','Stock cutting optimisation'),body:'<h3>'+e(summary)+'</h3>'+(blocked?'<strong class="fab-issues">'+t('الخطة غير مكتملة. راجع القطع غير الموزعة قبل القص.','Incomplete plan. Review unallocated cuts before cutting.')+'</strong>':'')+sections,
 css:`.order-bars{margin:5mm 0;font-size:11pt;break-inside:auto}.order-bars h3{color:#183952;margin:2mm 0;border-top:1pt solid #996e2f;padding-top:2mm}.order-bars h3,.order-bars p{break-after:avoid}.order-bars table{width:100%;border-collapse:collapse}.order-bars th,.order-bars td{border:.5pt solid #b1c6ce;font-size:11pt;padding:1mm;text-align:center}.order-bars th{background:#dce9ee}.order-bars thead{display:table-header-group}.order-bars tr,.bar-row{break-inside:avoid}.bar-row{margin:3mm 0;padding:2mm;border:1px solid #bbcdd2;line-height:1.45;overflow-wrap:anywhere}.bar-graphic{display:flex;border:.6pt solid #305465;margin:1mm 0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.bar-graphic span{flex-shrink:0;height:8mm;line-height:8mm;overflow:hidden;text-align:center;font-size:11pt;font-weight:700;box-sizing:border-box}.bar-piece{background:#d7e8ef;box-shadow:inset -1px 0 #486c7c}.bar-keep{background:#c6ecda}.bar-kerf{background:#122f3e}.bar-trim{background:#efcfaa}`};
}
