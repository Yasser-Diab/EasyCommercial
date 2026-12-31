const assert=require('node:assert/strict');
module.exports=async({api,db,scope,endpoint,order})=>{
 const timed=await require('./test-timed-employee.cjs')(db,api);
 const review=endpoint+'/review-changes';
 const orderBefore=await api(endpoint);
 const id=orderBefore.items[0].item_id;
 const stages=[...(await api('/project-operations/catalogue')).approvalParts,'manufacturing','pre_shipment'];
 const snapshot=()=>db.all('SELECT id,shipment_data FROM ops_loads WHERE order_id=? ORDER BY id',[order.id]);
 const vehicles=snapshot();
 assert.equal(vehicles.length,2);
 const edit=async technical=>{
   const item=await api(scope+'/items/'+id);
   await api(scope+'/specifications','POST',{remember:false,rows:[{id,version:item.version,technical}]});
   const pending=await api(review);
   assert.equal(pending.rows.length,1);
   return {versions:pending.rows.map(({id,version})=>({id,version})),stages,approver_name:'Reviewer'};
 };
 const setTime=hours=>db.run("UPDATE document_edit_locks SET first_locked_at=? WHERE kind='order' AND document_id=?",[new Date(Date.now()-hours*3600000).toISOString(),order.id]);
 setTime(23.98);
 const original=(await api(review)).edit_window;
 // A partially loaded order can lack a final lock. Reviewing it never resets the clock.
 const reviewWindow=require('../server/project-operations/order-batches.cjs').reviewWindow;
 const partial={...orderBefore,id:-1,edit_window:{locked:false,editable:true},physical_started:true,
    inspections:[],loads:[{recorded_at:new Date(Date.now()-3600000).toISOString()}]};
 assert.ok(reviewWindow(db,partial).editable);
 partial.inspections.push({stage:'cutting',created_at:new Date(Date.now()-25*3600000).toISOString().slice(0,19).replace('T',' ')});
 assert.ok(!reviewWindow(db,partial).editable);
 assert.ok(original.editable&&original.locked);
 const body=await edit({glass_type:'Laminated'});
 await api(review,'POST',{...body,versions:[]},409);
 const revised=await api(review,'POST',body);
 assert.equal(revised.items[0].specification.technical.glass_type,'Laminated');
 assert.equal(revised.status,'shipped');
 assert.ok(revised.stage_approvals.every(s=>s.approved));
 assert.equal(revised.edit_window.first_locked_at,original.first_locked_at);
 assert.equal(revised.reference,orderBefore.reference);
 assert.equal(revised.document_history.length,orderBefore.document_history.length+1);
 assert.deepEqual(snapshot(),vehicles);
 assert.ok((await api(endpoint+'/hendasa')).issues.includes('started'));
 const reopened=await api(endpoint+'/reopen','POST',{reason:'Verify'});
 assert.equal(reopened.edit_window.editable_until,original.editable_until);
 const unsafe=await edit({leaves:1});
 await api(review,'POST',unsafe,409);
 assert.equal((await api(endpoint)).items[0].specification.technical.leaves,2);
 const later=await edit({leaves:2,glass_type:'Float'});
 setTime(24);
 assert.ok((await timed(review)).appendix_required);
 const exempt=await api(review);assert.equal(exempt.appendix_required,false);assert.equal(exempt.edit_window.time_exempt,true);assert.equal(exempt.edit_window.editable_until,null);
 await timed(review,'POST',later,409);
 await api(review,'POST',{...later,correction:true,reason:'Do not reset'},409);
 await timed(endpoint+'/reopen','POST',{reason:'Expired'},409);
 await api(endpoint+'/reopen','POST',{reason:'Manager review'});
 assert.equal((await api(endpoint)).items[0].specification.technical.glass_type,'Laminated');
 assert.deepEqual(snapshot(),vehicles);
 assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
 console.log('Grace period reapproval, time boundary, immutable shipments, stale versions, approved quantities and HD gate passed.');
};
if(require.main===module){process.env.AM_SHIPMENT_QA_HOOK=__filename;require('./test_vehicle_shipments.cjs');}
