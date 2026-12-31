'use strict';
const {scopeSql,fail,str}=require('../../certificate-access.cjs');
const preview=require('./preview.cjs');
const review=require('./review.cjs');
const link=require('./server-link.cjs');
const {hash}=require('./transport.cjs');

// This is a read-only handoff. A Studio draft has no authority to release an EC order.
function source(db,o,worksheet=''){
  const config=db.get('SELECT origin FROM hd_projects WHERE enabled=1 AND project=?',[o.project_id]);
  if(!config||!link.authorized(db,o.project_id,config.origin))fail(403,'This project is not enrolled for HD measurement transfer');
  const s=preview.build(db,o,review.mode,worksheet);
  // Require the same reviewed material IDs, roles and revisions as the signed handoff.
  const holds=new Set(s.issues);
  const party=db.get("SELECT p.name projectName,p.code projectCode,c.id customerId,c.display_name customerName FROM cert_projects p JOIN parties c ON c.id=p.customer_id WHERE p.id=?",[o.project_id]);
  if(!party)holds.add('project');
  const catalogRevision=db.get('SELECT revision FROM hd_systems WHERE project=?',[o.project_id])?.revision;
  // Only approved technical identifiers cross into Studio. The signed review format remains unchanged.
  const materialGroups=Object.fromEntries(s.groups.map(g=>[g.key,Object.fromEntries(
    Object.entries(g.selected).map(([role,m])=>[role,{id:m.id,revision:m.revision,kind:m.kind,code:m.code,system:m.system}]))]));
  const rows=s.rows.map((r,i)=>{
    for(const issue of r.issues)holds.add(issue);
    if(r.subframe!=='none')holds.add('subframe');
    const [id,version,surveyId,stages,technicalHash]=s.evidence[i];
    const group=s.rowGroups[id];
    if(!materialGroups[group])holds.add("mapping");
    return {rowId:id,group,unitIds:r.unitIds,itemId:r.sourceItem,itemVersion:version,quantity:r.quantity,
      tag:r.tag,location:r.location,system:r.sourceSystem,survey:r.survey,
      specifications:r.unreviewedFields,fixedPanels:r.fixedPanels,screen:r.screen,
      approvalRef:hash(JSON.stringify([o.project_id,o.id,id,version,surveyId,stages,technicalHash]))};
  });
  if(holds.size)return {holds:[...holds],rows:[]};
  const families=[...new Set(s.groups.map(g=>g.family).filter(Boolean))];
  const systems=[...new Set(s.groups.map(g=>g.selected.frame?.system).filter(Boolean))];
  const sheets=[...new Set(s.groups.map(g=>g.worksheet).filter(Boolean))];
  if(sheets.length>1||sheets.length&&s.groups.some(g=>!g.worksheet)||families.length>1||systems.length>1)return {holds:['mixed_systems'],rows:[]};
  const packet={...(sheets.length?{worksheet:sheets[0],excluded:s.excluded}:{}),...party,materialGroups,catalogRevision,origin:config.origin,projectId:o.project_id,orderId:o.id,orderNumber:o.reference,
    family:families[0]||'',system:systems[0]||'',bindings:s.bindings,rows};
  return {...packet,revision:hash(JSON.stringify(packet)),holds:[]};
}
function register({db,get,base,order}){
  get('/fabrication/hd/projects',(req,access)=>{
    const scope=scopeSql(access,'p.id'), q='%'+str(req.query.q,100)+'%';
    return db.all(`SELECT p.id projectId,p.code projectCode,p.name projectName,
        c.id customerId,c.display_name customerName
      FROM cert_projects p JOIN parties c ON c.id=p.customer_id
      WHERE ${scope.clause} AND (p.name LIKE ? OR p.code LIKE ? OR c.display_name LIKE ? OR p.id=?)
      ORDER BY (p.id=?) DESC,p.id DESC LIMIT 100`,[...scope.params,q,q,q,Number(req.query.id)||0,Number(req.query.id)||0]);
  },'ops_edit');
  get(base+'/hd/orders',(req,access,p)=>db.all(
    "SELECT id,reference,status FROM ops_orders WHERE project_id=? AND kind='manufacturing' ORDER BY id DESC",[p]),'ops_edit');
  get(base+'/orders/:orderId/hd/source',(req,access,p)=>source(db,order(req,p),str(req.query.worksheet,500)),'ops_release');
}
module.exports={register,source};
