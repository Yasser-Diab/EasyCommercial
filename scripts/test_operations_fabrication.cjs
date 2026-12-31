const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,db,user,customer,origin})=>{
 const specs=require('../server/project-operations/specifications.cjs');
 for(const category of ['windows','doors']){
  const config=specs.configuration(db,category,category+'-hinged-1-top-sides');
  const clean=specs.cleanTechnical(db,category,config,{quantity:1,leaves:1,width_mm:1000,height_mm:1500,lock:'Multipoint espagnolette',lock_right:'Unrequested side'});
  assert.equal(clean.lock,'Multipoint espagnolette');assert.equal(clean.lock_right,undefined);
  const sided=specs.cleanTechnical(db,category,config,{...clean,sided_locks:true,lock_right:'Right handle',lock_left:'Passive latch'});assert.equal(sided.lock_right,'Right handle');assert.equal(sided.lock_left,'Passive latch');
 }
 const tilt=specs.systemSeeds().find(system=>system.category==='windows'&&system.tags.includes('tilt'));
 assert.equal(specs.cleanTechnical(db,'windows',specs.configuration(db,'windows',tilt.id),{leaves:1,lock:'Tilt locking handle'}).lock,'Tilt locking handle');
 const vehicle=await api('/certificates/company-library/vehicles','POST',{plate:'ب س ١٢٣',plate_en:'BS 123',model:'Chevrolet Jumbo 7000'});
 const directory=await api('/certificates/company-library');assert.ok(directory.vehicles.some(row=>row.plate_en==='BS 123'));
 const project=await api('/certificates/projects','POST',{name:'Fabrication integration',customer_id:customer.id},201),scope='/project-operations/projects/'+project.id;
 const document=db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,party_role,project,customer_name) VALUES('invoice',991129,'991129','draft',?,'customer',?,?)",[customer.id,project.name,customer.name]).lastInsertRowid;
 for(const name of ['Fabrication window A','Fabrication window B'])db.run("INSERT INTO work_items(document_id,party_id,project,description,item_count,width_cm,height_cm,total_quantity,quantity,unit,unit_code,rate,gross_total,net_total) VALUES(?,?,?,?,2,100,150,2,2,'Pcs','count',10,20,20)",[document,customer.id,project.name,name]);
 await api('/documents/'+document,'PUT',{status:'approved'});await api(scope,'POST',{boq_id:document});
 const source=(await api(scope+'/items?all=1')).items;
 await api(scope+'/specifications','POST',{remember:false,rows:source.map(item=>({id:item.id,version:item.version,category:'windows',system:'windows-8',technical:{...item.technical,leaves:2,frames_per_opening:1,screen_leaves:0,lock_right:'Handle',lock_left:'Espagnolette',floor:'Ground Floor',room:'Apartment 2',tag:'FAB-'+item.id}}))});
 let order=await api(scope+'/orders','POST',{source_document_id:document,include_all:true,items:source.map(item=>({item_id:item.id,quantity:2}))}),endpoint=scope+'/orders/'+order.id,fab=endpoint+'/fabrication';
 assert.ok((await api('/project-operations/fabrication/orders')).some(row=>row.id===order.id));
 const meta=await api('/project-operations/fabrication/library?mode=meta');assert.ok(meta.recipes.length>=693);assert.ok(meta.families.some(row=>row.name==='P.S. Big / 9600'));
 const profile=await api('/project-operations/fabrication/library?system=P.S.%20Big%20%2F%209600&q=PS9632');assert.ok(profile.items.some(row=>row.code==='PS9632'));
 await api('/project-operations/fabrication/components','POST',{system:'QA System',type:'Profile',role:'screen',code:'QA-SCREEN',label:'QA screen profile',source:'Fixture drawing p.1'});
 assert.ok((await api('/project-operations/fabrication/library?system=QA%20System&role=screen')).items.some(row=>row.code==='QA-SCREEN'));
 let draft=await api(fab);assert.equal(draft.rows.length,2);
 const recipe={id:'QA-RULE',cat:'Custom',system:'QA System',desc:'Fixture 2 leaves and screen',basis:'W/H = overall opening dimensions in mm',req:'W,H',src:'Test fixture drawing — not a production deduction',configuration:{mechanism:'sliding',leaves:2},items:[
  ['Profile','Frame horizontal','QA-FRAME','W','',2,'45/45','','','','Custom rule','mm','Outside tip','Frame assembly','','frame'],
  ['Profile','Frame vertical','QA-FRAME','H','',2,'45/45','','','','Custom rule','mm','Outside tip','Frame assembly','','frame'],
  ['Profile','Leaf vertical','QA-LEAF','H-100','',4,'45/45','','','','Custom rule','mm','Outside tip','Leaf assembly','','leaf'],
  ['Profile','Flyscreen horizontal','QA-SCREEN','W/2-50','',2,'45/45','','','','Custom rule','mm','Outside tip','Screen assembly','','screen'],
  ['Profile','Flyscreen vertical','QA-SCREEN','H-50','',2,'45/45','','','','Custom rule','mm','Outside tip','Screen assembly','','screen'],
  ['Profile','Sliding interlock blade','QA-BLADE','H-100','',2,'90/90','','','','Custom rule','mm','End to end','Fit to leaf','','blade'],
  ['Accessory','Rollers','MAC QA','', '',4,'','','','','Custom rule','pcs','','Leaf assembly','','other']
 ]};
 await api('/project-operations/fabrication/rules','POST',{validate_only:true,system:'QA System',mechanism:'sliding',leaves:2,recipe});assert.equal(db.get('SELECT COUNT(*) n FROM ops_fabrication_rules').n,0,'Per-opening rules do not create global defaults');
 await api('/project-operations/fabrication/rules','POST',{system:'QA System',frame:'QA-FRAME',leaf:'QA-LEAF',mechanism:'sliding',leaves:2,screenCount:1,screenProfile:'QA-SCREEN',name:'QA shared frame and screen',recipe});
 draft.rows=draft.rows.map((row,index)=>({...row,system:'QA System',frame:'QA-FRAME',leaf:'QA-LEAF',screenProfile:'QA-SCREEN',screenCount:1,verifiedBasis:true,shopReview:'Test reviewer',...(index===0?{recipe_override:recipe}:{})}));
 assert.ok((await api('/certificates/company-library/items?category_id=aluminum&q=QA-SCREEN')).some(row=>row.code==='QA-SCREEN'));
 const calculated=await api(fab+'/calculate','POST',draft);assert.ok(calculated.results.every(result=>result.issues.length===0),JSON.stringify(calculated.results.map(row=>row.issues)));assert.equal(calculated.results[0].lines.find(line=>line.group==='screen').first,450);assert.equal(calculated.results[0].lines.find(line=>line.group==='blade').total,4);
 draft=await api(fab,'POST',draft);await api(fab,'POST',{...draft,version:0},409);
 await api(fab+'/issue','POST',{version:draft.version},409);
 const catalogue=await api('/project-operations/catalogue');for(const stage of [...catalogue.approvalParts,'manufacturing'])await api(endpoint+'/approvals','POST',{stage,approved:true});
 await api(fab+'/loading-components','POST',{version:draft.version});order=await api(endpoint);assert.ok(order.parts.filter(part=>part.kind==='screens').every(part=>part.required===2));
 draft=await api(fab+'?refresh_source=1');assert.ok(draft.rows.every(row=>row.screenCount===1));draft.rows=draft.rows.map(row=>({...row,shopReview:'Test reviewer',verifiedBasis:true}));draft=await api(fab,'POST',draft);
 for(const stage of [...catalogue.approvalParts,'manufacturing'])await api(endpoint+'/approvals','POST',{stage,approved:true});
 draft=await api(fab+'/issue','POST',{version:draft.version});assert.equal(draft.revisions[0].revision,1);
 const service=await import('../server/fabrication/service.mjs'),current=require('../server/project-operations/production.cjs').order(db,project.id,order.id);
 const started=performance.now(),bulk=service.evaluate(db,Array.from({length:1000},(_,i)=>({...draft.rows[0],id:'bulk-'+i,tag:'B-'+i})));const elapsed=performance.now()-started;assert.equal(bulk.length,1000);assert.ok(bulk.every(row=>row.issues.length===0));assert.ok(elapsed<5000,'1,000 openings calculate without blocking for more than 5 seconds');console.log('1,000-opening calculation: '+Math.round(elapsed)+' ms');
 const main=service.output(db,current,{kind:'assembly',revision:1,locale:'en'},{}).html,appendix=service.output(db,current,{kind:'appendix',revision:1,locale:'en'},{}).html;
 assert.ok(!main.includes('QA-BLADE')&&!main.includes('Sliding interlock blade'));assert.ok(appendix.includes('QA-BLADE')&&appendix.includes('1,400'));assert.ok(main.includes('QA-SCREEN')&&!main.includes('MAC QA'));assert.ok(service.output(db,current,{kind:'accessory-appendix',revision:1,locale:'en'},{}).html.includes('MAC QA'));
 const target=path.resolve('tmp/operations-fabrication-208-review');fs.mkdirSync(target,{recursive:true});
 for(const locale of ['en','ar'])for(const kind of ['assembly','appendix'])fs.writeFileSync(path.join(target,kind+'-'+locale+'.pdf'),await api(fab+'/pdf','POST',{kind,locale,revision:1}));
 db.run("UPDATE document_edit_locks SET first_locked_at='2000-01-01T00:00:00Z' WHERE kind='fabrication' AND document_id=?",[order.id]);await api(fab,'POST',draft,409);await api(fab+'/loading-components','POST',{version:draft.version},409);
 draft=await api(fab,'POST',{...draft,correction:true,reason:'Fixture correction'});assert.ok(draft.edit_window.editable);
 const old=structuredClone(draft);db.run("UPDATE ops_order_items SET specification=json_set(specification,'$.technical.width_mm',1100) WHERE id=?",[Number(draft.rows[0].id)]);
 assert.equal((await api(fab)).rows[0].source_changed,true);await api(fab,'POST',draft,409);
 const historical=service.output(db,current,{kind:'appendix',revision:1,locale:'en'},{}).html;assert.equal(historical,appendix,'Issued revisions retain original dimensions and calculations');
 db.run("UPDATE ops_order_items SET specification=json_set(specification,'$.technical.width_mm',1000) WHERE id=?",[Number(draft.rows[0].id)]);
 const loading=await api(endpoint+'/shipment-preparation','POST',{}),transport=await api(endpoint+'/loading-transport/prepare','POST',{loading_reference:loading.loading_reference});
 const updated=await api(endpoint+'/loading-transport','PATCH',{...transport,document_ref:transport.reference,vehicle_plate:'ب س ١٢٣',vehicle_plate_en:'BS 123',vehicle_model:'Chevrolet Jumbo 7000',driver_name:'Fab driver'});assert.equal(updated.vehicle_plate_en,'BS 123');
 const noOp=await api(endpoint+'/loading-transport','PATCH',{...updated,document_ref:updated.reference});assert.equal(noOp.version,updated.version);
 await api(endpoint+'/approvals','POST',{stage:'pre_shipment',approved:true});
 const note=await api(endpoint+'/shipment','POST',{command_key:crypto.randomUUID(),reference:loading.loading_reference,vehicle_plate:'ب س ١٢٣',vehicle_plate_en:'BS 123',driver_name:'Fab driver',responsible:{loading:'Fab loader'},parts:loading.parts.filter(part=>part.order_item_id===Number(draft.rows[0].id)).map(part=>({part_id:part.part_id,quantity:part.remaining}))});
 const report=require('../server/project-operations/shipment-report.cjs'),data=report.shipmentData(db,current,note.id),noteHtml=report.shipmentReport(db,coreState(db,project.id),current,note.id,'en',{}).html;
 assert.equal(data.transport.vehicle_plate_en,'BS 123');assert.ok(noteHtml.includes('BS 123')&&noteHtml.includes('‣'));assert.ok(noteHtml.includes('Loaded 2 frame')&&noteHtml.includes('4 sliding leaves')&&noteHtml.includes('2 flyscreen leaves'),report.loadedComponents(data,'en'));
 assert.ok(!(await api(fab)).rows.some(row=>row.id===draft.rows[0].id));
 const raw=()=>require('../server/project-operations/production.cjs').order(db,project.id,order.id);
 for(const locale of ['ar','en']){
  const shipment=report.shipmentReport(db,coreState(db,project.id),raw(),note.id,locale,{});fs.writeFileSync(path.join(target,'delivery-'+locale+'.html'),shipment.html);
  fs.writeFileSync(path.join(target,'delivery-'+locale+'.pdf'),await api(endpoint+'/shipments/'+note.id+'/pdf','POST',{locale}));
 }
 await api(endpoint+'/output-settings','PATCH',{shipped_items:'append'});assert.equal((await api(endpoint+'/output-settings')).shipped_items,'append');
 const saved=await api(endpoint+'/report','POST',{kind:'manufacturing',classification:'manufacturing',locale:'en',shipped_items:'append'});assert.ok(saved.html.includes('shipped-appendix'));
 fs.writeFileSync(path.join(target,'shipped-appendix-en.pdf'),await api(endpoint+'/pdf','POST',{kind:'manufacturing',classification:'manufacturing',locale:'en',shipped_items:'append'}));
 if(process.env.AM_FABRICATION_QA_HOOK)await require(process.env.AM_FABRICATION_QA_HOOK)({api,db,user,customer,project,order:await api(endpoint),endpoint,fab,draft,origin});
 db.run("UPDATE ops_projects SET details=json_set(details,'$.status','موقوف') WHERE project_id=?",[project.id]);db.transaction(()=>require('../server/project-operations/document-deletion.cjs').deleteDocumentEverywhere(db,db.get('SELECT * FROM documents WHERE id=?',[document]),user));
 assert.equal(db.get('SELECT COUNT(*) n FROM ops_fabrication_jobs WHERE order_id=?',[order.id]).n,0);assert.equal(db.get('SELECT COUNT(*) n FROM ops_fabrication_revisions WHERE order_id=?',[order.id]).n,0);assert.equal(db.all('PRAGMA foreign_key_check').length,0);
 console.log('Operations fabrication: catalogue links, flyscreen rules, source changes, revisions, blade appendix, loading counts, locks, bilingual plates and component summaries passed.');
};
function coreState(db,id){return require('../server/project-operations/core.cjs').operation(db,id);}
if(require.main===module){const result=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=result.status||0;}
