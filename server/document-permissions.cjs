// One policy per employee in the tenant's existing settings table. A missing
// policy is different from an intentionally empty one. Never accept rights
// from the caller's cached profile, even for an existing session.
const types = require('./document-types.json');
const actions = {commercial:['view','create','edit','delete'], project:['view','create','edit','delete'], report:['view','create','edit']};
const commercial = {price_offer:'offer',invoice:'invoice',contractor_certificate:'contractor',payment:'payments'};
const key = id => 'employee_documents_v1:' + Number(id);
const privileged = user => ['manager','admin'].includes(user?.role);
const invalid = () => { throw Object.assign(new Error('Invalid document permissions'),{status:400}); };
function validate(input){
  if (!input || typeof input!=='object' || Array.isArray(input) ||
    Object.keys(input).some(k=>!types.some(([id])=>id===k))) invalid();
  return Object.fromEntries(types.map(([id,,,kind])=>{
    const row=Object.hasOwn(input,id)?input[id]:{};
    if(!row || typeof row!=='object' || Array.isArray(row) ||
       Object.keys(row).some(k=>!actions[kind].includes(k)||typeof row[k]!=='boolean'))invalid();
    return [id,Object.fromEntries(actions[kind].map(k=>[k,row.view===true && row[k]===true]))];
  }));
}
function defaults(user){
  const admin=privileged(user), manager=user.role==='manager';
  return Object.fromEntries(types.map(([id,,,kind])=>{
    const prior = id==='payments'?!!user.can_create_payments:
      ['invoice','offer'].includes(id)&&!!user.can_create_invoices;
    return [id, Object.fromEntries(actions[kind].map(a=>[a, a==='view' ||
      (kind==='project'?manager:admin || (a!=='delete' && prior && (id!=='payments'||a==='create')))]))];
  }));
}
// Before 3.0.10 the project rows held only view/delete. Translate the old
// workflow grants on read, never overriding an explicit decision in the matrix.
function inheritProjectActions(db,user,stored) {
  if (user.role==='manager') return;
  const legacy=types.filter(([id,,,group])=>group==='project' && user.document_permissions[id].view &&
    !Object.hasOwn(stored?.[id]||{},'create') && !Object.hasOwn(stored?.[id]||{},'edit'));
  if(!legacy.length)return;
  let caps;
  try { caps=JSON.parse(db.get('SELECT grants_json FROM cert_access WHERE user_id=?',[user.id])?.grants_json||'[]'); }
  catch {return;}
  if(!Array.isArray(caps))return;
  const has=(...keys)=>keys.every(k=>caps.includes(k));
  for(const [id] of legacy){
    const row=user.document_permissions[id];
    if(id==='progress-certificates'){
      row.create=has('view','create');
      row.edit=has('view','edit_draft');
    }else{
      row.create=row.edit=id==='delivery'?has('ops_view','ops_load','ops_release'):has('ops_view','ops_edit');
    }
  }
}
function attach(db,user){
  if(!user || user.document_permissions)return user;
  const stored=!privileged(user)&&db.get('SELECT value FROM app_settings WHERE key=?',[key(user.id)]);
  user.document_permissions_configured=!!stored;
  let raw;
  if(!stored)user.document_permissions=defaults(user);
  else {
    try { raw=JSON.parse(stored.value);user.document_permissions=validate(raw); }
    catch { user.document_permissions=validate({}); } // corrupted settings fail closed
  }
  inheritProjectActions(db,user,raw);
  user.can_create_invoices=Number(user.document_permissions.invoice.create);
  user.can_create_payments=Number(user.document_permissions.payments.create);
  return user;
}
function prepare(body){
  if(!Object.hasOwn(body,'document_permissions'))return null;
  const policy=validate(body.document_permissions);
  body.can_create_invoices=Number(policy.invoice.create);
  body.can_create_payments=Number(policy.payments.create);
  return policy;
}
function save(db,id,policy){
  if(!policy)return;
  db.run('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP',[key(id),JSON.stringify(policy)]);
}
function can(user,id,action='view'){
  const row=user?.document_permissions?.[id];
  return row?.view===true && row[action]===true;
}
function allCommercial(user){return Object.values(commercial).every(id=>can(user,id));}
function allowedTypes(user){
  return Object.entries(commercial).filter(([,k])=>can(user,k)).map(([type])=>"'"+type+"'").join(',')||'NULL';
}
// Only fixed SQL fragments from the schema above enter these predicates.
function lines(user,alias='wi'){
  if(!user || allCommercial(user))return '1';
  return '(CASE WHEN COALESCE('+alias+'.collection_amount,0)<>0 THEN '+Number(can(user,'payments'))+
    ' ELSE '+alias+'.document_id IN (SELECT id FROM documents WHERE document_type IN ('+allowedTypes(user)+') AND deleted_at IS NULL) END)';
}
// Project assignments constrain mutations of commercial records too. Evaluate
// every linked project, including projects specified only on individual lines.
function within(db,user,doc,items=[]){
  if(privileged(user))return true;
  const scope=db.get('SELECT all_projects FROM cert_access WHERE user_id=?',[user.id]);
  if(!scope || scope.all_projects)return true;
  const pairs=new Map();
  for(const r of [doc,...items]){
    const party=r?.party_id||doc?.party_id, name=String(r?.project||doc?.project||'').trim();
    if(party && (r?.party_role||doc?.party_role)!=='contractor')pairs.set(JSON.stringify([party,name]),[party,name]);
  }
  // Match the project picker, including codes, alternate and former names.
  const {projectLookupKeys}=require('./certificate-projects.cjs');
  const {lookup}=require('./certificate-access.cjs');
  const blocked=new Map();
  for(const [party,name] of pairs.values()){
    if(!blocked.has(party))blocked.set(party,db.all(
      "SELECT p.name,p.code,p.alternate_name,json_extract(p.raw_json,'$.name_history') name_history FROM cert_projects p WHERE p.customer_id=? AND NOT EXISTS (SELECT 1 FROM cert_project_grants g WHERE g.project_id=p.id AND g.user_id=?)",
      [party,user.id]).map(projectLookupKeys));
    if(blocked.get(party).some(keys=>!name||keys.has(lookup(name))))return false;
  }
  return true;
}
function mayDelete(db,user,doc){
  if(!doc || !can(user,commercial[doc.document_type],'delete'))return false;
  if(privileged(user))return true;
  const items=db.all('SELECT DISTINCT party_id,party_role,project,COALESCE(collection_amount,0)<>0 paid FROM work_items WHERE document_id=? AND deleted_at IS NULL',[doc.id]);
  return (!items.some(i=>i.paid)||can(user,'payments','delete'))&&within(db,user,doc,items);
}
module.exports={types,commercial,privileged,validate,attach,prepare,save,can,lines,allCommercial,allowedTypes,within,mayDelete};
