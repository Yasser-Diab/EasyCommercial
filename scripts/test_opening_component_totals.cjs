const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
module.exports=async({api,db,user,project,customer,order,first})=>{
 const target=path.resolve('tmp/opening-totals-208');fs.mkdirSync(target,{recursive:true});
 const reports=require('../server/project-operations/shipment-report.cjs'),production=require('../server/project-operations/production.cjs'),core=require('../server/project-operations/core.cjs');
 const plans='/project-operations/loading-orders',notes='/project-operations/delivery-notes';
 const footer=html=>html.match(/<section class="loaded-component-totals">([\s\S]*?)<\/section>/)?.[1]||'';
 const current=production.order(db,project.id,order.id),snapshot=reports.shipmentData(db,current,first.id);
 for(const locale of ['ar','en']){
  const html=reports.shipmentReport(db,core.operation(db,project.id),current,first.id,locale,{}).html;
  fs.writeFileSync(path.join(target,'linked-'+locale+'.pdf'),await api(notes+'/'+first.id+'/pdf','POST',{locale}));
  assert.ok(footer(html));assert.ok(!footer(html).includes('Packing material'));assert.ok(!footer(html).includes('Opening handles'));assert.ok(html.includes('Packing material'));
 }
 const combined={items:[{id:'one',specification:{category:'windows'}},{id:'two',specification:{category:'doors'}}],parts:[{part_id:'a',order_item_id:'one',kind:'frames',component_label:['حلق','Frame']},{part_id:'b',order_item_id:'two',kind:'frames'},{part_id:'c',order_item_id:'one',kind:'sliding'},{part_id:'d',order_item_id:'two',kind:'hinged'}],lines:[{part_id:'a',quantity:1},{part_id:'b',quantity:2},{part_id:'c',quantity:1},{part_id:'d',quantity:2}]};
 assert.equal(reports.loadedComponents(combined,'en',undefined,{openingPartsOnly:true}),'3 Frames and 3 Leaves');assert.equal(reports.loadedComponents(combined,'ar',undefined,{openingPartsOnly:true}),'3 حلق و3 ضلفة');
 const general=[['aluminum','قطاع واجهات الومنيوم بانوراما 52',252],['steel','قطاعات حديد 40 × 60',22],['accessories','نقطة تجميع واجهات الومنيوم',230],['accessories','براكيت شوز الومنيوم',20],['accessories','براكيت H افقي الومنيوم',4],['accessories','براكيت H رأسي الومنيوم',26],['accessories','مسمار سنتر 100مم رأس صامولة 170مم + صامولة 170مم',150],['accessories','مسمار اكمون 10×100',300],['accessories','مسمار Self Drill',920],['accessories','مسمار Self Drill (40مم) راس مفتاح',150]].map(([category_id,label,quantity],i)=>({category_id,label,quantity,unit:'Pcs',code:'SUP-'+i}));
 const create=items=>api(plans,'POST',{project_id:project.id,customer_id:customer.id,status:'issued',command_key:crypto.randomUUID(),items});
 const pure=await create(general),plain=await api(plans+'/'+pure.id+'/shipments','POST',{order_version:pure.version,command_key:crypto.randomUUID(),loading_lead:'Loading lead',items:pure.items.map(row=>({row_id:row.id,quantity:row.quantity}))});
 const service=require('../server/project-operations/manual-shipments.cjs'),access={user,all_projects:true,capabilities:['ops_view','ops_export']};
 for(const locale of ['ar','en']){
  const html=service.report(db,access,plain.id,{locale},{}).html;assert.equal(footer(html),'');
  assert.doesNotMatch(html,/نسبة التحميل|Loading progress/);
  const table=html.split('class="loading-sheet delivery-sheet">')[1].split('</table>')[0];
  assert.equal((table.match(/<col /g)||[]).length,5);
  assert.equal((table.match(/<th>/g)||[]).length,5);
  assert.equal((table.match(/<td>/g)||[]).length,general.length*5);assert.ok(!html.includes('loaded-component-totals'));
  for(const item of general)assert.ok(html.includes(item.label),item.label+' stays in its detail row');
  assert.ok(html.includes('920'));fs.writeFileSync(path.join(target,'general-'+locale+'.html'),html);fs.writeFileSync(path.join(target,'general-'+locale+'.pdf'),await api(notes+'/'+plain.id+'/pdf','POST',{locale}));
 }
 const mixed=await create([{category_id:'opening',label:'Mixed shipment window',tag:'W01',width_mm:1200,height_mm:1500,count:3,quantity:3,unit:'Pcs',opening_parts:{frames:1,leaves:2,blades:2,screens:1,fixed:1}},general[8]]);
 const prep=await api(plans+'/'+mixed.id+'/shipment-preparation','POST',{}),opening=prep.rows.find(row=>row.category_id==='opening'),hardware=prep.rows.find(row=>row.category_id==='accessories');
 const amounts={frames:2,leaves:1,blades:2,fixed:1};
 const partial=await api(plans+'/'+mixed.id+'/shipments','POST',{order_version:mixed.version,command_key:crypto.randomUUID(),loading_lead:'Loading lead',parts:opening.component_parts.filter(p=>amounts[p.component_kind]).map(p=>({part_id:p.part_id,quantity:amounts[p.component_kind]})),items:[{row_id:hardware.id,quantity:10}]});
 const firstFooter=footer(service.report(db,access,partial.id,{locale:'en'},{}).html);assert.match(firstFooter,/2 Frame/);assert.match(firstFooter,/1 Leaf/);assert.match(firstFooter,/2 Blade/);assert.match(firstFooter,/1 Fixed panel/);assert.ok(!firstFooter.includes('Self Drill'));assert.ok(!firstFooter.includes('Flyscreen'));
 for(const locale of ['ar','en']){const html=service.report(db,access,partial.id,{locale},{}).html;assert.ok(html.includes('Self Drill'));assert.doesNotMatch(html,/نسبة التحميل|Loading progress/);fs.writeFileSync(path.join(target,'mixed-'+locale+'.html'),html);fs.writeFileSync(path.join(target,'mixed-'+locale+'.pdf'),await api(notes+'/'+partial.id+'/pdf','POST',{locale}));}
 const next=await api(plans+'/'+mixed.id+'/shipment-preparation','POST',{}),parts=next.rows.find(row=>row.category_id==='opening').component_parts;
 const another=await api(plans+'/'+mixed.id+'/shipments','POST',{order_version:mixed.version,command_key:crypto.randomUUID(),loading_lead:'Loading lead',parts:parts.filter(p=>['frames','screens'].includes(p.component_kind)).map(p=>({part_id:p.part_id,quantity:p.remaining}))});
 const nextFooter=footer(service.report(db,access,another.id,{locale:'en'},{}).html);assert.match(nextFooter,/1 Frame/);assert.match(nextFooter,/3 Flyscreen/);assert.ok(!nextFooter.includes('2 Frame'));assert.equal(footer(service.report(db,access,partial.id,{locale:'en'},{}).html),firstFooter,'The first vehicle retains only its own counts');
 assert.equal(db.all('PRAGMA foreign_key_check').length,0);
 fs.writeFileSync(path.join(target,'verification.json'),JSON.stringify({opening_parts_only:true,general_items_stay_in_rows:true,materials_only_footer_hidden:true,linked_order_extras_excluded:true,mixed_shipments:true,actual_vehicle_quantities:true,unloaded_parts_excluded:true,split_shipment_history_preserved:true,languages:['ar','en'],pdf_outputs:6,delivery_progress_hidden:true},null,2));
 console.log('Opening-only component footers, materials/accessories detail rows, mixed loads, actual partial vehicle counts, split history and six delivery PDFs without loading percentages passed.');
};
if(require.main===module){const run=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=run.status??1;}
