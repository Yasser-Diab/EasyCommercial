// Isolated vehicle fixture and an in-process HD service. No production network.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const hd=require('../server/integrations/hendasa/index.cjs'),wire=require('../server/integrations/hendasa/transport.cjs');
async function test({api,db,user,origin}){
 const project=await api('/certificates/projects','POST',{name:'Hendasa 221',customer_id:(await api('/certificates/customers','POST',{name:'Engineering customer'},201)).id},201);
 const p=project.id,scope='/project-operations/projects/'+p;
 const document=db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,party_role,project,customer_name) VALUES('invoice',7777,'007777','draft',?,'customer',?,?)",[project.customer_id,project.name,'Engineering customer']).lastInsertRowid;
 db.run("INSERT INTO work_items(document_id,party_id,project,description,item_count,width_cm,height_cm,total_quantity,quantity,unit,unit_code,rate,gross_total,net_total) VALUES(?,?,?,'Private pricing test',2,154,84,2,2,'Pcs','count',9876,19752,19752)",[document,project.customer_id,project.name]);
 await api('/documents/'+document,'PUT',{status:'approved'});await api(scope,'POST',{boq_id:document});
 const item=(await api(scope+'/items')).items[0];
 await api(scope+'/specifications','POST',{remember:false,rows:[{id:item.id,version:item.version,category:'windows',system:'windows-8',technical:{...item.technical,tag:'W01',leaves:2,lock_left:'Handle',lock_right:'Handle',profile:'PS Mini',viewing:'Inside',glass_type:'Tempered',infill:'6 mm clear',width_mm:1540,height_mm:840}}]});
 const order=await api(scope+'/orders','POST',{items:[{item_id:item.id,quantity:2}]}),endpoint=scope+'/orders/'+order.id;
 const path=endpoint+'/hendasa',get=()=>api(path+'?set=kit');
 assert.ok((await get()).issues.includes('base_order'));
 const catalogue=await api('/project-operations/catalogue');
 for(const stage of [...catalogue.approvalParts,'manufacturing'])await api(endpoint+'/approvals','POST',{stage,approved:true});
 const row=(await api(endpoint)).items[0];
 const check=process.env.EC_HD_VALIDATOR?require(process.env.EC_HD_VALIDATOR):null;
 const testKey=crypto.generateKeyPairSync('ed25519'),signed=wire.signer({key:testKey.privateKey,id:'local'},p,'/v1/events','{}'),h=signed.headers;
 assert.ok(crypto.verify(null,Buffer.from(['POST','/v1/events',h['X-EC-Time'],h['X-EC-Nonce'],wire.hash('{}'),p].join('\n')),testKey.publicKey,Buffer.from(h['X-EC-Signature'],'base64url')));
 // Hold automatic polling at a future time even if this fixture is run slowly.
 db.run('INSERT INTO hd_projects(project,origin,enabled,due) VALUES(?,?,1,?)',[p,'local',Date.now()+900000]);
 const list=[['frame','profile','frame'],['leaf','profile','leaf'],['lock','accessory'],['glass','recipe'],['pane','glass'],['kit','set']].map(([id,kind,role])=>({id,kind,code:id,name:id,role,system:'PS Mini',active:true,revision:1,spec:kind==='set'?{systemId:'excel-28e9ae56aae8',orderCase:'أوردر جرار(Sliding) ببار منفصل',integratedBar:false,caseId:'ps-mini-2-sliding-separate-bar',ecSystems:['windows-8'],frame:'frame',leaf:'leaf',recipe:'glass',accessories:['lock']}:kind==='recipe'?{layers:[{glass:'pane'}]}:kind==='profile'?{family:'sliding',integratedBar:false}:{} }));
 assert.ok((await get()).rows[0].issues.includes('mapping'));
 hd.merge(db,p,{cursor:1,items:list});
 const library=await api(scope+'/hendasa/library?q=SH4522');
 assert.ok(library.some(item=>item.kind==='profile'));
 assert.ok(!library.some(item=>'price' in item));
 const long='profile-'+'x'.repeat(227);
 hd.merge(db,p,{cursor:2,items:[{...list[0],id:long,code:'6020'}]});
 assert.equal((await api(scope+'/hendasa/materials?kind=profile&role=frame&q=6020'))[0].id,long);
 assert.equal((await api(scope+'/hendasa/materials?kind=profile&role=frame&family=hinged&q=6020')).length,0);
 let reviewDraft=await api(path);
 const choice=(...ids)=>Object.fromEntries(ids.map(id=>[id,{id,revision:1}]));
 const materialRoute=path+'/materials',groups=[{key:reviewDraft.groups[0].key,selected:{...choice('frame','leaf'),glass:{id:'pane',revision:1}}}];
 await api(materialRoute,'POST',{groups,digest:'old'},409);
 await api(materialRoute,'POST',{groups,digest:reviewDraft.digest});
 reviewDraft=await api(path);assert.equal(reviewDraft.groups[0].valid,true);
 assert.ok(!reviewDraft.rows[0].issues.length);
 const original=db.get('SELECT specification FROM ops_order_items WHERE id=?',[row.id]).specification;
 for(const status of ['not_deducted','deducted']){
   const s=JSON.parse(original);
   s.technical.subframe={status,sides:{left:{width:30,depth:35,deduction:15}}};
   db.run('UPDATE ops_order_items SET specification=? WHERE id=?',[JSON.stringify(s),row.id]);
   const raw=(await api(path)).rows[0];assert.equal(raw.survey.width,'1540');
   assert.equal(raw.issues.includes('subframe'),status==='deducted');
   assert.ok(raw.unreviewedFields.includes('subframe.left mm: width=30 depth=35 deduction=15'));
   assert.ok((await get()).rows[0].issues.includes('subframe'));
 }
 db.run('UPDATE ops_order_items SET specification=? WHERE id=?',[original,row.id]);
 // The HD worksheet is a direct Studio draft. EC supplies only reviewed, undeducted inputs.
 const projects=await api('/project-operations/fabrication/hd/projects?q=Hendasa');
 assert.equal(projects.find(r=>r.projectId===p).customerId,project.customer_id);
 assert.ok((await api(scope+'/hd/orders')).some(o=>o.id===order.id));
 const studioPath=endpoint+'/hd/source';
 await api(studioPath,'GET',undefined,403);
 const serverLink=require('../server/integrations/hendasa/server-link.cjs');
 const actual=serverLink.authorized;
 try{
   serverLink.authorized=(_db,id,key)=>id===p&&key==='local';
   const packet=await api(studioPath);
   assert.deepEqual(packet.holds,[]);
   assert.equal(packet.customerId,project.customer_id);
   assert.equal(packet.projectId,p);
   assert.equal(packet.projectName,project.name);
   const group=packet.rows[0].group;
   assert.equal(packet.materialGroups[group].frame.id,'frame');
   assert.equal(packet.rows[0].survey.width,'1540');
   assert.ok(packet.rows[0].approvalRef);
   assert.ok(packet.bindings.some(m=>m.id==='frame'));
   assert.doesNotMatch(JSON.stringify(packet),/Private pricing|9876|19752|price|cost|rate/i);
   const {fromEC,edits,libraryIndex,gzip,unpack}=await import('../src/project-operations/hd-studio.mjs');
   const rows=fromEC(packet,[]);
   assert.equal(rows[0].F,'154');
   assert.equal(rows[0].G,'84');
   assert.equal(rows[0].ecMaterialGroup,group);
   assert.throws(()=>fromEC({...packet,materialGroups:{}},[]),/unverified_material/);
   assert.throws(()=>fromEC(packet,rows),/duplicate_opening/);
   const source={metadata:{customerName:'Old'},excelOrder:{rows:[],serverCalculatedRows:[],rules:{a:1}}};
   const delta=edits(source,{metadata:{...source.metadata,ecLink:projects[0]},excelOrder:{...source.excelOrder,rows}});
   assert.deepEqual(delta.map(e=>e.path),[['metadata','ecLink'],['excelOrder','rows']]);
   assert.deepEqual(await unpack(await gzip({patch:delta})),{patch:delta});
   assert.equal(libraryIndex({materials:[{records:{a:{id:'p'}}},{removed:['p']}]}).records.length,0);
   const adjusted=JSON.parse(original);adjusted.technical.adjusted=true;
   db.run('UPDATE ops_order_items SET specification=? WHERE id=?',[JSON.stringify(adjusted),row.id]);
   const hold=await api(studioPath);
   assert.ok(hold.holds.includes('subframe'));assert.equal(hold.rows.length,0);
 }finally{
   serverLink.authorized=actual;
   db.run('UPDATE ops_order_items SET specification=? WHERE id=?',[original,row.id]);
 }
 const draft=await get();
 assert.deepEqual(draft.issues,[]);assert.deepEqual(draft.rows[0].issues,[],JSON.stringify(row.specification.technical));
 const request={setId:'kit',digest:draft.digest,confirmed:true};
 await api(path,'POST',{...request,confirmed:false},409);
 await api(path,'POST',request,409); // not yet synchronized
 db.run("INSERT INTO hd_systems VALUES(?,13,'[]',1)",[p]);
 assert.deepEqual(await api(scope+'/hendasa/worksheets'),{revision:13,systems:[]});
 await api(path,'POST',request);await api(path,'POST',request);
 assert.equal(db.get('SELECT count(*) n FROM hd_previews WHERE project=?',[p]).n,1);
 let attempts=0,last,result,wrong=true;
 const send=async(project,route,body)=>{
   assert.equal(project,p);
   if(route.startsWith('/v1/catalog/systems?'))return {catalogRevision:13,systems:[]};
   if(route.startsWith('/v1/events?'))return {events:[]};
   if(route.startsWith('/v1/library?'))return {cursor:2,items:[]};
   if(route==='/v1/events')return {id:JSON.parse(body).id};
   if(route==='/v1/order-previews'){
    if(!attempts++){last=body;throw Error('Network lost');}
    assert.equal(body,last);
    assert.doesNotMatch(body,/:9876|Private pricing|customer|"rate"|infill|commercial|price/i);
    const s=JSON.parse(body),r=s.rows[0];assert.equal(r.survey.width,'1540');assert.equal(r.unitIds.length,2);
    assert.equal(r.sourceSystem,'windows-8');assert.equal(s.metadata.workOrderNumber,order.reference);
    result={...s,receiptId:'t1',hendasaEstimateNumber:919,libraryRevision:13,schema:'hd.ec.pilot-result.v1',inputSha256:wire.hash(body),manufacturingAllowed:false,rows:[{...r,state:'geometry_preview',inputIssues:[],releaseIssues:['schedule_not_reconciled'],dimensionsMmExact:{frameWidth:'1540',frameHeight:'840',sashWidth:'1541/2',sashHeight:'775',glassWidth:'660',glassHeight:'665'}}]};
    return {receiptId:'t1'};
   }
   assert.equal(route,'/v1/order-previews/t1');return {result:wrong?{...result,revision:10}:result};
 };
 const sync=()=>hd.exchange(db,hd.active(db,p),send);
 await assert.rejects(sync,/Network lost/);await sync();await assert.rejects(sync,/Invalid HD preview/);
 wrong=false;await sync();const response=await get();assert.equal(response.state,'preview');assert.equal(response.results[0].dimensions.sashHeight,'775');
 assert.equal(response.results[0].dimensions.sashWidth,'1541/2');assert.equal(response.estimate.estimate,'919');
 assert.equal(response.results[0].issues[0],'schedule_not_reconciled');
 const ev={id:'q',seq:1,type:'engineering.query',payload:{order:String(order.id),revision:1,message:'Review glazing'}};
 hd.receive(db,p,[ev]);hd.receive(db,p,[ev]);assert.equal((await get()).state,'held');
 assert.throws(()=>hd.receive(db,p,[{...ev,id:'another',seq:3}]),/Missing/);
 const manual={setId:'@engineering-review',digest:reviewDraft.digest,confirmed:true};
 assert.equal((await api(path,'POST',manual)).revision,2);
 let held;
 const manualSend=async(project,route,body)=>{
   if(body)check?.safeTree(JSON.parse(body));
   if(route==='/v1/events'){
     const e=JSON.parse(body);check?.validateEvent(e,String(p));
     assert.equal(e.type,'order.bindings');assert.equal(e.payload.revision,2);
     assert.deepEqual(e.payload.materials.map(m=>m.id),['frame','leaf','pane']);return {id:e.id};
   }
   if(route==='/v1/order-previews'){
     const s=JSON.parse(body);check?.validateSnapshot(s,'local');
     if(process.env.EC_HD_HANDLER)await require(process.env.EC_HD_HANDLER)({p,order,db,body});
     assert.equal(s.batch,'review-base');assert.equal(s.rows[0].caseId,'ec-review-v1');
     assert.ok(s.rows[0].unreviewedFields.includes('glass[#3]=pane pane'));
     assert.doesNotMatch(body,/9876|private pricing|customer|rate|invoice|price/i);
     held={...s,receiptId:'t2',hendasaEstimateNumber:920,libraryRevision:13,schema:'hd.ec.pilot-result.v1',inputSha256:wire.hash(body),manufacturingAllowed:false,
       rows:s.rows.map(row=>({...row,state:'held',inputIssues:['unreviewed_technical_fields','approved_set_missing']}))};
     return {receiptId:'t2'};
   }
   if(route==='/v1/order-previews/t2')return {result:held};
   if(route.startsWith('/v1/events?'))return {events:held?[{id:'receive2',seq:2,type:'order.received',payload:{order:String(order.id),receiptId:'t2',revision:2}},{id:'review2',seq:3,type:'engineering.query',payload:{order:String(order.id),receiptId:'t2',revision:2,message:'review_required'}}]:[]};
   if(route==='/v1/events/ack')return {cursor:JSON.parse(body).cursor};
   return send(project,route,body);
 };
 for(let pass=0;pass<2;pass++)await hd.exchange(db,hd.active(db,p),manualSend);
 const reviewAnswer=await api(path);assert.equal(reviewAnswer.state,'held');
 assert.equal(reviewAnswer.estimate.estimate,'920');assert.equal(reviewAnswer.results[0].issues.length,2);
 assert.equal((await api(path,'POST',manual)).revision,2);
 assert.equal(hd.active(db,p).ack,3);
 hd.merge(db,p,{cursor:3,items:[{...list[0],revision:2,active:false}]});
 assert.equal((await get()).state,'stale');
 await api(path,'POST',request,409);
 const snapshot={order_snapshot:{items:[row]},rows:[{id:String(row.id),item_id:item.id,label:'PS Mini',tag:'W01',width:1540,height:840,quantity:2}]};
 db.run("INSERT INTO ops_fabrication_revisions(order_id,revision,data) VALUES(?,1,?)",[order.id,JSON.stringify(snapshot)]);
 const {labelDocument}=await import('../server/fabrication/labels.mjs');
 const opening={id:String(row.id),width:1540,height:840,quantity:2,tag:'W01',selection:{system:'P.S. Mini / 6600'},composition:{mechanism:'hinged',leaves:2}};
 const lines=[['Frame width',1540,2],['Frame height',840,2],['Leaf width',770,4],['Leaf height',775,4],['Interlock blade',775,2]].map(([name,first,quantity])=>({type:'Profile',name,first,quantity,total:quantity*2}));
 const print=(layout,unit='cm')=>labelDocument(db,{...snapshot,results:[{id:opening.id,opening,lines,recipe:{},description:'Window'}]}, {order_id:order.id,project_id:p,order_snapshot:snapshot.order_snapshot,revision:1,reference:'WO TEST'},{ticket_size:{layout},locale:'en',summary_unit:unit},{}).html;
 const extract=html=>[...html.matchAll(/data-ticket-code="([^"]+)"/g)].map(m=>m[1]);
 db.run('UPDATE hd_projects SET enabled=0 WHERE project=?',[p]);
 const html=print('shipping'),codes=extract(html);assert.ok(html.includes('154.0 × 84.0'));
 assert.equal(db.get("SELECT count(*) n FROM hd_events WHERE type='ticket.registered' AND project=?",[p]).n,0);
 db.run('UPDATE hd_projects SET enabled=1 WHERE project=?',[p]);
 assert.deepEqual(codes,extract(print('shipping','mm')));
 assert.equal(db.get("SELECT count(*) n FROM hd_events WHERE type='ticket.registered' AND project=?",[p]).n,codes.length);assert.equal(new Set(codes).size,10);
 const [frame,,leaf]=codes,[whole]=extract(print('opening'));
 assert.notEqual(whole,frame);
 const prep=()=>api(endpoint+'/shipment-preparation','POST',{});
 const scan=(code,session='car1',status=200)=>api(endpoint+'/tickets/reserve','POST',{session,code},status);
 await prep();await scan(frame,'car1',409);
 await api(endpoint+'/approvals','POST',{stage:'pre_shipment',approved:true});
 const review=(decision,status=200)=>api(endpoint+'/tickets/'+whole+'/review','POST',{decision,note:'test'},status);
 await review('hold');await scan(frame,'car1',409);await review('approved');
 if(process.env.EC_HD_UI_TEST)await require(process.env.EC_HD_UI_TEST)({api,db,user,origin,order,frame,whole,endpoint,html});
 const first=await scan(frame);assert.equal(first.allocations.length,1);
 await scan(frame,'car2',409);await scan(frame,'car1',409);
 async function ship(codes,allocations,session){
   const parts={};for(const r of allocations)parts[r.part_id]=(parts[r.part_id]||0)+1;
   const body={reference:(await prep()).loading_reference,command_key:crypto.randomUUID(),responsible:{loading:'QC lead'},vehicle_plate:'AC 303',driver_name:'Driver A',scan_session:session,scan_codes:codes,parts:Object.entries(parts).map(([part_id,quantity])=>({part_id,quantity}))};
   await api(endpoint+'/shipment','POST',{...body,scan_codes:[]},409);
   return api(endpoint+'/shipment','POST',body);
 }
 const one=await ship([frame],first.allocations,'car1');await review('hold',409);
 await scan(frame,'car2',409);await scan(leaf,'car2');
 const left=await scan(whole,'car2');
 assert.ok(left.allocations.every(r=>r.kind!=='frames'));assert.equal(left.allocations.filter(r=>r.kind==='sliding').length,2);
 const two=await ship([leaf,whole],left.allocations,'car2');
 assert.notEqual(one.reference,two.reference);await scan(whole,'car3',409);
 const report=await api(endpoint+'/tickets/'+whole);assert.ok(report.history.length>=2);
 const pathToNote='/project-operations/delivery-notes/'+two.id,note=await api(pathToNote);
 await api(pathToNote,'DELETE',{version:note.version});
 assert.equal(db.get('SELECT count(*) n FROM ops_ticket_allocations WHERE load_id=?',[two.id]).n,0);
 assert.equal(db.get('SELECT count(*) n FROM ops_ticket_allocations WHERE load_id=?',[one.id]).n,1);
 const events=db.all("SELECT payload FROM hd_events WHERE project=? AND type LIKE 'shipment.%' ORDER BY rowid",[p]).map(r=>JSON.parse(r.payload));
 for(const e of db.all('SELECT id,project,type,payload FROM hd_events WHERE project=?',[p])){
   const packet={...e,payload:JSON.parse(e.payload)};check?.safeTree(packet);check?.validateEvent(packet,String(p));
 }
 assert.equal(events.length,3);assert.ok(events.every(ev=>ev.revision===1));
 assert.equal(events[0].pieces.length,1);
 assert.equal(events[0].pieces[0].component,'frames');
 assert.equal(events[1].pieces.length,left.allocations.length);
 assert.ok(!events[1].pieces.some(r=>r.component==='frames'));
 assert.deepEqual(events[2].pieces,events[1].pieces);
 assert.equal(events[2].reference,events[1].reference);
 const again=await scan(whole,'car3');assert.ok(!again.allocations.some(r=>r.kind==='frames'));
 await api(endpoint+'/tickets/reserve','POST',{session:'car3',clear:true});
 assert.equal(db.all('PRAGMA foreign_key_check').length,0);
 db.run('UPDATE hd_projects SET enabled=0 WHERE project=?',[p]);
 console.log('Hendasa pilot and vehicle scan flow passed');
}
module.exports=test;
if(require.main===module){
 process.env.AM_SHIPMENT_QA_HOOK=__filename;
 require('./test_vehicle_shipments.cjs');
}
