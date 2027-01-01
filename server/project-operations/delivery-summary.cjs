'use strict';
const {fail,idOf,parse}=require('../certificate-access.cjs');
const notes=require('./delivery-notes.cjs');
const {shipmentData,shipmentRows,loadedComponents}=require('./shipment-report.cjs');
const {openingDescription}=require('./customer-defaults.cjs');
const {unitKey,unitName}=require('./order-quantities.cjs');
const {wrap,row,grid,dimensionPair}=require('./reports.cjs');
const {lengths}=require('./lengths.cjs');
const clean=v=>String(v??'').trim();
const digits=v=>clean(v).replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/\D/g,'');
const numeric=new Intl.NumberFormat('en-US',{maximumFractionDigits:4});
const number=n=>n==null?'':numeric.format(n);
const size=n=>Number(n)>0?Number(n):null;
function outstanding(required,done,locale,parts=[]){
  const names={...require('./manual-opening-parts.cjs').labels,sliding:['ضلفة جرار','Sliding leaf'],hinged:['ضلفة مفصلية','Hinged leaf'],
    other:['ضلفة','Leaf'],sliding_blades:['سكينة','Blade'],items:['قطعة','Piece']};
  const language=locale==='ar'?0:1;
  return Object.entries(required).map(([key,amount])=>{
    const remaining=Number(amount)-Number(done?.[key]||0);
    if(!(remaining>1e-8))return '';
    const part=parts.find(p=>p.kind===key);
    return number(remaining)+' '+(part?.component_label?.[language]||names[key]?.[language]||part?.label||key);
  }).filter(Boolean).join(' / ');
}

