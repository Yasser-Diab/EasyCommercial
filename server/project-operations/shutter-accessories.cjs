const {parse,encode,str,fail,idOf}=require('../certificate-access.cjs');
const {isAccessory,isShutter}=require('./operating-systems.cjs');
const {openingDescription}=require('./customer-defaults.cjs');
const types={hangers:['العلاقات','Hangers'],guides:['المسارات','Guide tracks'],ends:['النهايات','End pieces'],remote:['الريموت','Remote control'],switch:['المفاتيح','Switches'],receiver:['الرسيفر','Receiver'],motor:['الموتور','Motor'],other:['إضافات','Other accessories']};
const links=current=>(typeof current.loading_settings==='object'?current.loading_settings:parse(current.loading_settings,{})).accessory_links||[];
const applies=(part,id)=>part.order_item_id===id||part.related_order_item_ids?.includes(id);
function groups(rows){const result=new Map();for(const row of rows){const key=row.shared_group?'shared-'+row.shared_group:row.id;const group=result.get(key)||{...row,id:key,target_ids:[],link_ids:[]};group.target_ids.push(row.parent_id);group.link_ids.push(row.id);result.set(key,group);}return [...result.values()];}
function cleanLinks(current,rows,items){
 if(!Array.isArray(rows)||rows.length>10000)fail(400,'Enter valid accessory assignments');
 const byId=new Map(items.map(item=>[item.id,item])),seen=new Set(),shared=new Map();
 const result=rows.map(row=>{
  const id=str(row.id,80),source_id=idOf(row.source_id),parent_id=idOf(row.parent_id),source=byId.get(source_id),parent=byId.get(parent_id),quantity=Number(row.quantity),kind=str(row.kind)||'other',piece_count=row.piece_count==null||row.piece_count===''?null:Number(row.piece_count),placement=row.placement||'site',shared_group=str(row.shared_group,60),length_mm=row.length_mm==null||row.length_mm===''?null:Number(row.length_mm);
  if(!/^[a-zA-Z0-9_-]+$/.test(id)||seen.has(id)||!source||!isAccessory(source.specification)||!parent||!isShutter(parent.specification.category,parent.specification.system)||!Number.isFinite(quantity)||quantity<=0||quantity>1e9||!types[kind]||piece_count!==null&&(!Number.isInteger(piece_count)||piece_count<=0||piece_count>100000||kind!=='guides')||!['site','assembly'].includes(placement)||length_mm!==null&&(!Number.isFinite(length_mm)||length_mm<0))fail(400,'Assign an accessory from this order to a shutter with a valid quantity');
  if(shared_group&&!/^[\p{L}\p{N} _-]+$/u.test(shared_group))fail(400,'Use letters, numbers, spaces or hyphens for a shared group');
  if(placement==='assembly'&&shared_group)fail(400,'Allocate factory-fitted accessories separately to each shutter');
  const clean={id,source_id,parent_id,quantity,kind,placement,shared_group,length_mm,piece_count};seen.add(id);
  if(shared_group){const previous=shared.get(shared_group);if(previous&&(previous.source_id!==source_id||previous.quantity!==quantity||previous.kind!==kind||previous.placement!==placement||previous.length_mm!==length_mm||previous.piece_count!==piece_count||previous.parents.has(parent_id)))fail(400,'A shared accessory group must use the same source, quantity and specification with distinct shutters');if(previous)previous.parents.add(parent_id);else shared.set(shared_group,{...clean,parents:new Set([parent_id])});}
  return clean;
 });
 const allocated=new Map();for(const group of groups(result))allocated.set(group.source_id,(allocated.get(group.source_id)||0)+group.quantity);
 for(const [id,quantity] of allocated)if(quantity>byId.get(id).quantity+1e-8)fail(409,'Accessory assignments exceed the quantity in this order');
 return result;
}
function label(item){const tech=item.specification.technical;return [openingDescription(item.specification),tech.supplier_code].filter(Boolean).join(' · ');}
function compose(db,current,base,items,cutoff=null){
 const assigned=groups(links(current)),byId=new Map(items.map(item=>[item.id,item])),allocated=new Map(),parts=[];
 const loaded=new Map(db.all(`SELECT p.part_id,SUM(p.quantity) quantity FROM ops_load_parts p JOIN ops_loads b ON b.id=p.load_id WHERE b.order_id=? AND (? IS NULL OR b.id<=?) GROUP BY p.part_id`,[current.id,cutoff,cutoff]).map(row=>[row.part_id,row.quantity]));
 for(const group of assigned){
  const source=byId.get(group.source_id),parents=group.target_ids.map(id=>byId.get(id)).filter(Boolean);if(!source||!parents.length)continue;
  allocated.set(source.id,(allocated.get(source.id)||0)+group.quantity);
  if(group.placement==='assembly')continue;
  const part_id='accessory-link:'+group.id,quantity=loaded.get(part_id)||0,tech=parents[0].specification.technical;
  parts.push({part_id,kind:group.kind,order_item_id:parents[0].id,related_order_item_ids:parents.map(row=>row.id),accessory_order_item_id:source.id,label:label(source),component_label:types[group.kind],description:openingDescription(parents[0].specification),tag:tech.tag,width_mm:tech.width_mm,height_mm:tech.height_mm,length_mm:group.length_mm,unit:group.piece_count?'Pcs':source.specification.technical.accessory_unit||source.specification.commercial.unit||'Pcs',source_quantity:group.quantity,required:group.piece_count||group.quantity,loaded:quantity,remaining:Math.max(0,(group.piece_count||group.quantity)-quantity),custom:true,shared:Boolean(group.shared_group)});
 }
 for(const part of base){
  const item=byId.get(part.order_item_id);if(!item)continue;
  if(isAccessory(item.specification)){const required=Math.max(0,part.required-(allocated.get(item.id)||0));if(required>0)parts.push({...part,required,remaining:Math.max(0,required-part.loaded),unit:item.specification.technical.accessory_unit||item.specification.commercial.unit||'Pcs',label:label(item),accessory:true,integer:false});continue;}
  const shutter=isShutter(item.specification.category,item.specification.system),factory=assigned.filter(group=>group.placement==='assembly'&&group.target_ids.includes(item.id));
  parts.push({...part,...(shutter?{assembled:true,label:'Assembled shutter',component_label:['وحدة شيش مجمعة','Assembled shutter'],assembled_accessories:factory.map(group=>({source_id:group.source_id,quantity:group.quantity}))}: {})});
  if(!shutter||part.kind!=='items')continue;
  const tech=item.specification.technical,definitions=[['hangers','hanger_count','hanger_spec'],['guides','guide_count','guide_spec'],['ends','end_count','end_spec'],['remote','remote_count'],['switch','switch_count'],['receiver','receiver_count']];
  for(const [kind,countKey,specKey] of definitions){if(!(Number(tech[countKey])>0)||assigned.some(group=>group.target_ids.includes(item.id)&&group.kind===kind))continue;
   const part_id='shutter:'+item.id+':'+kind,required=Number(tech[countKey])*item.quantity,quantity=loaded.get(part_id)||0;
   parts.push({part_id,kind,order_item_id:item.id,label:tech[specKey]||types[kind][1],component_label:types[kind],description:openingDescription(item.specification),tag:tech.tag,unit:'Pcs',required,loaded:quantity,remaining:Math.max(0,required-quantity),custom:true,integer:true,...(kind==='guides'?{right_length_mm:tech.guide_right_length_mm,left_length_mm:tech.guide_left_length_mm}: {})});
  }
 }
 return parts;
}
function deliveredAccessory(item,parts,items){
 let amount=0;
 for(const part of parts){if(part.order_item_id===item.id)amount+=part.loaded;else if(part.accessory_order_item_id===item.id)amount+=part.required>0?part.loaded/part.required*(part.source_quantity??part.required):0;for(const assignment of part.assembled_accessories||[])if(assignment.source_id===item.id&&part.required>0)amount+=Math.min(1,part.loaded/part.required)*assignment.quantity;}
 return Math.min(item.quantity,Math.round(amount*1e6)/1e6);
}
function validateState(db,current,before=[]){
 const production=require('./production.cjs'),items=production.orderItems(db,current.id);cleanLinks(current,links(current),items);
 const after=production.loadingParts(db,current);
 for(const old of before.filter(part=>part.loaded>0)){
  const next=after.find(part=>part.part_id===old.part_id);
  if((old.assembled_accessories?.length||next?.assembled_accessories?.length)&&JSON.stringify(old.assembled_accessories||[])!==JSON.stringify(next?.assembled_accessories||[]))fail(409,'Factory-fitted accessories already delivered must retain their shutter and quantity');
  if(old.part_id.startsWith('accessory-link:')||old.part_id.startsWith('shutter:'))if(!next||next.required<old.loaded-1e-8||next.unit!==old.unit||next.source_quantity!==old.source_quantity)fail(409,'Preserve site accessory quantities and units already delivered');
 }
 return after;
}
function deliveredInPeriod(db,current,from,to){
 const production=require('./production.cjs'),items=production.orderItems(db,current.id),parts=production.loadingParts(db,current),before=new Map(),after=new Map();
 const rows=db.all(`SELECT l.order_item_id||':'||l.kind part_id,l.quantity,b.loading_date,b.reference FROM ops_load_lines l JOIN ops_loads b ON b.id=l.load_id WHERE b.order_id=? AND b.loading_date<=?
  UNION ALL SELECT l.part_id,l.quantity,b.loading_date,b.reference FROM ops_load_parts l JOIN ops_loads b ON b.id=l.load_id WHERE b.order_id=? AND b.loading_date<=?`,[current.id,to,current.id,to]);
 for(const row of rows){after.set(row.part_id,(after.get(row.part_id)||0)+row.quantity);if(from&&row.loading_date<from)before.set(row.part_id,(before.get(row.part_id)||0)+row.quantity);}
 const state=amounts=>parts.map(part=>({...part,loaded:amounts.get(part.part_id)||0})),previous=state(before),next=state(after);
 const complete=(item,cargo)=>{if(isAccessory(item.specification))return deliveredAccessory(item,cargo,items);const required=cargo.filter(part=>applies(part,item.id)&&part.required>0);return required.length?Math.min(item.quantity,...required.map(part=>Math.floor((part.loaded+1e-8)/(part.required/item.quantity)))):0;};
 return new Map(items.map(item=>[item.id,{count:Math.max(0,complete(item,next)-complete(item,previous)),references:[...new Set(rows.filter(row=>!from||row.loading_date>=from).map(row=>row.reference))]}]));
}
function save(db,current,body,user){
 const production=require('./production.cjs');require('../document-edit-window.cjs').check(db,'order',current.id,production.orderDetails(db,current).edit_window.first_locked_at);
 if(current.status==='closed')fail(409,'Reopen the order before assigning accessories');
 if(Number(body.version)!==current.loading_settings_version)fail(409,'Accessory assignments changed. Refresh the order');
 const items=production.orderItems(db,current.id),rows=cleanLinks(current,body.rows,items),settings={...parse(current.loading_settings,{}),accessory_links:rows},candidate={...current,loading_settings:encode(settings)};
 const before=production.loadingParts(db,current),after=validateState(db,candidate,before);
 for(const old of before.filter(part=>part.loaded>0&&!part.part_id.startsWith('extra:'))){const next=after.find(part=>part.part_id===old.part_id);if(!next||next.required<old.loaded-1e-8||next.unit!==old.unit||next.accessory_order_item_id!==old.accessory_order_item_id||JSON.stringify(next.related_order_item_ids)!==JSON.stringify(old.related_order_item_ids))fail(409,'Confirmed parts must retain their source, linked shutters, unit and loaded quantity');}
 if(current.status==='shipped'&&after.some(part=>part.remaining>0))fail(409,'Use an additional work order for new unshipped parts after shipment');
 db.run('UPDATE ops_orders SET loading_settings=?,loading_settings_version=loading_settings_version+1 WHERE id=?',[encode(settings),current.id]);
 require('./core.cjs').record(db,user,current.project_id,'shutter_accessories_assigned',current.id,{before:links(current),after:rows});
 return production.orderDetails(db,production.order(db,current.project_id,current.id));
}
module.exports={types,links,groups,applies,cleanLinks,compose,deliveredAccessory,validateState,deliveredInPeriod,save};
