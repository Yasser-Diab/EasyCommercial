'use strict';
const {audit,encode,fail}=require('./certificate-access.cjs');
const {profile,stamp,canRemove,checkStamp}=require('./customer-settings.cjs');
const {mayDelete}=require('./document-permissions.cjs');

// Review and execution use the same live records. Only a named, unchanged set
// of unapproved offers/invoices can be removed with the customer.
function review(db,id,access){
  if(!canRemove(access))fail(403,'Customer deletion requires administrator and full project access');
  const customer=profile(db,id);
  const projects=db.all('SELECT id,name,code FROM cert_projects WHERE customer_id=? ORDER BY id',[id]);
  const problems={};
  const add=(key,count=1)=>{if(count)problems[key]=(problems[key]||0)+count;};
  const ids=encode(projects.map(p=>p.id));
  const scope=' IN (SELECT value FROM json_each(?))';
  const count=(key,sql,params=[ids])=>add(key,db.get('SELECT COUNT(*) n FROM '+sql,params).n);
  const tables=new Set(db.all("SELECT name FROM sqlite_master WHERE type='table'").map(r=>r.name));
  if(projects.length){
    count('certificates','cert_revisions WHERE project_id'+scope);
    count('payments','cert_receipts WHERE project_id'+scope);
    count('history','cert_legacy_records WHERE project_id'+scope);
    count('work','ops_orders WHERE project_id'+scope);
    count('items','ops_items WHERE project_id'+scope);
    count('loading','ops_loading_orders l JOIN ops_orders o ON o.id=l.order_id WHERE o.project_id'+scope);
    count('delivery','ops_loads l JOIN ops_orders o ON o.id=l.order_id WHERE o.project_id'+scope);
    count('loading','ops_manual_loading_orders WHERE project_id'+scope);
    if(tables.has('ops_manual_shipments'))count('delivery','ops_manual_shipments s JOIN ops_manual_loading_orders m ON m.id=s.loading_order_id WHERE m.project_id'+scope);
    if(tables.has('inspection_requests'))count('inspections','inspection_requests WHERE project_id'+scope);
    if(tables.has('ops_fabrication_standalone'))count('fabrication','ops_fabrication_standalone WHERE project_id'+scope+
      (tables.has('ops_retired_fabrication')?' AND id NOT IN (SELECT id FROM ops_retired_fabrication)':''));
  }
  const docs=db.all(`SELECT d.id,d.document_type,d.document_no,d.operation_no,d.status,d.party_id,d.project,d.updated_at,
    EXISTS(SELECT 1 FROM ops_source_approvals a WHERE a.document_id=d.id) approved
    FROM documents d WHERE d.deleted_at IS NULL AND (d.party_id=? OR d.id IN
      (SELECT document_id FROM work_items WHERE party_id=? AND deleted_at IS NULL)) ORDER BY d.id`,[id,id]);
  const lines=db.all(`SELECT w.id,w.document_id,w.party_id,w.document_status,w.collection_amount,w.updated_at,w.deleted_at,
      w.description,w.project,w.quantity,w.unit_price,w.gross_total,w.net_total
    FROM work_items w WHERE w.document_id IN (SELECT value FROM json_each(?))
      OR (w.party_id=? AND w.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=w.document_id))
    ORDER BY w.id`,[encode(docs.map(d=>d.id)),id]);
  const docIds=new Set(docs.map(d=>d.id));
  const protectedDocs=new Set();
  for(const line of lines){
    if(line.party_id!=null&&line.party_id!==id){add('shared');continue;}
    if(line.deleted_at)continue;
    if(!docIds.has(line.document_id))add('work');
    if(Number(line.collection_amount))protectedDocs.add(line.document_id);
    if(line.document_status==='approved')add('approved');
  }
  count('shared','work_items WHERE source_customer_id=? AND deleted_at IS NULL AND (party_id IS NULL OR party_id<>?)',[id,id]);
  const drafts=[];
  for(const doc of docs){
    if(doc.party_id!==id){add('shared');continue;}
    if(doc.document_type==='payment'||protectedDocs.has(doc.id)){add('payments');continue;}
    if(doc.approved||doc.status==='approved'){add('approved');continue;}
    if(doc.status!=='draft'||!['invoice','price_offer'].includes(doc.document_type)){add('work');continue;}
    if(!mayDelete(db,access.user,doc)){add('permission');continue;}
    drafts.push(doc);
  }
  // A link to another project's operations is a hard stop, even if that
  // project belongs to a different customer. Never cascade through a BOQ.
  if(drafts.length){
    const refs=encode(drafts.map(d=>d.id));
    for(const relation of ['ops_projects WHERE boq_id','ops_project_boqs WHERE document_id','ops_changes WHERE adjustment_id',
      'ops_orders WHERE source_document_id','ops_items WHERE source_document_id'])
      count('linked',relation+scope,[refs]);
    count('linked','ops_items WHERE source_line_id IN (SELECT id FROM work_items WHERE document_id'+scope+')',[refs]);
  }
  const blocked=Object.keys(problems).length>0;
  return {customer_id:id,name:customer.display_name,code:customer.code,projects,problems,blocked,drafts,
    stamp:blocked?null:stamp([customer.stamp,projects,docs,lines])};
}

