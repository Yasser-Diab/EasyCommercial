const assert=require('node:assert/strict'),crypto=require('node:crypto');
module.exports=async({api,db})=>{
 const base='/project-operations/fabrication',system='P.S. Mini / 6600';
 const get=async code=>(await api(base+'/library?'+new URLSearchParams({system,q:code}))).items.find(p=>p.code===code);
 let frame=await get('PS6600'),leaf=await get('PS6602');assert.ok(frame&&leaf);
 const save=body=>api(base+'/components','POST',body);
 const {configureProfiles,connectionAllows}=await import('../server/fabrication/domain/profile-links.mjs');
 const current=await api(base+'/standalone','POST',{title:'Profile dependency checks'}),endpoint=base+'/standalone/'+current.id;
 let job=await api(endpoint),row={id:crypto.randomUUID(),label:'Configured opening',tag:'CFG1',width:1000,height:1500,quantity:1,mechanism:'sliding',leaves:2,system,frame:'PS6600',leaf:'PS6602',bar:'',trim_sides:'',recipe_id:'LH-PSM-2-2-S',calculation_mode:'workshop',screenCount:0,verifiedBasis:true,shopReview:'Reviewer'};
 job=await api(endpoint,'POST',{...job,rows:[row],review:{prepared_by:'Preparer',reviewed_by:'Reviewer',status:'reviewed'}});await api(endpoint+'/issue','POST',{version:job.version});
 const service=await import('../server/fabrication/service.mjs'),owner={...current,standalone:true},snapshot=service.output(db,owner,{kind:'assembly-summary',locale:'en',revision:1},{}).html;
 frame=await save({...frame,features:{integrated_bar:true},compatible_roles:['leaf'],compatible_codes:['PS6602'],compatible_links:{leaf:['PS6602']}});
 leaf=await save({...leaf,features:{requires_bead:false,requires_blade:false}});
 const meta=await api(base+'/library?mode=meta'),frameConfig=meta.profile_rules.find(p=>p.system===system&&p.code==='PS6600');assert.equal(frameConfig.features.integrated_bar,true);assert.deepEqual(frameConfig.compatible_links.leaf,['PS6602']);
 const configured=configureProfiles({...row,bar:'PS6607',bead:'PS6607',blade:'PS6607'},meta.profile_rules,meta.guidedParts[system]);assert.equal(configured.bar,'');assert.equal(configured.bead,'');assert.equal(configured.blade,'');
 const candidate=configureProfiles({...row,leaf:''},meta.profile_rules,meta.guidedParts[system]);assert.equal(candidate.leaf,'PS6602');assert.equal(connectionAllows(frameConfig,{code:'OTHER'},'leaf'),false);
 const changed=service.evaluate(db,[row])[0];assert.ok(changed.issues.some(i=>i.includes('Profile configuration changed')));assert.ok(!changed.lines.some(line=>line.group==='trim'));
 assert.equal(service.output(db,owner,{kind:'assembly-summary',locale:'en',revision:1},{}).html,snapshot,'Profile feature edits do not change issued revisions');
 await save({...frame,features:{integrated_bar:false},compatible_roles:[],compatible_codes:[],compatible_links:{}});
 leaf=await save({...leaf,features:{requires_bead:true}});
 job=await api(endpoint);job=await api(endpoint,'POST',{...job,rows:[{...row,bead:''}]});
 const needed=(await api(endpoint+'/calculate','POST',job)).results[0];assert.ok(needed.issues.some(i=>i.includes('glazing bead profile')));assert.ok(needed.issues.some(i=>i.includes('cutting dimensions')));await api(endpoint+'/issue','POST',{version:job.version},422);
 await save({...leaf,features:{},compatible_roles:[],compatible_codes:[],compatible_links:{}});
 await api(base+'/components','POST',{...frame,compatible_roles:['invalid']},400);
 await api(base+'/components','POST',{...frame,compatible_roles:['leaf'],compatible_codes:['EXCEL-GHOST']},400);
 console.log('Profile configuration: typed connections, specific catalogue profiles, dependent bar/bead/blade removal, review gates and immutable issued history passed.');
};

if(require.main===module){const result=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=result.status??1;}
