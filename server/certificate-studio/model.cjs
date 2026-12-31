// Presentation only. The certificate engine supplies each rounded financial movement.
const schema=require('./schema.json');
const {fail}=require('../certificate-access.cjs');
const {toMinor}=require('../certificate-valuation.cjs');
const present=v=>v!==undefined&&v!==null&&v!=='';
const sum=(rows,k)=>rows.reduce((n,r)=>n+(toMinor(r[k])||0),0)/100;
const date=v=>String(v||'').replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$3/$2/$1');
const image=v=>/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v||'')?v:'';
const fmt=(v,digits=6,min=0)=>Number(v).toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:min});
function create(model,input,other){
 const {studio:c}=input.studioOptions,flags=c.flags;
 const ar=model.locale==='ar';
 const pair=(a,b)=>other?[a,b].filter((s,i)=>s&&(!i||s!==a)).join(' / '):a; 
 const tr=(a,b)=>ar?pair(a,b):pair(b,a);
 const title=k=>schema.labels[k]?tr(...schema.labels[k]):pair(model.labels[k],other?.labels[k])||k;
 const sections=[],meta=[],files=input.reportFiles||[],currency=model.currency;
 const config=(set,k)=>c.columns[set][k];
 const visible=(set,k)=>!config(set,k).hidden;
 const sectionTitle=k=>config('sections',k).label||title(k);
 const fields=new Map(model.fieldGroups.flat().map(f=>[f.key,f.value]));
 const period = [fields.get('work_from'),fields.get('work_to')].filter(Boolean).map(date);
 fields.set('period',period.join(' – '));
 for(const k of c.order.header){
   if(!visible('header',k)||!present(fields.get(k)))continue;
   if(k==='collection_cutoff'&&!model.receipts.length&&fields.get(k)===fields.get('work_to'))continue;
   const cfg=config('header',k);
   const label=k==='period'&&period.length===1?pair(model.labels.work_to,other?.labels.work_to):title(k);
   meta.push({key:k,label:cfg.label||label,value:date(fields.get(k)),align:cfg.align||'start',width:cfg.width});
 }
 const logos=[];
 for(const [role,key] of [['contractor','contractor'],['customer','client'],['project','projectLogo'],['consultant','consultant']]){
   const uri=image(input.reportLogos?.[role]?.data_uri)||(role==='contractor'&&input.reportLogos?.contractor!==null?model.issuer.logo:'');
   if(flags[key]&&uri&&!logos.includes(uri))logos.push(uri);
 }
 const label=(!input.header?.type||input.header.type==='progress')?tr('مستخلص أعمال','Payment Certificate'):pair(model.certificateType,other?.certificateType);
 const number=model.officialNumber;
 const heading=other ? tr([model.certificateType,number&&'رقم',number].filter(Boolean).join(' '),[input.header?.type&&input.header.type!=='progress'?other.certificateType:'Payment Certificate',number&&'No.',number].filter(Boolean).join(' ')):[label,number&&tr('رقم','No.'),number].filter(Boolean).join(' ');
 const qty=(q,unit)=>[present(q)?fmt(q):'',unit].filter(Boolean).join(' ');
 const lineStage=line=>line.stage_results?'':line.stage_name||c.stages.find(p=>p.percent===line.current_progress)?.name||'';
 const setup=require('../report-page-setup.cjs').normalize(input.studioOptions.page_setup||{paper:model.paper,orientation:model.landscape?'landscape':'portrait',margins:{top:9,right:10,bottom:9,left:10}});
 const stages=require('./stage-tables.cjs');
 const stageTables=(base,kind)=>stages.tables(base,kind,{c,flags,tr,title,fmt,setup,currency});
 const lines=model.lines.map(line=>({...line,stage:lineStage(line)}));
 const columns=(set,available,rows)=>{
   const list=c.order[set].filter(k=>visible(set,k)&&available[k]&&rows.some(r=>present(r[k]))).map(k=>{
     const v=config(set,k),col=available[k];
     return {key:k,label:v.label||col.label||title(k),kind:col.kind||'text',width:v.width,weight:col.weight||12,
       align:v.align||(['description','stage','work_type','label','reference','note'].includes(k)?'start':'center')};
   });
   if(!list.length&&rows.length&&c.order[set].every(k=>!visible(set,k)))fail(400,'Show at least one column in '+set);
   return list;
 };
 function grouped(kind){
   const cover=kind==='cover',groupKeys=new Set(c[kind+'Groups']);
   groupKeys.add('unit');
   if(cover){
     for(const k of ['rate','current_progress','stage'])groupKeys.add(k);
     if(visible(kind,'work_type'))groupKeys.add('work_type');
   }
   if(cover&&!c.consolidate)for(const k of schema.groups)groupKeys.add(k);
   const groups=new Map();
   for(const [i,line] of lines.entries()){
     if(cover&&!line.current&&!line.current_progress)continue;
     // Keep the actual work type separate even when rate and percentage match.
     // Older schedules may only identify the work by item code or description.
     const row=cover&&!line.work_type?{...line,work_type:line.work_item||
       (line.stage_name&&line.description?.endsWith(' · '+line.stage_name)?line.description.slice(0,-line.stage_name.length-3):line.description)||
       tr('أعمال أخرى','Other work')}:line;
     const key=JSON.stringify([row.mode,!!row.stage_results,cover&&row.stage_results?row.description:null,...Array.from(groupKeys,k=>row[k]),groupKeys.has('stage')?row.contract_stage:null,
      cover&&!c.consolidate||!present(row.billed_quantity)||!row.unit?i:null]);
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push(row);
   }
   const data=Array.from(groups.values(),group=>{
     const first=group[0],result={};
     for(const k of groupKeys)result[k]=first[k];
     if(!present(first.billed_quantity))result.quantity=cover&&visible(kind,'work_type')?null:first.description||first.work_item||title('amount');
     else {
       result.quantityValue=Number(group.reduce((s,l)=>s+l.billed_quantity,0).toFixed(6));
       result.quantity=qty(result.quantityValue,first.unit);
     }
     if(group.some(r=>r.count!=null))result.count=group.reduce((s,l)=>s+(l.count||0),0);
     if(first.stage_results){
       result.stage_results=stages.collect(group);
       if(first.mode!=='direct'||/^(?:pcs|pc|no\.?|each|ea|count|عدد|قطعة)$/i.test(first.unit))result.count=group.reduce((n,l)=>n+l.stage_capacity,0);
       if(cover&&first.description!==first.work_type)result.itemDescription=first.description;
       const full=group.reduce((n,l)=>n+l.stage_full,0);
       result.cumulative_progress=full?sum(group,'cumulative')*100/full:first.cumulative_progress;
     }
     if(cover&&present(result.rate)){result.rateValue=result.rate;result.rate=fmt(result.rate,2,2)+' '+currency+(first.unit?'/'+first.unit:'');}
     for(const k of ['previous','current','cumulative'])result[k]=sum(group,k);
     return result;
   });
   const available={quantity:{weight:16},count:{kind:'number'}};
   for(const k of groupKeys)available[k]={kind:k.endsWith('_progress')?'percent':k==='rate'&&!cover?'money':'text',
     weight:k==='stage'||k==='work_type'?30:k==='rate'?19:13};
   for(const k of ['previous','current','cumulative'])available[k]={kind:'money',weight:15};
   if(!data.length)return [];
   if(cover)for(const [key,names] of Object.entries(schema.coverLabels)){
     if(available[key])available[key].label=tr(...names);
   }
   // Fixed claims have no meaningful quantity or percentage. Keep their actual amount visible.
   if(cover&&data.some(r=>!present(r.rate)&&!present(r.current_progress)||!present(r.unit)))available.current.required=true;
   const cols=columns(kind,available,data);
   if(data.some(r=>r.stage_results)){
     const work=cols.find(k=>k.key==='work_type');
     if(cover&&work)work.subKey='itemDescription';
     if(cover&&data.some(r=>present(r.count))&&!cols.some(k=>k.key==='count')&&c.showStageCount){
       cols.splice(Math.max(0,cols.findIndex(k=>k.key==='quantity')),0,{key:'count',kind:'number',label:config('cover','count').label||title('count'),align:'center',weight:10});
     }
     const percent=cols.find(k=>k.key==='current_progress');
     const firstPeriod=data.every(r=>!r.previous&&Math.abs(r.cumulative_progress-r.current_progress)<.000001);
     if(percent&&!config(kind,'current_progress').label)percent.label=firstPeriod?tr('نسبة الإنجاز','Progress'):tr('نسبة الفترة','Period %');
     if(!cols.some(k=>k.key==='cumulative_progress')&&visible(kind,'cumulative_progress')&&(!firstPeriod||!percent)){
       const at=cols.findIndex(k=>k.key==='current_progress')>=0?cols.findIndex(k=>k.key==='current_progress')+1:cols.findIndex(k=>k.key==='current');
       cols.splice(at<0?cols.length:at,0,{key:'cumulative_progress',label:config(kind,'cumulative_progress').label||title('cumulative_progress'),kind:'percent',weight:12,align:'center'});
     }
   }
   if(available.current.required&&!cols.some(col=>col.key==='current'))cols.push({key:'current',label:config(kind,'current').label||available.current.label,align:'center',weight:15,kind:'money'});
   if(!cols.length)return [];
   const percent=cols.find(col=>col.key==='current_progress');
   const stage=cols.findIndex(col=>col.key==='stage');
   if(cover&&c.stageBelow&&percent&&stage>=0){
     percent.subKey='stage';
     cols.splice(stage,1);
   }
   const rows=data.map(values=>({values}));
   if(cover&&rows.length>1&&cols.some(col=>col.key==='current')){
     rows.push({style:'total',values:{current:sum(data,'current')},caption:tr('إجمالي الأعمال الحالية','Total current work')});
   }
   if(!cover&&cols.some(col=>col.kind==='money'&&col.key!=='rate')){
     const totals=Object.fromEntries(['previous','current','cumulative'].map(k=>[k,sum(data,k)]));
     rows.push({style:'total',values:totals,caption:tr('الإجمالي','Total')});
   }
   return stageTables({cols,rows},kind);
 }
 function details(source,secondary){
   if(!source.detailBands.length)return [];
   const available=Object.fromEntries(source.columns.map(col=>[col.key,{...col,label:secondary&&['previous','current','cumulative','previous_progress','current_progress','cumulative_progress'].includes(col.key)?title(col.key):pair(col.label,secondary?.columns.find(x=>x.key===col.key)?.label)}]));
   const separateStage=visible('detail','stage');
   if(separateStage)available.stage={weight:18};
   const detailValue=line=>({...line,stage:lineStage(line),description:line.stage_name&&line.description.endsWith(' · '+line.stage_name)
    ?line.description.slice(0,-line.stage_name.length-3):line.description===line.stage_name?'':line.description});
   const rows=[],data=source.detailBands.filter(b=>b.kind==='line').map(b=>detailValue(b.line));
   const cols=columns('detail',available,data);
   const actual=cols.find(col=>col.key==='actual_area');
   const billed=cols.find(col=>col.key==='billed_quantity');
   if(actual&&!billed&&!config('detail','actual_area').label)actual.label=tr('المساحة (م²)','Area (m²)');
   if(billed&&!actual&&data.every(line=>line.mode==='area')&&!config('detail','billed_quantity').label)billed.label=tr('المساحة','Area');
   if(!cols.length)return [];
   const subtotal=(totals,caption,style)=>{
     const values={...totals,rate:null,rateValue:null,rates:[]};
     if(!model.showDetailQuantities){delete values.count;delete values.actual_area;}
     else if(totals.quantities?.length===1&&cols.some(k=>k.key==='unit')){
       const {value,unit}=totals.quantities[0];
       values.billed_quantity=Number(value.replaceAll(',',''));values.unit=unit;
     }else if(totals.quantities?.length)values.billed_quantity=totals.quantities.map(x=>[x.value,x.unit].join(' ')).join(' + ');
     rows.push({style,caption,values});
   };
   for(const b of source.detailBands){
     if(b.kind==='line')rows.push({values:detailValue(b.line),context:b.path.map(p=>p.name).join(' / ')});
     else if(b.kind==='group')rows.push({style:'group',caption:b.path.at(-1).name});
     else subtotal(b.totals,tr('إجمالي ','Subtotal · ')+b.path.at(-1).name,'subtotal');
   }
   subtotal(source.detailTotals||source.workTotals,tr('الإجمالي','Total'),'total');
   return stageTables({cols,rows},'detail');
 }
 function finance(){
   const blocks=[];
   if(flags.position&&model.financialPosition.summary.length)
     blocks.push({metrics:model.financialPosition.summary.map(([label,value,kind],i)=>[pair(label,other?.financialPosition.summary[i]?.[0]),value,kind||'money'])});
   const rows=[];
   for(const [i,r] of model.financeRows.entries()){
     const custom=c.transactions.find(x=>x.match===r.title||x.match===r.label||x.match===r.key);
     const essential=r.emphasis||r.key==='settled_work';
     const condition=essential?'always':custom?.condition||(c.hideZeros?'nonzero':'always');
     if(condition==='hide'||condition==='nonzero'&&!r.previous&&!r.current&&!r.cumulative||condition==='current'&&!r.current)continue;
     let label=pair(r.label,other?.financeRows[i]?.label);
     if(r.key==='ordinary_collections')label=title(r.key);
     if(r.key==='advance_recovery')label=[r.rateText,title(r.key)].filter(Boolean).join(' ');
     if(r.key==='advance_receipts')label=title(r.key)+' – '+(c.advance||tr('المستلم','Received'));
     if(custom?.label)label=[r.rateText,custom.label].filter(Boolean).join(' ');
     const basis=[pair(r.basis,other?.financeRows[i]?.basis),present(r.basisValue)?fmt(r.basisValue,2,2):''].filter(Boolean).join(' · ');
     rows.push({style:r.emphasis?'total':r.subtotal?'subtotal':'',values:{...r,label,basis}});
   }
   if(rows.length){
     const money={kind:'money',weight:16};
     const cols=columns('finance',{label:{weight:36},basis:{weight:22},previous:money,current:money,cumulative:money},rows.map(r=>r.values));
     if(cols.length)blocks.push({cols,rows});
   }
   const metrics=model.advancesInfo.map(([label,value],i)=>[i===0?title('advance_receipts')+' – '+(c.advance||tr('المستلم','Received')):pair(label,other?.advancesInfo[i]?.[0]),value,'money']);
   if(metrics.length)blocks.push({metrics});
   if(flags.balances&&model.bridge.length)blocks.push({metrics:model.bridge.map((r,i)=>[pair(r.label,other?.bridge[i]?.label),r.value,'money',r.final])});
   if(flags.words&&model.balanceWords)blocks.push({note:pair(model.balanceWords,other?.balanceWords)});
   if(flags.stages&&model.stages.length&&!lines.some(line=>line.stage_results))blocks.push({note:title('stages')+' · '+model.stages.map(([name,p])=>name+' '+fmt(p)+'%').join('   |   ')});
   if(flags.holds&&model.holds.length)blocks.push({title:title('holds'),metrics:model.holds.map(h=>[[h.label,h.collection_date].filter(Boolean).join(' · '),h.balance,'money'])});
   if(model.receipts.length){
     const values=model.receipts.map((r,i)=>{
       const kind=input.receipts[i].kind||input.receipts[i].type;
       const type=kind==='advance'?title('advance_receipts'):['ordinary','receipt'].includes(kind)
         ?(r.reference?'':tr('تحصيل','Receipt')):pair(r.receipt_type,other?.receipts[i]?.receipt_type);
       const details=kind==='advance'?(c.advance||(!r.reference&&tr('المستلم','Received'))):'';
       return {...r,reference:[...new Set([type,details,r.reference].filter(Boolean))].join(' – '),
        method:pair(r.method,other?.receipts[i]?.method),status:pair(r.status,other?.receipts[i]?.status)};
     });
     const cols=columns('receipts',Object.fromEntries(model.receiptColumns.map(x=>[x.key,{weight:x.weight,kind:x.kind}])),values);
     if(cols.length)blocks.push({title:title('receipts'),cols,rows:[...values.map(values=>({values})),{style:'total',caption:pair(model.labels.receipts_total,other?.labels.receipts_total),values:{amount:model.receiptTotal}}]});
   }
   return blocks;
 }
 for(const kind of c.order.sections){
   if(!visible('sections',kind))continue;
   const item={kind,title:sectionTitle(kind),blocks:[]};
   if(kind==='cover'||kind==='summary')item.blocks=grouped(kind);
   if(kind==='finance')item.blocks=finance();
   if(kind==='letter'){
     item.blocks=require('./submission-letter.cjs')({model,input,fields,c,fmt,date,other});
     if(!config('sections','letter').label&&c.letter.language!=='report'){
       const names=schema.labels.letter;
       item.title=c.letter.language==='both'?names.join(' / '):names[c.letter.language==='ar'?0:1];
     }
   }
   if(kind==='detail'){
     if(model.schedule!=='cumulative'&&!config('sections','detail').label)item.title=pair(model.labels.current_detail,other?.labels.current_detail);
     item.blocks=details(model,other);
     if(model.appendix)for(const table of details(model.appendix,other?.appendix))item.blocks.push({...table,title:pair(model.labels.appendix,other?.labels.appendix),newPage:true});
   }
   if(kind==='support'){
     if(c.support)item.blocks.push({note:c.support});
     files.forEach((file,i)=>item.blocks.push({note:(i+1)+'. '+file.name}));
   }
   if(kind==='approvals'){
     const people=flags.signers?(c.signatories.length?c.signatories:model.signatures):[];
     if(people.length||flags.stamp)item.blocks.push({people,stamp:flags.stamp?title('stamp'):''});
   }
   if(item.blocks.length){item.blocks[0].newPage ||= config('sections',kind).newPage;sections.push(item);}
 }
 if(!sections.some(s=>!['approvals','support'].includes(s.kind)))fail(400,'The selected certificate sections have no data');
 return {sections,logos,meta,heading,files,issueDate:date(model.issueDate),options:input.studioOptions,continued:tr('تابع','Continued'),
   identity:[model.identities.project,model.identities.customer].filter(Boolean).join(' · '),
   company:flags.company?(c.company||model.issuer.name):'',subtitle:flags.company?(c.subtitle||model.issuer.alternate):'',
   reference:flags.document?[model.identities.project,heading].filter(Boolean).join(' · '):'',
   pageSetup:setup};
}
module.exports={create};
