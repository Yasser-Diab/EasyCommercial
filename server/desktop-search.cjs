'use strict';
const {accessFor,scopeSql}=require('./certificate-access.cjs');
const normalize=s=>String(s??'').normalize('NFKC').toLowerCase()
 .replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
 .replace(/[ـً-ْ]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const compact=s=>normalize(s).replaceAll(' ','');
const num=s=>s.replace(/^0+(?=\d)/,'');
function prepare(q){
 const key=normalize(String(q||'').slice(0,160)),flat=compact(key),tokens=key.split(' ').filter(Boolean);
 return {key,flat,tokens};
}
function index(row){
 const text=normalize([row.ref,row.docNo,row.project,row.projectCode,row.customer,row.customerCode,row.terms].join(' '));
 const ref=compact(row.ref),parts=normalize(row.ref).match(/\d+/g)||[];
 return {text,ref,parts,n:parts.join(''),words:new Set((text.match(/\d+/g)||[]).map(num))};
}
function score({key,flat,tokens},x){
 if(!key)return 0;
 if(x.ref===flat||x.n===flat)return 100;
 if(/^\d+$/.test(flat)&&x.n&&num(x.n)===num(flat))return 97;
 const last=x.parts.at(-1);
 if(last&&x.ref.includes('wo')&&(/^wo\d+$/.test(flat)&&num(flat.slice(2))===num(last)||flat===x.parts.slice(0,-1).join('')+num(last)))return 95;
 if(x.ref.endsWith(flat))return 85;
 if(x.ref.includes(flat))return 80;
 if(tokens.every(t=>/^\d+$/.test(t)?x.words.has(num(t))||t.length>=3&&x.n.includes(t):x.text.includes(t)||(/^wo\d+$/.test(t)&&x.ref.includes('wo')&&num(t.slice(2))===num(last))))return x.text.includes(key)?65:55;
 return 0;
}
function orderMatches(db,access,q,customer){
 const query=prepare(q),matches=new Map();
 if(!query.key)return matches;
 const scope=scopeSql(access,'o.project_id');
 for(const row of db.all("SELECT o.id,o.project_id,o.reference ref,p.name project,c.display_name customer FROM ops_orders o JOIN cert_projects p ON p.id=o.project_id JOIN parties c ON c.id=p.customer_id WHERE "+scope.clause+" AND (? IS NULL OR c.id=?)", [...scope.params,customer,customer])){
   const rank=score(query,index({ref:row.ref}));
   if(rank&&(matches.get(row.project_id)?.rank||0)<rank)matches.set(row.project_id,{rank,ref:row.ref,id:row.id});
 }
 return matches;
}
// Keep a process-local index of labels only. Apply fresh access checks before returning any matches.
const cache=new WeakMap();
function build(db){
 const rows=[];
 function add(kind,sql){
   for(const r of db.all(sql)){
     const entry={...r,kind:r.kind||kind};
     const x=index(entry);
     delete entry.terms;
     rows.push({entry,x});
   }
 }
 const project="p.id projectId,p.name project,p.code projectCode,c.id partyId,c.display_name customer,cp.code customerCode";
 const joins=" JOIN parties c ON c.id=p.customer_id LEFT JOIN cert_customer_profiles cp ON cp.customer_id=c.id ";
 add('projects',"SELECT p.id,p.code ref,"+project+",p.alternate_name terms FROM cert_projects p"+joins);
 add('customers',"SELECT c.id,c.id partyId,c.display_name customer,COALESCE(cp.code,c.id) ref,c.base_name||' '||COALESCE(c.phone,'') terms,CASE WHEN c.role='contractor' THEN 'contractor' ELSE 'customers' END kind FROM parties c LEFT JOIN cert_customer_profiles cp ON cp.customer_id=c.id");
 add('commercial', "SELECT d.id,d.operation_no ref,d.document_type type,d.status,d.project,d.party_id partyId,COALESCE(c.display_name,d.customer_name) customer,c.role,cp.code customerCode,d.report_language language,d.document_no docNo,"+
 "COALESCE(d.title,'')||' '||COALESCE(d.building_unit,'')||' '||COALESCE(a.labels,'') terms FROM documents d LEFT JOIN parties c ON c.id=d.party_id LEFT JOIN cert_customer_profiles cp ON cp.customer_id=c.id "+
 "LEFT JOIN (SELECT document_id,group_concat(DISTINCT COALESCE(description,'')||' '||COALESCE(work_type,'')||' '||COALESCE(profile_spec,'')||' '||COALESCE(glass_spec,'')||' '||COALESCE(building_unit,'')||' '||COALESCE(floor_apartment,'')||' '||COALESCE(project,'')) labels FROM work_items WHERE deleted_at IS NULL GROUP BY document_id) a ON a.document_id=d.id WHERE d.deleted_at IS NULL AND d.document_type IN ('price_offer','invoice','contractor_certificate','payment')");
 const link=" JOIN cert_projects p ON p.id=x.project_id"+joins;
 add('progress-certificates',"SELECT x.id,'IPC-'||COALESCE(x.official_number,x.legacy_number,x.reserved_number,x.id) ref,"+project+" FROM cert_revisions x"+link+" WHERE x.status<>'historical'");
 add('work',"SELECT x.id,x.reference ref,"+project+",COALESCE(d.operation_no,'')||' '||COALESCE(d.document_no,'')||' '||COALESCE(a.labels,'') terms FROM ops_orders x"+link+" LEFT JOIN documents d ON d.id=x.source_document_id AND d.deleted_at IS NULL LEFT JOIN (SELECT oi.order_id,group_concat(DISTINCT i.code||' '||i.system||' '||COALESCE(json_extract(i.commercial,'$.description'),'')) labels FROM ops_order_items oi JOIN ops_items i ON i.id=oi.item_id GROUP BY oi.order_id) a ON a.order_id=x.id");
 add('loading',"SELECT x.id,x.reference ref,x.source,x.order_id orderId,"+project+" FROM (SELECT id,reference,project_id,'manual' source,NULL order_id FROM ops_manual_loading_orders UNION ALL SELECT l.id,l.reference,o.project_id,'linked',o.id FROM ops_loading_orders l JOIN ops_orders o ON o.id=l.order_id) x"+link);
 add('delivery',"SELECT x.id,x.reference ref,x.terms,"+project+" FROM (SELECT l.id,COALESCE(json_extract(l.shipment_data,'$.document_reference'),l.reference) reference,o.reference terms,o.project_id FROM ops_loads l JOIN ops_orders o ON o.id=l.order_id WHERE NOT EXISTS(SELECT 1 FROM ops_manual_shipments m WHERE m.linked_load_id=l.id) UNION ALL SELECT 'manual-'||s.id,COALESCE((SELECT reference FROM document_edit_history WHERE kind='manual_delivery' AND document_id=s.id AND is_correction=1 ORDER BY id DESC LIMIT 1),s.reference),m.reference,m.project_id FROM ops_manual_shipments s JOIN ops_manual_loading_orders m ON m.id=s.loading_order_id) x"+link);
 const byParty=new Map();
 for(const {entry:r} of rows)if(r.kind==='projects'){
   const list=byParty.get(r.partyId)||[];list.push(r);byParty.set(r.partyId,list);
 }
 for(const {entry:r} of rows)if(r.kind==='commercial'){
   r.kind=({invoice:'invoice',price_offer:'offer',payment:'payments',contractor_certificate:'claim'})[r.type];
 }
 return {rows,byParty,revision:db.searchRevision};
}
function search(db,access,q,offset=0){
 const query=prepare(q);
 if(!query.key)return {items:[],total:0};
 let store=cache.get(db);
 if(!store||store.revision!==db.searchRevision){store=build(db);cache.set(db,store)}
 const visible=new Set(access.project_ids),canSee=id=>access.all_projects||visible.has(id);
 const canOps=access.capabilities.includes('ops_view'),canCert=access.enabled&&access.capabilities.includes('view');
 const found=[];
 for(const {entry:r,x} of store.rows){
   const kind=r.kind==='claim'?'contractor':r.kind;
   if(access.document_permissions?.[kind]?.view===false)continue;
   if(r.projectId&&!canSee(r.projectId))continue;
   if(['work','projects','loading','delivery'].includes(r.kind)&&!canOps)continue;
   if(['customers','progress-certificates'].includes(r.kind)&&!canCert)continue;
   if(!access.all_projects&&!r.projectId&&r.role!=='contractor'&&r.kind!=='contractor'){
     const linked=store.byParty.get(r.partyId)||[];
     const projects=r.project?linked.filter(p=>normalize(p.project)===normalize(r.project)):linked;
     if(projects.length&&!projects.every(p=>canSee(p.id))&&!(r.kind==='customers'&&projects.some(p=>canSee(p.id))))continue;
   }
   const rank=score(query,x);
   if(rank)found.push({rank,r});
 }
 found.sort((a,b)=>b.rank-a.rank||Number(b.r.id)-Number(a.r.id));
 const start=Math.max(0,Math.floor(Number(offset)||0));
 return {total:found.length,items:found.slice(start,start+10).map(v=>v.r)};
}
function register(app,db){
 app.get('/api/desktop/search',(req,res)=>res.json(search(db,accessFor(db,req),req.query.q,req.query.offset)));
}
module.exports={register,search,orderMatches,normalize,prepare,score,index};
