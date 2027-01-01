'use strict';
const {fail,idOf,parse,lookup,inScope}=require('./certificate-access.cjs');
const {projectLookupKeys}=require('./certificate-projects.cjs');
const {can}=require('./document-permissions.cjs');
const {wrap,row}=require('./project-operations/reports.cjs');

function authorize(access,query,format){
  const user=access.user;
  if(!['customer-report','statement','payments','invoice','offer','progress-certificates','work'].every(k=>can(user,k))||
    !access.capabilities.includes('ops_view')||!access.capabilities.includes('view_collections')||
    (format!=='view'&&!can(user,'customer-report','create'))||
    (query.compact==='1'&&!can(user,'customer-report','edit')))
    fail(403,'Customer report access requires source records, project operations and collections access');
  for(const key of ['approved','open','has_projects','openings']){
    if(query[key]&&!['all','yes','no'].includes(query[key]))fail(400,'Invalid customer report filter');
  }
  if(query.balance&&!['all','due','credit','settled'].includes(query.balance))fail(400,'Invalid balance filter');
  if(query.project_id&&!idOf(query.project_id))fail(400,'Invalid project');
}

function build(db,access,customers,query,ledger){
  const projectId=idOf(query.project_id);
  if(projectId&&!inScope(access,projectId))fail(404,'Project not found');
  const byId=new Map(customers.map(c=>[c.id,{id:c.id,name:c.display_name,code:c.code||'',projects:0,approved:0,open:0,openings:0,balance:0,last:'',activity:''}]));
  const indexed=new Map(),projectMap=new Map();
  const projectRows=db.all(`SELECT p.id,p.customer_id,p.name,p.code,p.alternate_name,json_extract(p.raw_json,'$.name_history') name_history,
    op.details FROM cert_projects p LEFT JOIN ops_projects op ON op.project_id=p.id`);
  for(const p of projectRows){
    const c=byId.get(p.customer_id);
    if(!c||!inScope(access,p.id)||(projectId&&projectId!==p.id))continue;
    c.projects++;
    const details=parse(p.details,{});
    const project={customer:c,closed:/^(مكتمل|مغلق|ملغي|completed|closed|cancelled)$/i.test(details.status||''),modes:details.invoice_modes||{}};
    projectMap.set(p.id,project);
    for(const key of projectLookupKeys(p)){
      const k=c.id+':'+key;
      indexed.set(k,indexed.has(k)?null:project);
    }
  }
  const owner=r=>{
    if(r.project_id)return projectMap.get(r.project_id)?.customer;
    if(access.all_projects&&!projectId)return byId.get(r.party_id);
    // A name that cannot be matched to an assigned project cannot be disclosed.
    return indexed.get(r.party_id+':'+lookup(r.project))?.customer;
  };
  function activity(c,kind,date){
    const day=String(date||'').slice(0,10);
    if(!day)return;
    if(day>c.last){c.last=day;c.activity=kind;}
    else if(day===c.last&&!c.activity.split(',').includes(kind))c.activity+=','+kind;
  }
  if(byId.size){
    // One pass through the statement engine, with its discounts, adjustments,
    // certificate accruals, payments and reversals. Accumulate integer piastres.
    for(const r of ledger(access)){
      const c=owner(r);
      if(!c)continue;
      c.balance+=Math.round(Number(r.debit||0)*100)-Math.round(Number(r.credit||0)*100);
      activity(c,r.document_type,r.entry_date);
    }
    for(const d of db.all(`SELECT id,party_id,project,entry_date,document_type,status FROM documents
      WHERE deleted_at IS NULL AND document_type IN ('invoice','price_offer','payment')`)){
      const c=owner(d);
      if(!c)continue;
      if(d.document_type==='invoice'&&d.status==='approved')c.approved++;
      activity(c,d.document_type,d.entry_date);
    }
    for(const r of db.all(`SELECT project_id,source_document_id,status,created_at FROM ops_orders`)){
      const p=projectMap.get(r.project_id);
      if(!p)continue;
      if(!p.closed&&r.status!=='closed'&&!p.modes[r.source_document_id])p.customer.open++;
      activity(p.customer,'work',r.created_at);
    }
    for(const r of db.all('SELECT project_id,COUNT(*) n FROM ops_items WHERE active=1 GROUP BY project_id')){
      const p=projectMap.get(r.project_id);
      if(p)p.customer.openings+=r.n;
    }
    for(const r of db.all("SELECT project_id,MAX(work_to) day FROM cert_revisions GROUP BY project_id")){
      const p=projectMap.get(r.project_id);
      if(p)activity(p.customer,'progress_certificate',r.day);
    }
    if(can(access.user,'delivery')){
      for(const r of db.all(`SELECT o.project_id,MAX(l.loading_date) day FROM ops_loads l JOIN ops_orders o ON o.id=l.order_id GROUP BY o.project_id
        UNION ALL SELECT m.project_id,MAX(s.loading_date) FROM ops_manual_shipments s JOIN ops_manual_loading_orders m ON m.id=s.loading_order_id GROUP BY m.project_id`)){
        const p=projectMap.get(r.project_id);
        if(p)activity(p.customer,'delivery',r.day);
      }
    }
    if(can(access.user,'loading')){
      for(const r of db.all(`SELECT o.project_id,MAX(l.created_at) day FROM ops_loading_orders l JOIN ops_orders o ON o.id=l.order_id GROUP BY o.project_id
        UNION ALL SELECT project_id,MAX(created_at) FROM ops_manual_loading_orders GROUP BY project_id`)){
        const p=projectMap.get(r.project_id);
        if(p)activity(p.customer,'loading',r.day);
      }
    }
  }
  return [...byId.values()].filter(c=>!projectId||c.projects);
}
function render(data,query,branding){
  const locale=query.locale==='en'?'en':'ar';
  if(!data.rows.length)fail(404,locale==='ar'?'لا يوجد عملاء مطابقون':'No matching customers');
  const table='<table class="ec-customers"><thead>'+row(data.columns,'th')+'</thead><tbody>'+data.rows.map(r=>row(r)).join('')+'</tbody><tfoot>'+row(data.totals)+'</tfoot></table>';
  const style='@page{size:A4 landscape}.ec-customers{table-layout:auto;font-size:9pt;width:100%}.ec-customers td{padding:4px}.ec-customers td:last-child{white-space:nowrap;direction:ltr;text-align:right}.ec-customers tfoot{display:table-row-group;font-weight:bold;background:#eee}.ec-customers tr{break-inside:avoid}.ec-customers thead{display:table-header-group}';
  return {html:wrap({title:data.title,locale,branding,body:table}).replace('</style>',style+'</style>'),locale,name:data.title+'.pdf'};
}
module.exports={build,authorize,render};
