import {createRequire} from 'node:module';
import {partGroup,partGroups} from './domain/locale.mjs';
import {arabicBrief} from './profile-library.mjs';
import {componentAssemblies} from './summary-components.mjs';
import {compositionDescription,openingLocation,sourceItem} from './opening-presentation.mjs';
const require=createRequire(import.meta.url),{escape:e}=require('../project-operations/reports.cjs');
const order=['frame','fixed','leaf','leafGlass','fixedGlass','screen','trim','subframe','middle','bead','other'];
export function assemblySummary(data,options,orderSnapshot){
 const locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en,unit=['mm','m'].includes(options.summary_unit)?options.summary_unit:'cm',factor={mm:1,cm:10,m:1000}[unit];
 const fmt=n=>n==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:6}).format(n/factor),num=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(n);
 const grouped=new Map();
 for(const result of data.results){
  const parts=result.lines.filter(p=>!p.excluded&&['Profile','Glazing'].includes(p.type)&&partGroup(p)!=='blade'),codes=[...new Set(parts.map(p=>[partGroup(p),p.code||'',p.name].join('|')))];
  const key=JSON.stringify([result.opening?.selection?.system,result.opening?.color||'',result.opening?.glass||'']);const group=grouped.get(key)||{results:[],parts:[]};group.results.push(result);group.parts.push(...parts);grouped.set(key,group);
 }
 let widest=0;
 const body=[...grouped.values()].map(group=>{
  const roles=order.filter(role=>group.parts.some(p=>partGroup(p)===role));
  const descriptors=roles.map(role=>{
   const parts=group.parts.filter(p=>partGroup(p)===role),glass=parts[0].type==='Glazing';
   return {role,parts,glass,axes:['count','width','height'],codes:role==='fixed'&&group.results.some(r=>r.layout?.parts.some(p=>p.node.kind==='fixed'))?[]:[...new Set(parts.map(p=>p.code).filter(Boolean))],spec:glass?group.results[0].opening.glass||'':''};
  });
  const hasLocation=group.results.some(r=>{const original=data.rows.find(row=>String(row.id)===String(r.id))||{};return openingLocation(original,r.opening,sourceItem(orderSnapshot,r,original));});
  const width=(hasLocation?6:5)+descriptors.reduce((n,d)=>n+d.axes.length,0);widest=Math.max(widest,width);
  const basic=[...(hasLocation?[t('الموقع','Location')]:[]),'Tag',t('الوصف','Description'),t('عرض الفتحة','Opening width'),t('ارتفاع الفتحة','Opening height'),t('العدد','Count')];
  const header='<tr>'+basic.map((v,i)=>`<th rowspan="2" class="summary-basic ${i===(hasLocation?2:1)?'summary-description':''}">${e(v)}</th>`).join('')+descriptors.map(d=>{const title=partGroups.find(p=>p[0]===d.role);return `<th colspan="${d.axes.length}" class="summary-component">${e(d.role==='fixed'&&group.results.some(r=>r.layout?.parts.some(p=>p.node.kind==='fixed'))?t('الأجزاء الثابتة','Fixed sections'):t(title?.[2]||'إضافات',title?.[1]||d.role))}<small dir="ltr">${e(d.codes.length===1?d.codes[0]:d.spec)}</small></th>`;}).join('')+'</tr><tr>'+descriptors.flatMap(d=>d.axes.map(axis=>`<th>${e(t(({width:'عرض',height:'ارتفاع',count:'عدد',horizontal:'أفقي × قطع',vertical:'رأسي × قطع',other:'قطع أخرى'})[axis],({width:'Width',height:'Height',count:'Count',horizontal:'Horizontal × pcs',vertical:'Vertical × pcs',other:'Other cuts'})[axis]))}</th>`)).join('')+'</tr>';
  const rows=group.results.map(result=>{
   const original=data.rows.find(r=>String(r.id)===String(result.id))||result.opening,parts=result.lines.filter(p=>!p.excluded);
   const item=sourceItem(orderSnapshot,result,original);
   const cells=[...(hasLocation?[openingLocation(original,result.opening,item)]:[]),result.tag||'',compositionDescription(result,item?.specification?.category,locale),fmt(original.width),fmt(original.height),original.quantity].map((v,index)=>'<td'+(index===(hasLocation?1:0)?' class="summary-tag"':'')+'><bdi>'+e(v)+'</bdi></td>');
   for(const d of descriptors){const all=parts.filter(p=>partGroup(p)===d.role&&['Profile','Glazing'].includes(p.type));
    const assemblies=componentAssemblies(result,d.role);
    for(const axis of d.axes){
     cells.push('<td class="summary-dimension">'+assemblies.map(a=>{const value=a.detail&&axis!=='count'?t('راجع التفصيلة','See detail'):axis==='count'?(a.count==null?'—':num(a.count)):fmt(a[axis]),code=d.codes.length>1&&axis!=='count'?a[axis+'Code']:'';return '<div class="summary-component-value"><bdi dir="ltr">'+e(value)+'</bdi>'+(code?'<small class="summary-cut-code" dir="ltr">'+e(code)+'</small>':'')+'</div>';}).join('')+'</td>');
    }
   }
   return '<tr>'+cells.join('')+'</tr>';
  }).join('');
  const qty=group.results.reduce((n,r)=>n+(Number(r.opening.quantity)||0),0),area=group.results.reduce((n,r)=>n+r.opening.width*r.opening.height*r.opening.quantity/1e6,0);
  return '<section class="summary-spec-group"><h3>'+e([group.results[0].opening.selection.system,group.results[0].opening.color].filter(Boolean).join(' · '))+' <small>'+e(t('المقاسات: ','Dimensions: ')+(t(({mm:'مم',cm:'سم',m:'م'})[unit],unit))+' · '+t('أعداد المكونات لكل فتحة','Component counts per opening'))+'</small></h3><table class="assembly-summary-table"><thead>'+header+'</thead><tbody>'+rows+'</tbody><tfoot><tr><td colspan="'+width+'">'+e(t('إجمالي المجموعة: ','Group total: ')+num(qty)+' · '+num(area)+' '+t('م²','m²'))+'</td></tr></tfoot></table></section>';
 }).join('');
 return {title:t('أمر التجميع المختصر','Assembly summary order'),body:'<div class="assembly-summary">'+body+'</div>',css:`@page{size:${widest>17?'A3':'A4'} landscape}.summary-context{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2mm;font-size:11pt;margin-block:2mm 3mm}.summary-context>div{min-width:0}.summary-context small{font-weight:700;color:#405467;display:block;font-size:10pt}.summary-spec-group{break-inside:auto;padding:0;border:0;margin-block:4mm}.summary-spec-group h3{font-size:11pt;break-after:avoid}.summary-spec-group h3 small{font-size:10pt;font-weight:400;margin-inline-start:5mm}.assembly-summary-table{table-layout:auto;width:100%;border-collapse:collapse;font-size:11pt}.assembly-summary-table th,.assembly-summary-table td{border:1px solid #b9cdd1;padding:2mm 1.2mm;vertical-align:middle;text-align:center;line-height:1.4}.assembly-summary-table th{font-weight:700;overflow-wrap:normal;word-break:normal;hyphens:none}.assembly-summary-table .summary-description{min-width:40mm;max-width:55mm;text-align:start}.assembly-summary-table .basic-6{max-width:20mm}.assembly-summary-table .summary-component small{display:block;font-size:9.5pt;margin-top:1mm;font-weight:400}.summary-component{min-width:16mm}.summary-tag{white-space:nowrap;min-width:12mm}.summary-cut-code{display:block;font-size:9.5pt;font-weight:600}.summary-dimension{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}.assembly-summary-table tbody tr:nth-child(even){background:#f3f7f8}.assembly-summary-table tfoot{display:table-row-group}.assembly-summary-table tfoot td{font-weight:700;text-align:start;background:#e8f1f2}.assembly-summary-table thead{display:table-header-group}.assembly-summary-table tr{break-inside:avoid;page-break-inside:avoid}`};
}
export function accessoryAppendix(data,options){
 const locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en,{row,grid}=require('../project-operations/reports.cjs');
 const body=data.results.map(result=>{const parts=result.lines.filter(p=>!p.excluded&&p.type==='Accessory');if(!parts.length)return '';
  return '<section class="fab-opening"><h3>'+e([result.tag,result.label].filter(Boolean).join(' · '))+'</h3><table><thead>'+row([t('البيان','Description'),t('كود المورد','Supplier code'),t('لكل فتحة','Per opening'),t('الإجمالي','Total'),t('الوحدة','Unit'),t('ملاحظات التجميع','Assembly notes')],'th')+'</thead><tbody>'+parts.map(p=>row([t(p.nameAr||arabicBrief(p),p.nameEn||p.name),p.code||'',p.first!=null?p.first*p.quantity/1000:p.quantity,p.totalLength!=null?p.totalLength/1000:p.total,p.first!=null?t('م.ط','l.m'):p.unit,p.note||''])).join('')+'</tbody></table></section>';
 }).join('');return {title:t('ملحق إكسسوارات التجميع','Assembly accessories appendix'),body:body||'<p>'+e(t('لا توجد إكسسوارات مسجلة لهذا الإصدار.','No accessories are recorded for this revision.'))+'</p>'};
}
