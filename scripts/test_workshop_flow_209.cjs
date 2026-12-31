const assert=require('node:assert/strict'),crypto=require('node:crypto');
module.exports=async({api,db,user,origin})=>{
 const base='/project-operations/fabrication',scope=await api(base+'/standalone','POST',{title:'Manual worksheet acceptance',customer:'Workshop review',project:'Operating systems'}),endpoint=base+'/standalone/'+scope.id;
 let data=await api(endpoint);
 const row={id:crypto.randomUUID(),tag:'EXCEL-1',label:'Worksheet opening',system:'Sonata hinged',mechanism:'hinged',leaf_operation:'casement',frame:'1 045 2682',leaf:'SH4522',width:1000,height:1500,quantity:1,leaves:1,screenCount:0,trim_style:'plain',shopReview:'Workshop reviewer',verifiedBasis:true};
 let result=(await api(endpoint+'/calculate','POST',{...data,rows:[row]})).results[0];assert.deepEqual(result.issues,[]);assert.equal(result.lines.find(l=>l.name==='Closed sash horizontal').first,938);assert.equal(result.lines.find(l=>l.name==='Sash glass').first,848);
 data=await api(endpoint,'POST',{...data,rows:[row]});assert.equal(data.rows[0].auto_recipe,true);assert.equal(data.rows[0].recipe_id,'LH-SON-WINDOW-1-N');
 const library=await api(base+'/library?system='+encodeURIComponent('Sonata hinged')+'&q=SH4524&locale=ar');assert.equal(library.items[0].catalogue_name,'ضلفة باكتة سنجل');assert.equal(library.items[0].catalogue_code,'1 045 4143');
 const {catalogueSystemName}=await import('../server/fabrication/profile-names.mjs');assert.equal(catalogueSystemName('Sonata hinged'),'Sonata 45');assert.equal(catalogueSystemName('P.S Mini hinged'),'PS 4800');
 const {canonicalSystem}=await import('../server/fabrication/profile-library.mjs');assert.equal(canonicalSystem('Sonata 45'),'Sonata hinged');assert.equal(canonicalSystem('SMARTIA BARCODE M7000-CLADDING'),'Alumil M7000 BARCODE');assert.equal(library.items[0].system_name,'Sonata 45');
 const accessories=await api('/certificates/company-library/items','POST',{category_id:'accessories',company:'Workshop test',code:'HINGE-209',label:'Hinges',count:1});
 const changed={...data.rows[0],leaf_operation:'tilt',tilt_direction:'up',tilt_mechanism:'45',hinge:'right',accessory_choices:[{material_id:accessories.id,basis:'leaf',quantity:2}]};
 for(const mechanism of ['45','90','arm-1','arm-2']){
  result=(await api(endpoint+'/calculate','POST',{...data,rows:[{...changed,tilt_mechanism:mechanism}]})).results[0];assert.deepEqual(result.issues,[],JSON.stringify(result.issues));
  assert.equal(result.lines.filter(l=>!l.excluded&&l.type==='Accessory'&&l.name==='Hinges').length,mechanism.startsWith('arm')?1:0);
  assert.equal(result.costing.lines.some(l=>l.label==='Hinges'),mechanism.startsWith('arm'));
  assert.equal(result.opening.composition.hinge,undefined,'Tilt never retains a left/right hinge side');
 }
 result=(await api(endpoint+'/calculate','POST',{...data,rows:[{...changed,tilt_mechanism:'arm-1',accessory_choices:[]}]})).results[0];assert.ok(result.issues.some(s=>s.includes('hinges required')));
 data=await api(endpoint,'POST',{...data,rows:[changed]});assert.equal(data.rows[0].recipe_id,'LH-SON-TILT-1-N');assert.equal(data.rows[0].hinge,undefined);
 const service=await import('../server/fabrication/service.mjs'),standalone=require('../server/fabrication/standalone.cjs'),owner=standalone.current(db,{user,all_projects:true,capabilities:require('../server/certificate-access.cjs').CAPABILITIES},scope.id),report=service.output(db,owner,{kind:'assembly-summary',locale:'en'},{});assert.ok(!report.html.includes('Sonata hinged'));assert.ok(report.html.includes('Sonata 45'));assert.ok(report.html.includes('45°'));
 if(process.env.AM_WORKSHEET_UI==='1')await require('./test_workshop_worksheet_ui.cjs')({api,user,origin});
 console.log('Manual worksheet: independent input choices, automatic Excel rules, source dimensions, exact catalogue names and all four tilt hardware paths passed.');
};
if(require.main===module){const p=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=p.status??1;}
