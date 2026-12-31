const {parse,fail}=require('../certificate-access.cjs');
const {getProject,getCustomer}=require('../certificate-projects.cjs');
const {wrap,grid,row,dimensionPair,projectBlock,loadingTransportBlock,signatures,panelLabels,specificationGroups,groupSubtotal}=require('./reports.cjs');
const {openingDescription}=require('./customer-defaults.cjs');
const {unitKey,unitName}=require('./order-quantities.cjs');
function loadedComponents(data,locale,itemId,{openingPartsOnly=false}={}){
  const actual=new Map(data.lines.map(line=>[line.part_id,Number(line.quantity)]));
  const names={frames:['حلق','frame','frames'],sliding:['ضلفة جرار','sliding leaf','sliding leaves'],hinged:['ضلفة مفصلية','hinged leaf','hinged leaves'],other:['ضلفة','leaf','leaves'],fixed:['جزء ثابت','fixed panel','fixed panels'],screens:['ضلفة سلك','flyscreen leaf','flyscreen leaves'],sliding_blades:['سكينة جرار','sliding blade','sliding blades']};
  const openingNames={frames:['حلق','Frame','Frames'],leaves:['ضلفة','Leaf','Leaves'],fixed:['جزء ثابت','Fixed panel','Fixed panels'],screens:['ضلفة سلك','Flyscreen','Flyscreens'],sliding_blades:['سكينة','Blade','Blades']};
  const rank={frames:0,items:0,sliding:1,hinged:1,other:1,sliding_blades:2,fixed:3,screens:4};
  const openingIds=openingPartsOnly?new Set(data.items.filter(item=>['windows','doors','opening'].includes(item.specification?.category)).map(item=>item.id)):null;
  const totals=new Map();
  for(const part of [...data.parts].sort((a,b)=>(rank[a.kind]??5)-(rank[b.kind]??5))){
    // The footer describes the physical opening parts on this vehicle. General
    // cargo and separately listed accessories retain their own report rows.
    if(openingPartsOnly&&(!Object.hasOwn(names,part.kind)||part.custom||part.accessory||part.assembled||!openingIds.has(part.order_item_id)))continue;
    const amount=actual.get(part.part_id)||0;
    if(!amount||itemId!=null&&!require('./shutter-accessories.cjs').applies(part,itemId))continue;
    const component=openingPartsOnly?openingNames[['sliding','hinged','other'].includes(part.kind)?'leaves':part.kind]:part.component_label||names[part.kind];
    const name=component?.[locale==='ar'?0:1]||part.label||part.kind;
    const key=name+'|'+unitKey(part.unit||'Pcs');
    const prior=totals.get(key)||{name,plural:openingPartsOnly?component?.[2]:!part.component_label?names[part.kind]?.[2]:null,unit:unitKey(part.unit||'Pcs'),quantity:0};
    prior.quantity+=amount;totals.set(key,prior);
  }
  return [...totals.values()].map(part=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(part.quantity)+' '+(locale==='en'&&part.quantity!==1&&part.plural?part.plural:part.name)+(part.unit!=='Pcs'?' '+unitName(part.unit,locale):'')).join(locale==='ar'?' و':' and ');
}