// A delivery is a vehicle receipt. Its identifier is different from the plan
// that authorized it. Read the original snapshots, never today's open plan.
function snapshotRows(db,list,locale){
  const rows=[];
  const ids=JSON.stringify(list.map(note=>String(note.id)));
  // Count a split opening once, when its final required component ships.
  // Earlier deliveries establish the opening balance even when filtered out.
  const totals=new Map(),complete=new Map();
  const linkedIds=list.some(note=>String(note.id).startsWith('manual-'))?
    db.all("SELECT linked_load_id id FROM ops_manual_shipments WHERE linked_load_id IS NOT NULL AND id IN (SELECT SUBSTR(value,8) FROM json_each(?) WHERE value LIKE 'manual-%')",[ids]).map(r=>r.id):[];
  const history=db.all(`SELECT l.id,a.order_item_id,a.kind,a.quantity FROM ops_load_lines a
    JOIN ops_loads l ON l.id=a.load_id WHERE a.order_item_id IN
    (SELECT order_item_id FROM ops_load_lines WHERE load_id IN (SELECT value FROM json_each(?)))
    ORDER BY l.loading_date,l.id`,[JSON.stringify([...linkedIds,...list.map(n=>n.id)])]);
  const selected=new Set([...linkedIds,...list.map(note=>note.id)]);
  for(const line of history){
    const key=line.id+':'+line.order_item_id;
    const amounts=totals.get(line.order_item_id)||{};
    if(selected.has(line.id)&&!complete.has(key))complete.set(key,{before:{...amounts},after:{}});
    amounts[line.kind]=(amounts[line.kind]||0)+line.quantity;
    totals.set(line.order_item_id,amounts);
    if(selected.has(line.id))complete.get(key).after={...amounts};
  }
  const byId=new Map(db.all(`SELECT CAST(b.id AS TEXT) id,b.order_id,NULL linked_load_id,b.shipment_data data,
    (SELECT l.reference FROM ops_loading_orders l WHERE l.order_id=b.order_id AND l.after_load_id=
      COALESCE((SELECT MAX(previous.id) FROM ops_loads previous WHERE previous.order_id=b.order_id AND previous.id<b.id),0)) plan
    FROM ops_loads b WHERE b.id IN (SELECT value FROM json_each(?))
    UNION ALL SELECT 'manual-'||s.id,NULL,s.linked_load_id,s.data,m.reference FROM ops_manual_shipments s
    JOIN ops_manual_loading_orders m ON m.id=s.loading_order_id
    WHERE s.id IN (SELECT SUBSTR(value,8) FROM json_each(?) WHERE value LIKE 'manual-%')`,[ids,ids])
    .map(record=>[record.id,record]));
  let manualCounts;
  for(const note of list){
    const record=byId.get(String(note.id));
    if(!record)fail(409,'The delivery list changed. Refresh the view.');
    let snapshot=parse(record.data,{});
    const manual=record.order_id==null;
    if(!manual&&!snapshot.items){
      const order=require('./production.cjs').order(db,note.project_id,record.order_id);
      snapshot=shipmentData(db,order,note.id);
    }
    const loading=digits(manual?record.plan:snapshot.loading_reference||record.plan);
    const common={project:note.project,projectId:note.project_id,loading,
      sequence:String(note.loading_date||'')+':'+String(record.linked_load_id||String(note.id).replace('manual-','')).padStart(16,'0')};
    if(manual){
      const work=snapshot.work_snapshot;
      for(const item of snapshot.items||[]){
        if(item.part_id&&work?.items&&work.lines?.some(line=>line.part_id===item.part_id))continue;
        const spec=snapshot.work_snapshot?.items?.find(i=>i.id===snapshot.work_snapshot.parts?.find(p=>p.part_id===item.part_id)?.order_item_id)?.specification;
        const tech=spec?.technical||{};
        const components=item.shipment_parts?.map(p=>number(p.quantity)+' '+(p.component_label?.[locale==='ar'?0:1]||p.label||p.kind)).join(' / ');
        if(item.shipment_parts?.length&&!manualCounts){
          const projects=[...new Set(list.filter(n=>String(n.id).startsWith('manual-')).map(n=>n.project_id))].map(id=>({id,details:{}}));
          manualCounts=new Map(require('./manual-takeoff.cjs').manualTakeoff(db,projects,null,null,true).map(row=>[row.key,row]));
        }
        const manualRow=manualCounts?.get(note.id+':'+item.id);
        const config=require('./manual-opening-parts.cjs').configuration(item);
        const required=Object.fromEntries(Object.entries(config||{}).map(([k,n])=>[k,n*Number(item.required||item.quantity)]));
        rows.push({...common,openingKey:'manual:'+record.plan+':'+item.id,
          remaining:manualRow?outstanding(required,manualRow.loadedByKind,locale):'',
          building:clean(item.building||tech.building),room:clean(item.room||[tech.floor,tech.room].filter(Boolean).join(' / ')||item.location),
          type:clean(item.label||item.category_snapshot?.[locale]||item.category_id),tag:clean(item.tag||tech.tag),components,
          unit:unitKey(item.unit),quantity:manualRow?.quantity??Number(item.quantity),width:size(item.width_mm||tech.width_mm),height:size(item.height_mm||tech.height_mm),
          length:size(item.length_mm),opening:item.category_id==='opening'||!!item.opening_parts||!!item.shipment_parts||!!spec});
      }
      if(!record.linked_load_id||!work?.items)continue;
      snapshot=work;
    }
    for(const part of shipmentRows(snapshot)){
      const spec=part.item?.specification,tech=spec?.technical||{};
      const opening=!!spec&&spec.category!=='accessories';
      const counts=complete.get((manual?record.linked_load_id:note.id)+':'+part.item?.id);
      let quantity=Number(part.quantity);
      if(opening&&counts&&Object.keys(part.item.quantities||{}).length){
        const {completedOpenings}=require('./management-reports.cjs');
        const completed=values=>completedOpenings(part.item.quantities,values,Number(part.item.quantity));
        quantity=completed(counts.after)-completed(counts.before);
      }
      const remaining=opening&&counts?outstanding(part.item.quantities||{},counts.after,locale,
        snapshot.parts.filter(p=>p.order_item_id===part.item.id)):'';
      rows.push({...common,openingKey:opening?'linked:'+part.item.id:null,remaining,
        building:clean(tech.building||part.building),room:clean([tech.floor,tech.room].filter(Boolean).join(' / ')||part.location),
        type:clean(spec?openingDescription(spec):part.label),tag:clean(tech.tag||part.opening_tag),opening,
        unit:opening?'Pcs':unitKey(part.unit),quantity,width:size(tech.width_mm||part.width_mm),height:size(tech.height_mm||part.height_mm),
        length:size(tech.length_mm||part.length_mm),components:opening?loadedComponents(snapshot,locale,part.item.id):''});
    }
  }
  return rows;
}

