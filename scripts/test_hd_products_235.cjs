'use strict';
const assert=require('node:assert/strict');
const root=process.env.EC_TEST_PACKAGE||require('node:path').resolve(__dirname,'..');
const products=require(root+'/server/integrations/hendasa/products.cjs');
const specs=require(root+'/server/project-operations/specifications.cjs');
const hd=require(root+'/server/integrations/hendasa/index.cjs');
const link=require(root+'/server/integrations/hendasa/server-link.cjs');
async function test({db,api,origin,user,customer}){
 const p=(await api('/certificates/projects','POST',{name:'Mixed technical order',customer_id:customer.id},201)).id;
 const scope='/project-operations/projects/'+p;
 const doc=db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,party_role,project,customer_name) VALUES('invoice',9735,'009735','draft',?,'customer','Mixed technical order','Fixture')",[customer.id]).lastInsertRowid;
 for(const description of ['Door','Shutter','Screen','Rail','Window'])
   db.run("INSERT INTO work_items(document_id,party_id,project,description,item_count,width_cm,height_cm,total_quantity,quantity,unit,unit_code,rate,gross_total,net_total) VALUES(?,?,?,?,2,110,225,2,2,'Pcs','count',19283,38566,38566)",[doc,customer.id,'Mixed technical order',description]);
 await api('/documents/'+doc,'PUT',{status:'approved'});await api(scope,'POST',{boq_id:doc});
 db.run('INSERT INTO hd_projects(project,origin,enabled,due) VALUES(?,?,1,?)',[p,'local',Date.now()+1000000]);
 const systems=['hinged','sliding'].map(family=>({id:'sheet-'+family,name:'HD '+family,family,descriptions:[],complete:true}));
 db.run('INSERT INTO hd_systems VALUES(?,13,?,1)',[p,JSON.stringify(systems)]);
 const materials=systems.flatMap(({family})=>['frame','leaf','screen','fixed','glass','accessory'].map(role=>({id:family+'-'+role,role,kind:['glass','accessory'].includes(role)?role:'profile',revision:2,system:'Workshop '+family,code:role+'-65',name:'HD '+role,active:true,spec:{family}})));
 hd.merge(db,p,{cursor:30,items:materials});
 const catalog=await api(scope+'/hendasa/worksheets?profiles=1');
 assert.equal(catalog.profiles.length,2);
 assert.equal((await api('/project-operations/hendasa/catalogues')).find(x=>x.id===p).revision,13);
 assert.deepEqual(products.registers(db,{all_projects:false,project_ids:[],user:{id:-990}}),[]);
 const entry=await api('/project-operations/catalogue');
 const rail=entry.categories.find(c=>c.id==='railings').systems[0].id;
 const getItems=async()=>Object.fromEntries((await api(scope+'/items')).items.map(i=>[i.commercial.description,i]));
 let items=await getItems();
 if(process.env.EC_TEST_UI)await require('./test_hd_products_ui.cjs')({origin,user,items,entry,p});
 items=await getItems();
 function row(key,category,system,product_kind,fields){
   const i=items[key];return {id:i.id,version:i.version,category,system,technical:{product_kind,quantity:2,width_mm:1100,height_mm:2250,...fields}};
 }
 const choice=(family,roles)=>({project:p,revision:13,worksheet:'sheet-'+family,materials:Object.fromEntries(roles.map(k=>[k,{id:family+'-'+k.replace('0',''),revision:2}]))});
 const hinged=choice('hinged',['frame','leaf','glass','screen','accessory0']);
 const sliding=choice('sliding',['frame','leaf','glass','accessory0']);
 sliding.locks={lock_left:'accessory0',lock_right:'accessory0'};
 const door=row('Door','doors','hd-route-doors-hinged','aluminum_door',{leaves:1,screen:'Inset hinged leaf',screen_leaves:1,hd_selection:hinged,profile:'FORGED',infill:'FORGED'});
 const wrong=(selection,status)=>api(scope+'/specifications','POST',{rows:[{...door,technical:{...door.technical,hd_selection:selection}}]},status);
 await wrong({...hinged,project:p+1},409);
 await wrong({...hinged,revision:12},409);
 await wrong({...hinged,materials:{...hinged.materials,leaf:sliding.materials.leaf}},400);
 await wrong({...hinged,materials:{...hinged.materials,glass:hinged.materials.frame}},400);
 await wrong(null,400);
 const rows=[door,row('Window','windows','hd-route-windows-sliding','aluminum_window',{leaves:2,hd_selection:sliding}),
  row('Screen','flyscreens','screen-fixed','flyscreen',{screen_material:'Fiberglass'}),
  row('Rail','railings',rail,'handrail',{mounting:'Top Mount',has_top_rail:true,handrail_profile:'Round',accessories:'Clamps'}),
  row('Shutter','roller_shutters','roller-shutter-manual','shutter',{manual_mechanism:'Tape'})];
 await api(scope+'/specifications','POST',{rows,remember:true});
 items=await getItems();
 assert.equal(items.Door.technical.screen,'Inset hinged leaf');
 assert.equal(items.Door.technical.profile,'Workshop hinged');
 assert.equal(items.Door.technical.infill,'glass-65 · HD glass');
 assert.equal(items.Rail.technical.handrail_profile,'Round');
 assert.equal(items.Window.technical.lock_right,'accessory-65 · HD accessory');
 assert.equal(db.get("SELECT count(*) n FROM ops_customer_type_specs WHERE system LIKE 'hd-route-%'").n,0);
 for(const system of ['screen-fixed','screen-sliding','screen-inset']){
  const s=specs.configuration(db,'flyscreens',system),v=specs.cleanTechnical(db,'flyscreens',s,{product_kind:'flyscreen'});
  assert.ok(products.screens.includes(v.screen));assert.deepEqual(specs.loadingQuantities('flyscreens',s,v,3),{screens:3});
 }
 const none=specs.cleanTechnical(db,'railings',specs.configuration(db,'railings',rail),{product_kind:'handrail',has_top_rail:false,handrail_profile:'old'});
 assert.equal(none.handrail_profile,undefined);
 const order=await api(scope+'/orders','POST',{items:rows.map(row=>({item_id:row.id,quantity:2}))});
 const endpoint=scope+'/orders/'+order.id;
 for(const stage of [...entry.approvalParts,'manufacturing'])await api(endpoint+'/approvals','POST',{stage,approved:true});
 const details=await api(endpoint);
 assert.equal(details.items.find(r=>r.item_id===door.id).quantities.screens,2);
 assert.equal(details.items.find(r=>r.item_id===items.Screen.id).quantities.screens,2);
 const review=await api(endpoint+'/hendasa');
 assert.equal(review.excluded,3);assert.equal(review.rows.length,2);
 assert.ok(review.groups.every(g=>g.valid&&g.pinned),JSON.stringify(review.groups));
 assert.ok(review.rows.every(r=>!r.issues.length),JSON.stringify(review.rows));
 const authorize=link.authorized;
 try{
  link.authorized=(_,id)=>id===p;
  const uri=endpoint+'/hd/source?worksheet=sheet-hinged';
  const packet=await api(uri);
  assert.deepEqual(packet.holds,[]);assert.equal(packet.excluded,4);
  assert.equal(packet.rows.length,1);assert.equal(packet.rows[0].screen,'Inset hinged leaf');
  assert.equal(packet.materialGroups[packet.rows[0].group].screen.id,'hinged-screen');
  assert.equal(packet.customerId,customer.id);
  assert.doesNotMatch(JSON.stringify(packet),/19283|38566|FORGED|manual_mechanism|Clamps/);
  const {fromEC}=await import('../src/project-operations/hd-studio.mjs');
  const imported=fromEC(packet,[]);assert.equal(imported[0].F,'110');assert.equal(imported[0].G,'225');
  hd.merge(db,p,{cursor:31,items:[{...materials[0],revision:3}]});
  assert.ok((await api(uri)).holds.includes('mapping'));
  assert.equal((await api(endpoint)).items.find(r=>r.item_id===door.id).specification.technical.hd_selection.materials.frame.revision,2);
 }finally{link.authorized=authorize}
 assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
 console.log('HD product routing, role and revision checks, mixed order, door and standalone screens, shutters, railings, loading, approved Studio handoff and historical snapshot passed.');
}
module.exports=test;
if(require.main===module){process.env.AM_SHIPMENT_QA_HOOK=__filename;require('./test_vehicle_shipments.cjs');}