function shipmentData(db,current,id){
  const batch=db.get('SELECT * FROM ops_loads WHERE id=? AND order_id=?',[id,current.id]);
  if(!batch)fail(404,'Shipment not found');
  let data=parse(batch.shipment_data,{});
  if(!data.items){
    const order=require('./production.cjs').orderDetails(db,current);
    data={items:order.items,parts:order.parts,lines:db.all('SELECT *,order_item_id||\':\'||kind AS part_id FROM ops_load_lines WHERE load_id=?',[id]),transport:{}};
  }
  const cumulative_lines=db.all(`SELECT part_id,SUM(quantity) quantity FROM (
    SELECT l.order_item_id||':'||l.kind part_id,l.quantity FROM ops_load_lines l JOIN ops_loads b ON b.id=l.load_id WHERE b.order_id=? AND b.id<=?
    UNION ALL SELECT l.part_id,l.quantity FROM ops_load_parts l JOIN ops_loads b ON b.id=l.load_id WHERE b.order_id=? AND b.id<=?
  ) GROUP BY part_id`,[current.id,id,current.id,id]);
  return {...batch,...data,cumulative_lines,reference:data.document_reference||batch.reference};
}
function shipmentRows(data){
  const actual=new Map(data.lines.map(line=>[line.part_id,Number(line.quantity)])),rows=[];
  const cumulative=new Map((data.cumulative_lines||data.parts.map(part=>({part_id:part.part_id,quantity:Number(part.loaded||0)+Number(actual.get(part.part_id)||0)}))).map(line=>[line.part_id,Number(line.quantity)]));
  for(const item of data.items){
    const parts=data.parts.filter(part=>require('./shutter-accessories.cjs').applies(part,item.id)&&part.required>0),count=Number(item.quantity);
    if(!(count>0)||!parts.some(part=>actual.get(part.part_id)>0))continue;
    const quantity=item.specification.category==='accessories'?Math.min(count,parts.reduce((sum,part)=>sum+Number(actual.get(part.part_id)||0),0)):Math.min(count,Math.max(...parts.map(part=>Math.ceil((Number(actual.get(part.part_id)||0)-1e-8)/(part.required/count)))));
    const remaining=parts.filter(part=>(cumulative.get(part.part_id)||0)<part.required-1e-8);
    // Each component contributes equally by completion ratio; unlike units are never added together.
    const progress=parts.length?Math.min(100,parts.reduce((sum,part)=>sum+Math.min(1,(cumulative.get(part.part_id)||0)/part.required),0)/parts.length*100):0;
    rows.push({item,quantity,notes:[...new Set(parts.map(part=>part.notes).filter(Boolean))].join('\n'),unit:item.specification.category==='accessories'?(item.specification.technical.accessory_unit||item.specification.commercial.unit||'Pcs'):'openings',progress,complete:remaining.length===0,remaining});
  }
  for(const part of data.parts.filter(part=>!part.order_item_id&&actual.get(part.part_id)>0))
    rows.push({...part,quantity:actual.get(part.part_id),progress:Math.min(100,(cumulative.get(part.part_id)||0)/part.required*100)});
  const hasTags=rows.some(part=>String(part.item?.specification.technical.tag||part.opening_tag||'').trim()),serials=new Map();
  return rows.map(part=>{const key=part.item?.id||part.part_id;if(!serials.has(key))serials.set(key,String(serials.size+1));
    return {...part,tag:hasTags?String(part.item?.specification.technical.tag||part.opening_tag||'').trim():serials.get(key)};});
}
function shipmentReport(db,state,current,id,locale,branding,overrideData,unit='cm'){
  if(!['mm','m','cm'].includes(unit))unit='cm';
  const measure=n=>Number(n)>0?Number((n/{mm:1,m:1000,cm:10}[unit]).toFixed(6)):'—';
  locale=locale==='en'?'en':'ar';const t=(ar,en)=>locale==='ar'?ar:en;
  const data=overrideData||shipmentData(db,current,id),rows=shipmentRows(data),project=getProject(db,current.project_id),customer=getCustomer(db,project.customer_id);
  const order={...current,items:data.items,delivery_date:data.loading_date,source_loading_reference:current.kind==='manual'?null:data.loading_reference,loading_reference:data.reference,loading_transport:data.transport,loads:[{responsible:parse(data.responsible,{})}]};
  const format=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(value);
  const groups=specificationGroups(data.items).map(group=>({items:group.items,rows:rows.filter(part=>group.items.some(item=>item.id===part.item?.id))})).filter(group=>group.rows.length);
  const general=rows.filter(part=>!part.item);if(general.length)groups.push({items:[],rows:general});
  const hasTags=rows.some(part=>String(part.item?.specification.technical.tag||part.opening_tag||'').trim()),serials=new Map();
  const tables=groups.map((group,groupIndex)=>{
    const hasSize=!Array.isArray(data.manual_signatures)||group.rows.some(part=>part.item||Number(part.width_mm)>0&&Number(part.height_mm)>0);
    const body=group.rows.map((part,index)=>{
      const key=part.item?.id||part.part_id;if(!serials.has(key))serials.set(key,String(serials.size+1));
      const tech=part.item?.specification.technical||{};
      const remaining=[...new Set((Array.isArray(part.remaining)?part.remaining:[]).map(component=>component.component_label?t(...component.component_label):component.label||({frames:t('الحلوق','Frames'),sliding:t('الضلف','Leaves'),hinged:t('الضلف','Leaves'),other:t('الضلف','Leaves'),sliding_blades:t('السكاكين','Sliding blades'),fixed:t('الثوابت','Fixed panels'),screens:t('ضلف السلك','Flyscreen leaves')})[component.kind]||component.kind))];
      return '<tbody class="opening-band-'+index%2+'">'+row([
        hasTags?part.tag:serials.get(key),require('../item-description.cjs').itemDescription(part.item?{label:openingDescription(part.item.specification),width_mm:tech.width_mm,height_mm:tech.height_mm}:part,locale,unit)+(part.item?'\n'+t('تم تحميل ','Loaded ')+loadedComponents(data,locale,part.item.id):''),
        ...(hasSize?[part.item?dimensionPair([measure(tech.width_mm),measure(tech.height_mm)],locale):Number(part.width_mm)>0?dimensionPair([measure(part.width_mm),measure(part.height_mm)],locale):'']:[]),
        format(part.quantity),part.unit==='openings'?t('عدد','Pcs'):unitName(unitKey(part.unit),locale),[part.notes,remaining.length?t('متبقي: ','Remaining: ')+remaining.join(t(' و',' and ')):''].filter(Boolean).join('\n'),
      ])+'</tbody>';
    }).join('');
    const subtotal=group.rows.filter(part=>part.item&&part.unit==='openings').reduce((sum,part)=>sum+part.quantity,0);
    return (groups.length>1?'<h3>'+t(`${groupIndex+1} من ${groups.length}`,`${groupIndex+1} of ${groups.length}`)+'</h3>':'')+'<table class="loading-sheet delivery-sheet"><colgroup>'+(hasSize?[8,35,16,9,8,24]:[8,51,9,8,24]).map(width=>'<col style="width:'+width+'%">').join('')+'</colgroup><thead>'+row(['Tag',t('البيان','Description'),...(hasSize?[t('المقاس '+({mm:'مم',cm:'سم',m:'م'})[unit],'Size '+unit)]:[]),t('الكمية','Quantity'),t('الوحدة','Unit'),t('ملاحظات','Notes')],'th')+'</thead>'+body+'</table>'+
      (groups.filter(group=>group.items.length).length>1&&subtotal>0?'<div class="group-subtotal">'+grid([[t('إجمالي','Total'),format(subtotal)+' '+t('فتحة','openings')]])+'</div>':'');
  }).join('');
  const actual=new Map(data.lines.map(line=>[line.part_id,Number(line.quantity)])),componentColumns=[['frames',t('الحلوق','Frames')],['leaves',t('الضلف','Leaves')],['sliding_blades',t('السكاكين','Blades')],['screens',t('ضلف السلك','Flyscreens')],['fixed',t('الثوابت','Fixed panels')]];
  const componentRows=rows.filter(r=>r.item&&r.item.specification.category!=='accessories').map(r=>({tag:r.tag,description:openingDescription(r.item.specification),counts:componentColumns.map(([kind])=>data.parts.filter(p=>require('./shutter-accessories.cjs').applies(p,r.item.id)&&(kind==='leaves'?['sliding','hinged','other'].includes(p.kind):p.kind===kind)).reduce((n,p)=>n+(actual.get(p.part_id)||0),0))})).filter(r=>r.counts.some(n=>n>0));
  const componentTable=componentRows.length?'<section class="delivery-components"><h3>'+t('مكونات هذه الشحنة فقط','Components on this vehicle only')+'</h3><table><thead>'+row(['Tag',t('البيان','Description'),...componentColumns.map(([,label])=>label)],'th')+'</thead><tbody>'+componentRows.map(r=>row([r.tag,r.description,...r.counts.map(n=>n?format(n):'—')])).join('')+'</tbody><tfoot>'+row([t('الإجمالي','Total'),'',...componentColumns.map((_,i)=>format(componentRows.reduce((n,r)=>n+r.counts[i],0)))])+'</tfoot></table></section>':'';
  const openings=rows.filter(part=>part.item&&part.unit==='openings').reduce((sum,part)=>sum+part.quantity,0),generalTotals=new Map();
  for(const part of rows.filter(part=>!part.item||part.unit!=='openings')){const unit=unitKey(part.unit);generalTotals.set(unit,(generalTotals.get(unit)||0)+part.quantity);}
  const measured=rows.map(part=>part.item?{...part.item.specification.technical,unit:'Pcs',quantity:part.quantity}:part);
  for(const [unit,amount] of require('../item-description.cjs').dimensionalTotals(measured))generalTotals.set(unit,(generalTotals.get(unit)||0)+amount);
  const openingComponents=loadedComponents(data,locale,undefined,{openingPartsOnly:true});
  const html=projectBlock(db,project,customer,state,order,locale,branding)+'<section class="loading">'+tables+'</section>'+componentTable+(Array.isArray(data.manual_signatures)&&data.notes?'<section>'+grid([[t('ملاحظات','Notes'),data.notes]])+'</section>':'')+
    '<section>'+grid([...(openings?[[t('إجمالي','Total'),format(openings)+' '+t('فتحة','openings')]]:[]),...[...generalTotals].map(([unit,amount])=>[Array.isArray(data.manual_signatures)?t('إجمالي','Total'):t('إجمالي الإضافات','Total general items'),format(amount)+' '+unitName(unit,locale)])])+'</section>'+
    (openingComponents?'<section class="loaded-component-totals">'+grid([[t('إجمالي أجزاء الفتحات المحملة','Loaded opening components'),openingComponents]])+'</section>':'')+loadingTransportBlock(order,locale)+(Array.isArray(data.manual_signatures)||Array.isArray(data.signatures)?'<div class="signoffs">'+require('./loading-orders.cjs').signatureBlock(data.manual_signatures||[...data.signatures,...(data.responsible?(()=>{const lead=parse(data.responsible,{}).loading;return lead?.name&&!data.signatures.some(p=>p.name===lead.name)?[{name:lead.name,side:'company',responsibility:'loading'}]:[];})():[])],locale)+'</div>':signatures(db,project.id,order,'delivery',locale));
  return {html:wrap({locale,branding,title:t('إذن تسليم ','Delivery Note ')+data.reference,color:'#7992a3',body:html}),reference:data.reference,customer};
}
module.exports={shipmentData,shipmentRows,shipmentReport,loadedComponents};
