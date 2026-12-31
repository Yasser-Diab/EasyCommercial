// Physical work keeps its saved specifications. Only a new approved appendix
// can carry revised technical data to HD. Delivery metadata stays editable.
const assert=require('node:assert/strict');
module.exports=async ({api,db,scope,endpoint,order,first})=>{
 const original=await api(endpoint),target=original.items[0],id=target.item_id;
 const saved=()=>db.get('SELECT specification FROM ops_order_items WHERE id=?',[target.id]).specification;
 const frozen=saved();
 const item=(await api(scope+'/items?all=1')).items.find(r=>r.id===id);
 await api(scope+'/specifications','POST',{remember:false,rows:[{id,version:item.version,technical:{glass_type:'Laminated'}}]});
 const review=await api(endpoint+'/review-changes');
 assert.equal(review.rows.length,1);assert.equal(review.rows[0].metadata_only,false);
 const notePath='/project-operations/delivery-notes/'+first.id;
 const note=await api(notePath);
 await api(notePath,'PATCH',{version:note.version,notes:'Gate A',loading_date:note.loading_date,vehicle_plate:'ABC 123',driver_name:'Vehicle One Driver',responsible:{loading:'Dispatch lead'},parts:Object.entries(note.amounts).map(([part_id,quantity])=>({part_id,quantity}))});
 const revised=await api(notePath);
 assert.equal(revised.notes,'Gate A');
 assert.deepEqual(revised.amounts,note.amounts);
 assert.equal(saved(),frozen);assert.deepEqual(revised.items,note.items);
 const versions=review.rows.map(({id,version})=>({id,version}));
 const stages=[...(await api('/project-operations/catalogue')).approvalParts,'manufacturing','pre_shipment'];
 await api(endpoint+'/review-changes','POST',{versions,stages,correction:true,reason:'Attempt to change shipped item'},409);
 const hd=await api(endpoint+'/hendasa');
 assert.ok(hd.issues.includes('started'));
 assert.ok(hd.rows.find(r=>r.row===String(target.id)).issues.includes('approvals'));
 assert.equal(saved(),frozen);
 for(const type of ['factory_correction','vo']){
   const child=await api(endpoint+'/batches','POST',{type,reason:'Different glass',items:[{order_item_id:target.id,quantity:1}]});
   assert.equal(child.parent_order_id,order.id);
   const path=scope+'/orders/'+child.id;
   const draft=await api(path+'/hendasa');
   assert.equal(draft.batch,'review-'+type);
   assert.ok(draft.issues.includes('approvals'));assert.ok(!draft.issues.includes('started'));
   assert.equal(db.get('SELECT COUNT(*) n FROM hd_previews WHERE order_id=?',[child.id]).n,0);
 }
 assert.equal(saved(),frozen);
 assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
 console.log('Shipped specifications frozen, independent delivery edit, blocked reapproval and separate factory/VO HD drafts passed.');
};
if(require.main===module){process.env.AM_SHIPMENT_QA_HOOK=__filename;require('./test_vehicle_shipments.cjs');}
