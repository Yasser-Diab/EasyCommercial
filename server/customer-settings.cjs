'use strict';
const {createHash}=require('node:crypto');
const {audit,encode,fail,idOf,inScope,lookup,parse,str}=require('./certificate-access.cjs');
const {getProject,editedCode,customerData,createProject,updateProject,projectLookupKeys}=require('./certificate-projects.cjs');
const {can,mayDelete}=require('./document-permissions.cjs');
const stamp=value=>createHash('sha256').update(encode(value)).digest('hex');
const has=(access,key)=>access.capabilities.includes(key);
function fullScope(db,access,id){
  return access.all_projects || db.all('SELECT id FROM cert_projects WHERE customer_id=?',[id]).every(p=>inScope(access,p.id));
}
function canRemove(access){
  return access.can_admin && access.all_projects && has(access,'create_master');
}
function profile(db,id){
  const data=customerData(db,id);
  return {...data,stamp:stamp(data)};
}
function checkStamp(expected,value){
  if(!expected||expected!==value)fail(409,'Customer information changed. Refresh and review again');
}
// Old offers and invoices can have a free-text project without a project master.
// Only discover those names when the entire customer's scope is visible.
function discover(db,id,access,projects){
  if(!access.all_projects||!has(access,'create_master')||!can(access.user,'offer')||!can(access.user,'invoice'))return [];
  const keys=new Set(projects.flatMap(p=>[...projectLookupKeys(p)]));
  const names=db.all(`SELECT DISTINCT project FROM documents
    WHERE party_id=? AND deleted_at IS NULL AND document_type IN ('price_offer','invoice')
    UNION SELECT DISTINCT w.project FROM work_items w JOIN documents d ON d.id=w.document_id
    WHERE COALESCE(w.party_id,d.party_id)=? AND (d.party_id IS NULL OR d.party_id=?) AND w.deleted_at IS NULL
      AND d.deleted_at IS NULL AND d.document_type IN ('price_offer','invoice')`,[id,id,id]);
  const result=[];
  for(const r of names){
    const key=lookup(r.project);
    if(key&&!keys.has(key)){result.push(str(r.project));keys.add(key);}
  }
  return result;
}
const details=['owner','main_contractor','consultant','location','building','quotation_ref','finishing','drawing_ref',
  'drawing_revision','status','notes','site_phone','approval_party','start_date','delivery_date'];
function projectData(row,allowOps){
  const {ops_details,ops_version,name_history,...project}=row;
  const op=allowOps&&ops_version?parse(ops_details,{}):null;
  if(op)project.operations=Object.fromEntries(details.map(k=>[k,op[k]??'']));
  return {...project,stamp:stamp([project,ops_version])};
}
function projectsFor(db,id){
  return db.all(`SELECT p.id,p.customer_id,p.name,p.alternate_name,p.code,p.address,p.contract_ref,p.contract_date,p.currency,
    json_extract(p.raw_json,'$.name_history') name_history,json_extract(p.raw_json,'$.customer_project_code') customer_project_code,
    o.details ops_details,o.version ops_version FROM cert_projects p LEFT JOIN ops_projects o ON o.project_id=p.id
    WHERE p.customer_id=? ORDER BY p.id DESC`,[id]);
}
function workspace(db,id,access,master){
  const rows=projectsFor(db,id).filter(p=>inScope(access,p.id));
  const all=fullScope(db,access,id),manage=has(access,'manage_settings');
  const canEdit=!!(all&&master&&has(access,'create_master'));
  const canAdd=!!(has(access,'create_master')&&(access.allow_project_creation||access.all_projects));
  return {customer:profile(db,id),projects:rows.map(p=>projectData(p,has(access,'ops_view'))),
    discovered:canAdd?discover(db,id,access,rows):[],can_edit:canEdit,can_manage:manage,
    can_add:canAdd,can_delete:canRemove(access),can_defaults:all&&manage,can_ops:manage&&has(access,'ops_edit')&&has(access,'ops_view')};
}
function saveProject(db,id,access,input){
  const existing=Object.hasOwn(input,'id');
  if(existing&&!has(access,'manage_settings'))fail(403,'Project settings permission required');
  if(!existing&&(!has(access,'create_master')||!(access.allow_project_creation||access.all_projects)))fail(403,'Project creation permission required');
  const original=str(input.source_name);
  const projectId=idOf(input.id);
  if(existing&&(!projectId||!inScope(access,projectId)))fail(404,'Project not found');
  return db.transaction(()=>{
    const rows=projectsFor(db,id);
    const before=rows.find(p=>p.id===projectId);
    const data=input.changes;
    if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Enter project details');
    let key=projectId;
    if(existing){
      if(!before)fail(404,'Project not found');
      checkStamp(input.stamp,projectData(before,has(access,'ops_view')).stamp);
      if(data.operations){
        if(!before.ops_version||!has(access,'ops_edit')||!has(access,'ops_view'))fail(403,'Project operations permission required');
        const core=require('./project-operations/core.cjs');
        const change=Object.fromEntries(details.filter(k=>Object.hasOwn(data.operations,k)).map(k=>[k,data.operations[k]]));
        core.changeProjectDetails(db,core.operation(db,key),{version:before.ops_version,details:change},access.user);
      }
    }else{
      if(original&&(!has(access,'manage_settings')||!discover(db,id,access,rows).includes(original)))
        fail(409,'Source project changed');
      const code=str(data.code)?editedCode(db,'cert_projects','id',null,null,data.code):'';
      const result=createProject(db,{...data,code,name:original||data.name,customer_id:id,raw:null},access.user.id);
      if(!result.created)fail(409,'A project already uses that name, address and contract for this customer');
      key=result.id;
      if(!access.all_projects)db.run('INSERT INTO cert_project_grants(project_id,user_id) VALUES(?,?)',[key,access.user.id]);
    }
    if(existing||original){
      const saved=getProject(db,key);
      updateProject(db,saved,!existing?{...data,code:saved.code}:data);
    }
    audit(db,access.user,existing?'project_details_updated':'project_created',{projectId:key,
      details:{customer_id:id,previous_name:before?.name||original,fields:Object.keys(data)}});
    return projectData(projectsFor(db,id).find(p=>p.id===key),has(access,'ops_view'));
  });
}
module.exports={profile,checkStamp,stamp,fullScope,workspace,saveProject,canRemove};