// Keep dispatch order for presentation, but use the latest selected shipment
// for the outstanding balance, even when the cards are sorted newest first.
function openings(records,grouping,scope){
  if(!['opening','order'].includes(grouping)||!['all','openings','completed','partial'].includes(scope))
    fail(400,'Invalid loading summary options');
  const grouped=new Map(),items=[];
  for(const record of records){
    if(!record.opening||!record.openingKey){items.push({...record});continue;}
    const key=JSON.stringify([record.projectId,record.openingKey,record.unit,record.width,record.height,record.length,
      record.room,record.building,record.tag,grouping==='order'?record.loading:null]);
    let item=grouped.get(key);
    if(!item){
      item={...record,quantity:0,plans:new Set(),components:''};
      grouped.set(key,item);
      items.push(item);
    }
    item.quantity+=record.quantity;
    if(record.loading)item.plans.add(record.loading);
    if(record.components)item.components=[item.components,record.components].filter(Boolean).join(' / ');
    if(record.sequence>=item.sequence){
      item.remaining=record.remaining;
      item.sequence=record.sequence;
    }
  }
  return items.filter(item=>scope==='all'||item.opening&&(scope==='openings'||
    (scope==='partial'?!!item.remaining:item.quantity>0))).map(({sequence,plans,...item})=>
      plans?{...item,loading:[...plans].join(' / ')}:item);
}

function summarize(records,{area='actual',minimum_area=1,locale='ar',grouping='opening',scope='all',
    show_remaining=true,show_components=false,show_sizes=true,show_tags=true}={}){
  records=openings(records,grouping,scope);
  if(!records.length)fail(404,locale==='ar'?'لا توجد بنود مطابقة للتصفية':'No matching delivery items');
  const minimum=Number(minimum_area);
  if(!['actual','minimum','none'].includes(area)||area==='minimum'&&(!Number.isFinite(minimum)||minimum<=0))
    fail(400,'Invalid measurement basis or minimum area');
  const single=key=>records.every(item=>item[key]===records[0][key])?records[0][key]:null;
  const projectId=single('projectId'),project=projectId?single('project'):'';
  const building=project&&single('building'),room=building&&single('room');
  const title=[locale==='ar'?'حصر تحميل':'Loading summary',[project,building,room].filter(Boolean).join(' - ')].filter(Boolean).join(' ');
  const present=key=>records.some(item=>!!item[key]);
  const groups=new Map(),totals=new Map();
  let totalArea=null;
  for(const item of records){
    const {quantity,...fields}=item;
    if(!show_components)delete fields.components;
    if(!show_remaining)delete fields.remaining;
    if(!(quantity>=0&&Number.isFinite(quantity)))fail(409,'Invalid confirmed shipment quantity');
    // Preserve distinct loading numbers, opening tags and measurements.
    const key=JSON.stringify(fields);
    let group=groups.get(key);
    if(!group){group={...fields,quantity:0,area:null};groups.set(key,group);}
    group.quantity+=quantity;
    totals.set(item.unit,(totals.get(item.unit)||0)+quantity);
    let value=null;
    if(item.unit==='Pcs'&&item.width&&item.height){
      const actual=item.width*item.height/1e6;
      value=(area==='minimum'&&item.opening?Math.max(actual,minimum):actual)*quantity;
    }else if(item.unit==='m²')value=quantity;
    if(area!=='none'&&value!=null){group.area=(group.area||0)+value;totalArea=(totalArea||0)+value;}
  }
  return {title,projectId,project,items:[...groups.values()],totals,totalArea,
    columns:{project:!project,building:!building&&present('building'),room:!room&&present('room'),tag:show_tags&&present('tag'),
      size:show_sizes&&(present('width')||present('height')||present('length')),components:show_components&&present('components'),
      remaining:show_remaining&&present('remaining'),area:totalArea!=null}};
}

