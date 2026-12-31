const {createHash,randomUUID}=require('node:crypto');
function identity(db){let id=db.get("SELECT value FROM app_settings WHERE key='project_export_identity'")?.value;if(!id){id=randomUUID();db.run("INSERT OR IGNORE INTO app_settings(key,value) VALUES('project_export_identity',?)",[id]);id=db.get("SELECT value FROM app_settings WHERE key='project_export_identity'").value;}return id;}
const folders={loading:'Loading orders',delivery:'Delivery notes',manufacturing:'Manufacturing orders','assembly-summary':'Assembly orders',cutting:'Cutting orders',drawings:'Workshop drawings',tickets:'Tickets',glass:'Glass orders',accessories:'Accessory orders','accessory-appendix':'Accessory appendices',appendix:'Cutting appendices',materials:'Material takeoffs',IR:'Inspection requests',MIR:'Material inspection requests',offer:'Price offers',price_offer:'Price offers',invoice:'Invoices',statement:'Account statements',certificate:'Progress certificates',bundle:'Manufacturing orders',approvals:'Approvals',maintenance:'Maintenance orders',installation:'Installation reports',iso_ipc:'ISO-IPC certificates'};
function resolve(db,req){
 const route=req.path||req.url||'',q={...req.query,...req.body};let projectId=Number(q.project_id)||null,kind=q.kind,match;
 if(route.includes('/delivery-summary/')){
  const project=req.deliveryProject&&db.get('SELECT name FROM cert_projects WHERE id=?',[req.deliveryProject]);
  return project?{key:'database:'+identity(db)+'|project:'+req.deliveryProject,name:project.name,folder:folders.delivery}:null;
 }
 if((match=route.match(/\/projects\/(\d+)/)))projectId=Number(match[1]);
 if((match=route.match(/\/loading-orders\/(\d+)/))){projectId=db.get('SELECT project_id FROM ops_manual_loading_orders WHERE id=?',[Number(match[1])])?.project_id;kind='loading';}
 if((match=route.match(/\/delivery-notes\/(manual-)?(\d+)/))){projectId=match[1]?db.get('SELECT o.project_id FROM ops_manual_shipments s JOIN ops_manual_loading_orders o ON o.id=s.loading_order_id WHERE s.id=?',[Number(match[2])])?.project_id:db.get('SELECT o.project_id FROM ops_loads s JOIN ops_orders o ON o.id=s.order_id WHERE s.id=?',[Number(match[2])])?.project_id;kind='delivery';}
 if((match=route.match(/\/inspections\/requests\/(\d+)/))){const r=db.get('SELECT project_id,kind FROM inspection_requests WHERE id=?',[Number(match[1])]);projectId=r?.project_id;kind=r?.kind;}
 if((match=route.match(/\/certificates\/(\d+)/))){projectId=db.get('SELECT project_id FROM cert_revisions WHERE id=?',[Number(match[1])])?.project_id;kind='certificate';}
 if(route.includes('/documents/statement/'))kind='statement';
 if(route.includes('/shipments/'))kind='delivery';
 if(route.includes('/installation/'))kind='installation';if(route.includes('/iso-ipc/'))kind='iso_ipc';
 if(route.includes('/export-jobs/'))kind='bundle';
 let context;
 if((match=route.match(/\/fabrication\/standalone\/(\d+)/))){const r=db.get('SELECT metadata FROM ops_fabrication_standalone WHERE id=?',[Number(match[1])]);if(r){const m=JSON.parse(r.metadata),hits=db.all('SELECT p.id FROM cert_projects p JOIN parties c ON c.id=p.customer_id WHERE p.name=? AND (c.display_name=? OR ?=\'\')',[m.project||'',m.customer||'',m.customer||'']);if(hits.length===1)projectId=hits[0].id;else if(m.project)context={key:'workshop-project:'+createHash('sha256').update(JSON.stringify([m.customer,m.project])).digest('hex'),name:m.project};}}
 if(q.document_id){const d=db.get('SELECT party_id,project,document_type FROM documents WHERE id=?',[Number(q.document_id)]);if(d){kind=d.document_type;const hits=db.all('SELECT id FROM cert_projects WHERE customer_id=? AND name=?',[d.party_id,d.project]);if(hits.length===1)projectId=hits[0].id;else if(d.project)context={key:'commercial-project:'+createHash('sha256').update(JSON.stringify([d.party_id,d.project])).digest('hex'),name:d.project};}}
 if(!projectId&&q.project){const hits=db.all('SELECT id FROM cert_projects WHERE name=? AND (? IS NULL OR customer_id=?)',[q.project,Number(q.party_id)||null,Number(q.party_id)||null]);if(hits.length===1)projectId=hits[0].id;}
 if(projectId){const p=db.get('SELECT name FROM cert_projects WHERE id=?',[projectId]);if(p)context={key:'project:'+projectId,name:p.name};}
 return context?{...context,key:'database:'+identity(db)+'|'+context.key,folder:folders[kind]||(/fabrication/.test(route)?'Manufacturing orders':'Project reports')}:null;
}
function middleware(db){return(req,res,next)=>{const write=res.writeHead;res.writeHead=function(...args){if(res.statusCode<300&&/\/(pdf|xlsx|html|download|preview)(?:\?|$|\/)/.test(req.path||'')){try{const c=resolve(db,req);if(c){res.setHeader('X-Project-Export',encodeURIComponent(JSON.stringify(c)));res.setHeader('Access-Control-Expose-Headers',[res.getHeader('Access-Control-Expose-Headers'),'X-Project-Export'].filter(Boolean).join(', '));}}catch{/* Export routing must never prevent a report from downloading. */}}return write.apply(this,args);};next();};}
module.exports={resolve,middleware,folders};