function remove(db,id,access,body={},legacy=false){
  return db.transaction(()=>{
    const plan=review(db,id,access);
    if(plan.blocked)fail(409,'This customer has protected records. Review customer details');
    if(!legacy||plan.drafts.length||plan.projects.length){
      checkStamp(body.stamp,plan.stamp);
      if(body.confirm_customer!==true || (plan.drafts.length&&body.delete_drafts!==true))
        fail(409,'Confirm the customer and listed draft deletions');
    }
    const ids=encode(plan.projects.map(p=>p.id));
    const docs=encode(plan.drafts.map(d=>d.id));
    if(plan.drafts.length){
      db.run('DELETE FROM work_items WHERE document_id IN (SELECT value FROM json_each(?))',[docs]);
      db.run("DELETE FROM documents WHERE party_id=? AND status='draft' AND document_type IN ('price_offer','invoice') AND id IN (SELECT value FROM json_each(?))",[id,docs]);
    }
    // Preserve old audit trails and already deleted records without leaving
    // foreign keys that refer to a live directory entry.
    db.run('UPDATE documents SET party_id=NULL WHERE party_id=? AND deleted_at IS NOT NULL',[id]);
    db.run('UPDATE work_items SET party_id=NULL WHERE party_id=? AND (deleted_at IS NOT NULL OR document_id IN (SELECT id FROM documents WHERE deleted_at IS NOT NULL))',[id]);
    const tables=new Set(db.all("SELECT name FROM sqlite_master WHERE type='table'").map(r=>r.name));
    if(tables.has('inspection_profiles')){
      const where="(scope='customer' AND scope_id=?) OR (scope='project' AND scope_id IN (SELECT value FROM json_each(?)))";
      db.run('DELETE FROM inspection_profiles WHERE '+where,[id,ids]);
      db.run('DELETE FROM inspection_template_history WHERE template_id IN (SELECT id FROM inspection_templates WHERE '+where+')',[id,ids]);
      db.run('DELETE FROM inspection_templates WHERE '+where,[id,ids]);
      db.run('DELETE FROM inspection_sequences WHERE project_id IN (SELECT value FROM json_each(?))',[ids]);
      db.run('DELETE FROM inspection_assets WHERE customer_id=? OR project_id IN (SELECT value FROM json_each(?))',[id,ids]);
    }
    if(plan.projects.length){
      for(const table of ['ops_audit','cert_audit'])
        db.run('UPDATE '+table+' SET project_id=NULL WHERE project_id IN (SELECT value FROM json_each(?))',[ids]);
      db.run('DELETE FROM ops_projects WHERE project_id IN (SELECT value FROM json_each(?))',[ids]);
      db.run('DELETE FROM cert_projects WHERE customer_id=?',[id]);
    }
    db.run("DELETE FROM parties WHERE role='customer' AND id=?",[id]);
    audit(db,access.user,'customer_deleted',{details:{customer_id:id,code:plan.code,projects:plan.projects,
      drafts:plan.drafts.map(d=>({id:d.id,reference:d.operation_no}))}});
    return {ok:true,id,deleted_drafts:plan.drafts.length,deleted_projects:plan.projects.length};
  });
}
module.exports={review,remove};