function report(db,access,body,branding){
  const locale=body.locale==='en'?'en':'ar',t=(ar,en)=>locale==='ar'?ar:en;
  if(!idOf(body.customer_id)&&!idOf(body.project_id))fail(400,'Choose a customer or project');
  if((body.project_id&&!idOf(body.project_id))||(body.customer_id&&!idOf(body.customer_id)))fail(400,'Invalid scope');
  const list=notes.list(db,access,body,true);
  const result=summarize(snapshotRows(db,list,locale),{...body,locale});
  const {title,columns:c,items,totals,totalArea}=result;
  const units=lengths(body.summary_unit,locale);
  const fields=[
    [t('امر التحميل','Loading order'),item=>item.loading],
    c.project&&[t('المشروع','Project'),item=>item.project],
    c.building&&[t('المبنى','Building'),item=>item.building],
    c.room&&[t('الوحدة / الشقة','Unit / apartment'),item=>item.room],
    c.tag&&[t('الكود','Tag'),item=>item.tag],
    [t('النوع','Type'),item=>item.type],
    c.size&&[t('المقاس','Size')+' ('+units.label+')',item=>item.width&&item.height?
      dimensionPair([units.size(item.width),units.size(item.height)],locale):units.size(item.length||item.width||item.height)],
    c.components&&[t('المكونات المحملة','Loaded parts'),item=>item.components||''],
    c.remaining&&[t('المتبقي من الأجزاء','Parts remaining'),item=>item.remaining||''],
    [t('الوحدة','Unit'),item=>unitName(item.unit,locale)],
    [items.some(i=>i.opening&&i.quantity===0)?t('الكمية المكتملة','Completed quantity'):t('الكمية','Quantity'),item=>number(item.quantity)],
    c.area&&[t('المساحة (م²)','Area (m²)'),item=>number(item.area)]
  ].filter(Boolean);
  const info=grid([[t('العميل','Customer'),list[0].customer],[t('عدد الأذون','Delivery notes'),list.length],
    [t('من','From'),body.from],[t('حتى','Through'),body.to],
    [t('الحد الأدنى للفتحة (م²)','Minimum per opening (m²)'),c.area&&body.area==='minimum'?number(Number(body.minimum_area??1)):'']]);
  let footer=[...totals].map(([unit,quantity])=>{
    const cells=fields.map(()=>'');
    cells[0]=t('الإجمالي','Total');
    cells[fields.length-(c.area?3:2)]=unitName(unit,locale);
    cells[fields.length-(c.area?2:1)]=number(quantity);
    if(c.area&&totals.size===1)cells[cells.length-1]=number(totalArea);
    return row(cells);
  }).join('');
  if(c.area&&totals.size>1){
    const cells=fields.map(()=>'');
    cells[0]=t('إجمالي المساحة','Total area');
    cells[cells.length-1]=number(totalArea);
    footer+=row(cells);
  }
  const completed=items.filter(r=>r.opening&&r.unit==='Pcs').reduce((n,r)=>n+r.quantity,0);
  if(items.some(r=>r.opening&&r.unit==='Pcs')){
    const cells=fields.map(()=>'');
    cells[0]=t('إجمالي الفتحات المكتملة','Total completed openings');
    cells[fields.length-(c.area?2:1)]=number(completed);
    footer+=row(cells);
  }
  const landscape=fields.length>7;
  const style=(landscape?'@page{size:A4 landscape}':'')+
    '.delivery-info dl{display:flex;flex-wrap:wrap;gap:6px 20px}.delivery-info dl div{flex:1 0 auto;max-width:100%}'+
    '.delivery-takeoff{table-layout:auto;width:100%;font-size:9pt}.delivery-takeoff thead{display:table-header-group}'+
    '.delivery-takeoff tfoot{display:table-row-group;font-weight:bold;background:#eef1f3}.delivery-takeoff tr{break-inside:avoid}'+
    '.delivery-takeoff td:first-child{max-width:40mm;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}'+
    '.delivery-takeoff tfoot td{border-top:1px solid #999;padding-block:5px;font-weight:bold}';
  const html=wrap({locale,branding,title,color:'#9daab3',body:'<section class="delivery-info">'+info+'</section><section class="loading"><table class="delivery-takeoff"><thead>'+
    row(fields.map(([label])=>label),'th')+'</thead><tbody>'+items.map(item=>row(fields.map(([,getter])=>getter(item)))).join('')+
    '</tbody><tfoot>'+footer+'</tfoot></table></section>'})
    .replace('</style>',style+'</style>');
  const name=(title+(result.project?'':' - '+list[0].customer)).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,155)+'.pdf';
  return {html,name,locale,landscape,projectId:result.projectId};
}
module.exports={report,summarize,snapshotRows,outstanding};
