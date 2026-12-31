const {parse,encode,fail,str,idOf}=require('../certificate-access.cjs');
const core=require('./core.cjs');
function initialize(db){if(!db.all('PRAGMA table_info(ops_items)').some(c=>c.name==='appendix_origin_item_id'))db.run('ALTER TABLE ops_items ADD COLUMN appendix_origin_item_id INTEGER REFERENCES ops_items(id)');const columns=db.all('PRAGMA table_info(ops_orders)');for(const [name,type]of [['parent_order_id','INTEGER REFERENCES ops_orders(id)'],['batch_type',"TEXT NOT NULL DEFAULT 'base'"],['batch_reason',"TEXT NOT NULL DEFAULT ''"]])if(!columns.some(c=>c.name===name))db.run(`ALTER TABLE ops_orders ADD COLUMN ${name} ${type}`);}
function physicalStarted(db,current){
 const service=parse(current.service_data,{});return !!db.get("SELECT 1 FROM ops_audit WHERE project_id=? AND entity_id=? AND action='work_stage_confirmed' AND json_extract(details,'$.stage') IN('manufacturing','qc','loading','installation') LIMIT 1",[current.project_id,current.id])|| ['manufacturing','qc','loading','installation'].includes(service.workflow_stage)||!!db.get('SELECT 1 FROM ops_loads WHERE order_id=? LIMIT 1',[current.id])||!!db.get("SELECT 1 FROM ops_inspections WHERE order_item_id IN(SELECT id FROM ops_order_items WHERE order_id=?) AND stage IN('cutting','assembly','glazing','installation','handover') LIMIT 1",[current.id])||!!db.get("SELECT 1 FROM ops_fabrication_jobs j,json_each(j.data,'$.rows') r WHERE j.order_id=? AND (json_extract(r.value,'$.cutting_done')=1 OR json_extract(r.value,'$.assembly_done')=1) LIMIT 1",[current.id]);
}
function assertUnstarted(db,current){if(physicalStarted(db,current))fail(409,'Physical work has started. Create a VO or factory-correction appendix for the affected openings.');}
// The ordinary order lock is authoritative once shipped or closed. Partially
// loaded orders can already have physical work but no lock yet. Never start
// a fresh 24 hours from the time somebody opens the review dialog.
function reviewWindow(db,order){
  const window=order.edit_window;
  if(!order.physical_started||window.locked)return window;
  const first=db.get(`SELECT MIN(created_at) at FROM ops_audit WHERE project_id=? AND entity_id=?
    AND action='work_stage_confirmed' AND json_extract(details,'$.stage') IN('manufacturing','qc','loading','installation')`,
    [order.project_id,order.id])?.at;
  const evidence=[first, ...order.loads.map(load=>load.recorded_at),
    ...order.inspections.filter(r=>['cutting','assembly','glazing','installation','handover'].includes(r.stage)).map(r=>r.created_at)]
    .filter(Boolean).map(at=>String(at).includes('T')?at:String(at).replace(' ','T')+'Z')
    .sort((a,b)=>Date.parse(a)-Date.parse(b));
  return require('../document-edit-window.cjs').info(db,'order',order.id,evidence[0]||order.service?.workflow_confirmed_at||order.created_at);
}
function checkReview(db,order,body){
  const window=reviewWindow(db,order);
  // An ordinary revision must not create a new correction reference or renew the deadline.
  if(order.physical_started&&(!window.locked||!window.editable||body.correction===true))assertUnstarted(db,order);
  return require('../document-edit-window.cjs').check(db,'order',order.id,window.first_locked_at,body.correction===true,body.reason);
}
function list(db,current){return db.all(`SELECT o.id,o.reference,o.status,o.batch_type,o.batch_reason,o.parent_order_id,COALESCE(SUM(oi.quantity),0) quantity FROM ops_orders o LEFT JOIN ops_order_items oi ON oi.order_id=o.id WHERE o.parent_order_id=? GROUP BY o.id ORDER BY o.id`,[current.parent_order_id||current.id]);}
function create(db,current,body,user){return db.transaction(()=>{
 const production=require('./production.cjs'),parent=current.parent_order_id?production.order(db,current.project_id,current.parent_order_id):current,type=body.type;
 if(!['addition','vo','factory_correction'].includes(type)||parent.kind!=='manufacturing')fail(400,'Choose an addition, VO or factory-correction appendix');
 if(!Array.isArray(body.items)||!body.items.length)fail(400,'Select the affected openings and quantities');
 const reason=str(body.reason,3000);if(type!=='addition'&&!reason)fail(400,'Enter the reason for this appendix');
 const existing=body.command_key&&db.get('SELECT * FROM ops_orders WHERE project_id=? AND command_key=?',[parent.project_id,body.command_key]);if(existing)return existing;
 let sequence=0,reference;
 do{reference=parent.reference+'-'+({addition:'A',vo:'VO',factory_correction:'FC'})[type]+String(++sequence).padStart(2,'0');}while(db.get('SELECT 1 FROM ops_orders WHERE reference=? COLLATE NOCASE',[reference])||require('./allowance-deletion.cjs').wasDeleted(db,reference));
 const items=body.items.map(entry=>{if(type==='addition')return {item_id:idOf(entry.item_id),quantity:Number(entry.quantity)};
  const original=production.orderItems(db,parent.id).find(r=>r.id===idOf(entry.order_item_id))||db.all('SELECT oi.id,oi.quantity,oi.specification FROM ops_order_items oi JOIN ops_orders o ON o.id=oi.order_id WHERE o.parent_order_id=?',[parent.id]).map(r=>({...r,specification:parse(r.specification,{})})).find(r=>r.id===idOf(entry.order_item_id));
  if(!original||!(Number(entry.quantity)>0)||Number(entry.quantity)>original.quantity)fail(400,'Choose a valid affected opening quantity');
  const snapshot=original.specification,raw=db.get('SELECT * FROM ops_items WHERE id=?',[snapshot.id]),copy={...raw,appendix_origin_item_id:raw.id,source_line_id:null,source_document_id:null,code:reference+'-'+original.id,original:encode({...snapshot,appendix_origin_order_item_id:original.id}),commercial:encode({...snapshot.commercial,quantity:Number(snapshot.commercial?.quantity||0)*Number(entry.quantity)/Number(snapshot.technical.quantity||original.quantity)}),technical:encode({...snapshot.technical,...entry.technical,quantity:Number(entry.quantity)}),category:entry.category||snapshot.category,system:entry.system||snapshot.system,version:1,active:1};delete copy.id;
  const fields=Object.keys(copy),result=db.run(`INSERT INTO ops_items(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`,fields.map(k=>copy[k]));return {item_id:result.lastInsertRowid,quantity:Number(entry.quantity)};
 });
 const child=production.addOrder(db,parent.project_id,{items,reference,source_document_id:parent.source_document_id,required_date:body.required_date,command_key:body.command_key},user,{parent,correction:type!=='addition'});
 db.run('UPDATE ops_orders SET parent_order_id=?,batch_type=?,batch_reason=?,service_data=? WHERE id=?',[parent.id,type,reason,encode({appendix:{origin_order:parent.id,type,reason,affected:body.items,commercial_review:type==='vo'?'pending':'not_applicable'}}),child.id]);
 core.record(db,user,parent.project_id,'work_order_batch_created',child.id,{parent_order_id:parent.id,type,reference,items:body.items});return production.order(db,parent.project_id,child.id);
 });}
function syncAdditions(db,current,user){if(current.parent_order_id||current.kind!=='manufacturing'||db.get('SELECT source_scope FROM ops_orders WHERE id=?',[current.id])?.source_scope!=='all')return;
 const source=db.get("SELECT id FROM documents WHERE id=? AND status='approved' AND deleted_at IS NULL",[current.source_document_id]);if(!source)return;
 const production=require('./production.cjs'),items=production.availableItems(db,current.project_id).items.filter(i=>i.source_document_id===source.id&&i.system&&i.available_quantity>0);if(!items.length)return;
 return create(db,current,{type:'addition',items:items.map(i=>({item_id:i.id,quantity:i.available_quantity})),reason:'Approved invoice additions'},user);
}
module.exports={initialize,physicalStarted,assertUnstarted,reviewWindow,checkReview,list,create,syncAdditions};
