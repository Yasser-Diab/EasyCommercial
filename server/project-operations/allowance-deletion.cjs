const {fail,encode,parse,inScope,audit}=require('../certificate-access.cjs');
const windows=require('../document-edit-window.cjs');
function initialize(db){db.exec(`CREATE TABLE IF NOT EXISTS ops_deleted_documents(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,document_id TEXT NOT NULL,project_id INTEGER NOT NULL,reference TEXT NOT NULL,snapshot TEXT NOT NULL,actor_id INTEGER,deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);CREATE INDEX IF NOT EXISTS ops_deleted_reference ON ops_deleted_documents(reference);`);}
function allowed(db,kind,id,fallback){if(!windows.info(db,kind,id,fallback).editable)fail(409,'The 24-hour allowance has expired. This document cannot be deleted');}
function guard(access,projectId,before,body){if(!inScope(access,projectId))fail(404,'Document not found');if(!access.capabilities.includes('ops_edit')||!access.capabilities.includes('ops_release'))fail(403,'Edit and release permissions are required to delete operations documents');if(body.version!=null&&Number(body.version)!==Number(before.version))fail(409,'The document changed. Reload before deleting');}
function archive(db,access,kind,id,projectId,reference,before){
 const action='operations_document_deleted';
 db.run('INSERT INTO ops_deleted_documents(kind,document_id,project_id,reference,snapshot,actor_id) VALUES(?,?,?,?,?,?)',
  [kind,String(id),projectId,reference,encode(before),access.user.id]);
 // Manual loads can belong to a certificate project without an ops_projects row.
 // In that case use the same project audit as manual creation and edits.
 const manual=kind==='manual_loading'||kind==='manual_delivery';
 if(manual&&!db.get('SELECT 1 FROM ops_projects WHERE project_id=?',[projectId])){
  audit(db,access.user,action,{projectId,details:{id,kind,reference}});
 }else{
  require('./core.cjs').record(db,access.user,projectId,action,id,{kind,reference});
 }
 db.run('DELETE FROM document_edit_locks WHERE kind=? AND document_id=?',[kind,id]);
 db.run('DELETE FROM document_edit_history WHERE kind=? AND document_id=?',[kind,id]);
}
function wasDeleted(db,reference){return Boolean(db.get('SELECT 1 FROM ops_deleted_documents WHERE reference=? COLLATE NOCASE',[reference]));}
function reconcile(db,access,order){
 const production=require('./production.cjs'),lifecycle=require('./lifecycle.cjs'),state=lifecycle.installation(db,order);
 const reduced=state.items.filter(row=>row.installed>row.loaded);
 if(reduced.length){allowed(db,'installation',order.id);const before=db.all('SELECT * FROM ops_installations WHERE order_item_id IN (SELECT id FROM ops_order_items WHERE order_id=?)',[order.id]);for(const row of reduced)db.run('UPDATE ops_installations SET quantity=?,updated_at=CURRENT_TIMESTAMP WHERE order_item_id=?',[row.loaded,row.order_item_id]);windows.revision(db,'installation',order.id,order.reference+'-INST',before,lifecycle.installation(db,order),access.user,{reason:'Delivery Note deleted within allowance; dependent installation quantities restored'});}
 const remaining=production.loadingParts(db,order).some(p=>p.remaining>0);db.run('UPDATE ops_orders SET status=? WHERE id=?',[remaining?'released':'shipped',order.id]);
}
function removeLoad(db,access,id,body={},internal=false){
 if(access.document_permissions?.delivery?.delete===false)fail(403,'Delivery note deletion permission required');
 const managed=db.get('SELECT id FROM ops_manual_shipments WHERE linked_load_id=?',[id]);if(managed&&!internal)return removeManualShipment(db,access,managed.id,body);
 const note=require('./delivery-notes.cjs').get(db,access,id);guard(access,note.project_id,note,body);allowed(db,'delivery',id,note.edit_window.first_locked_at);
 const before={...require('./shipment-report.cjs').shipmentData(db,note.order,id),history:windows.history(db,'delivery',id)};
 if(db.get('SELECT 1 FROM ops_ticket_allocations WHERE load_id=?',[id])){
  require('../fabrication/scans.cjs').notifyLoad(db,note.order,id,before.document_reference||note.reference,note.loading_date,'shipment.reversed');
  db.run('DELETE FROM ops_ticket_allocations WHERE load_id=?',[id]);
 }
 db.run('DELETE FROM ops_load_lines WHERE load_id=?',[id]);db.run('DELETE FROM ops_load_parts WHERE load_id=?',[id]);db.run('DELETE FROM ops_loads WHERE id=?',[id]);
 // Retire the consumed loading sheet, so deleting and loading again never
 // reuses a previously issued note number. The deletion archive retains it.
 const loadingReference=before.loading_reference||note.base_reference;
 before.loading_orders=db.all('SELECT * FROM ops_loading_orders WHERE order_id=? AND reference=?',[note.order_id,loadingReference]);
 db.run('DELETE FROM ops_loading_orders WHERE order_id=? AND reference=?',[note.order_id,loadingReference]);db.run('DELETE FROM company_transport_usage WHERE source_key=?',['work:'+id]);
 reconcile(db,access,note.order);archive(db,access,'delivery',id,note.project_id,note.reference,before);return {deleted:true,id,reference:note.reference};
}
function removeManualShipment(db,access,id,body={}){
 if(access.document_permissions?.delivery?.delete===false)fail(403,'Delivery note deletion permission required');
 const shipments=require('./manual-shipments.cjs'),note=shipments.get(db,access,'manual-'+id);guard(access,note.project_id,note,body);allowed(db,'manual_delivery',id,note.recorded_at);
 if(note.linked_load_id)removeLoad(db,access,note.linked_load_id,{},true);
 db.run('DELETE FROM ops_manual_shipments WHERE id=?',[id]);db.run('DELETE FROM company_transport_usage WHERE source_key=?',['manual:'+id]);archive(db,access,'manual_delivery',id,note.project_id,note.reference,note);return {deleted:true,id:'manual-'+id,reference:note.reference};
}
function delivery(db,access,id,body={}){return /^manual-\d+$/.test(String(id))?removeManualShipment(db,access,Number(String(id).slice(7)),body):removeLoad(db,access,Number(id),body);}
function loading(db,access,id,body={}){
 if(body.kind==='linked'){
  const before=db.get('SELECT l.*,o.project_id FROM ops_loading_orders l JOIN ops_orders o ON o.id=l.order_id WHERE l.id=?',[id]);if(!before)fail(404,'Loading order not found');guard(access,before.project_id,before,body);allowed(db,'loading',id,before.created_at);db.run('DELETE FROM ops_loading_orders WHERE id=?',[id]);archive(db,access,'loading',id,before.project_id,before.reference,before);return {deleted:true,id};
 }
 const before=require('./loading-orders.cjs').get(db,access,id);guard(access,before.project_id,before,body);allowed(db,'manual_loading',id,before.status==='draft'?null:before.created_at);
 if(body.shipments!==undefined){
  const expected=body.shipments;
  if(!Array.isArray(expected)||expected.length!==before.shipments.length||
    before.shipments.some((child,index)=>child.id!==expected[index]?.id||child.version!==expected[index]?.version)){
   fail(409,'The Delivery Notes changed. Reload the loading order before deleting.');
  }
 }
 for(const child of before.shipments)removeManualShipment(db,access,Number(child.id.slice(7)),{});
 db.run('DELETE FROM ops_manual_loading_orders WHERE id=?',[id]);archive(db,access,'manual_loading',id,before.project_id,before.reference,before);return {deleted:true,id};
}
function order(db,access,current,body={}){
 const production=require('./production.cjs'),before=production.orderDetails(db,current);guard(access,current.project_id,current,body);allowed(db,'order',current.id,before.edit_window.first_locked_at);
 if(access.document_permissions?.loading?.delete===false && db.get('SELECT 1 FROM ops_loading_orders WHERE order_id=?',[current.id]))fail(403,'Loading order deletion permission required');
 if(db.get('SELECT 1 FROM ops_orders WHERE parent_order_id=?',[current.id]))fail(409,'Delete the linked addition and appendix batches within their allowance before deleting the main work order.');
 if(db.get('SELECT 1 FROM ops_manual_shipments m JOIN ops_loads l ON l.id=m.linked_load_id WHERE l.order_id=?',[current.id]))fail(409,'Delete the linked manual Delivery Notes within their allowance before deleting this work order');
 for(const load of db.all('SELECT id FROM ops_loads WHERE order_id=?',[current.id]))removeLoad(db,access,load.id,{},true);
 for(const plan of db.all('SELECT id,items FROM ops_manual_loading_orders WHERE work_order_id=?',[current.id]))db.run('UPDATE ops_manual_loading_orders SET work_order_id=NULL,items=? WHERE id=?',[encode(parse(plan.items,[]).map(row=>row.part_id?{...row,part_id:'',detached_work_component:true,detached_component_kind:before.parts.find(p=>p.part_id===row.part_id)?.kind,detached_component_label:before.parts.find(p=>p.part_id===row.part_id)?.label||row.label}:row)),plan.id]);
 db.run('DELETE FROM ops_orders WHERE id=?',[current.id]);
 if(current.parent_order_id&&current.batch_type==='addition')db.run("UPDATE ops_orders SET source_scope='selected' WHERE id=?",[current.parent_order_id]);
 // Correction items are internal copies, retained only while another order or
 // a later correction depends on them. The deletion archive keeps their snapshot.
 while(db.get('SELECT COUNT(*) n FROM ops_items i WHERE appendix_origin_item_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ops_order_items oi WHERE oi.item_id=i.id) AND NOT EXISTS(SELECT 1 FROM ops_items child WHERE child.appendix_origin_item_id=i.id)').n)db.run('DELETE FROM ops_items WHERE id IN(SELECT i.id FROM ops_items i WHERE appendix_origin_item_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ops_order_items oi WHERE oi.item_id=i.id) AND NOT EXISTS(SELECT 1 FROM ops_items child WHERE child.appendix_origin_item_id=i.id))');
 archive(db,access,'order',current.id,current.project_id,current.reference,before);return {deleted:true,id:current.id};
}
function fabrication(db,access,current,body={}){const job=db.get('SELECT * FROM ops_fabrication_jobs WHERE order_id=?',[current.id]);if(!job)fail(404,'Fabrication preparation not found');guard(access,current.project_id,job,body);allowed(db,'fabrication',current.id);const before={...job,revisions:db.all('SELECT * FROM ops_fabrication_revisions WHERE order_id=?',[current.id]),tickets:db.all('SELECT * FROM ops_fabrication_tickets WHERE order_id=?',[current.id])};db.run('DELETE FROM ops_fabrication_tickets WHERE order_id=?',[current.id]);db.run('DELETE FROM ops_fabrication_revisions WHERE order_id=?',[current.id]);db.run('DELETE FROM ops_fabrication_jobs WHERE order_id=?',[current.id]);archive(db,access,'fabrication',current.id,current.project_id,current.reference,before);return {deleted:true,id:current.id};}
function inspection(db,access,id,body={}){const records=require('../inspections/records.cjs'),before=records.get(db,access,id);guard(access,before.project_id,before,body);const rows=db.all(`WITH RECURSIVE children(id) AS (SELECT id FROM inspection_requests WHERE id=? UNION SELECT r.id FROM inspection_requests r JOIN children c ON r.previous_id=c.id OR r.root_id=c.id) SELECT r.* FROM inspection_requests r JOIN children c ON r.id=c.id ORDER BY r.id DESC`,[id]);for(const row of rows)allowed(db,'inspection',row.id,row.submitted_at);for(const row of rows){archive(db,access,'inspection',row.id,row.project_id,row.reference,records.get(db,access,row.id));db.run('DELETE FROM inspection_requests WHERE id=?',[row.id]);}return {deleted:true,id:Number(id)};}
module.exports={initialize,allowed,guard,archive,wasDeleted,delivery,loading,order,fabrication,inspection};
