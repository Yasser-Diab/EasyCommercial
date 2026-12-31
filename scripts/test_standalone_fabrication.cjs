const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
module.exports=async({api,db,user,origin,project})=>{
 const target=path.resolve('tmp/entry-and-standalone-208');fs.mkdirSync(target,{recursive:true});
 const base='/project-operations/fabrication/standalone';
 const counts=()=>['documents','ops_orders','work_items'].map(table=>db.get('SELECT COUNT(*) n FROM '+table).n),before=counts();
 const created=await api(base,'POST',{title:'Standalone workshop check',customer:'Direct customer',project:'Direct project'}),endpoint=base+'/'+created.id;
 let draft=await api(endpoint);assert.deepEqual(draft.rows,[]);assert.equal(draft.standalone,true);assert.deepEqual(counts(),before);
 draft.rows=[{id:crypto.randomUUID(),label:'Standalone sliding window',tag:'W01',location:'Ground floor - Apartment 2',width:1000,height:1500,quantity:2,mechanism:'sliding',leaves:2,system:'P.S. Mini / 6600',frame:'PS6600',leaf:'PS6602',recipe_id:'LH-PSM-2-2-S',calculation_mode:'workshop',screenCount:0,verifiedBasis:true,shopReview:'Workshop reviewer'}];
 const calc=await api(endpoint+'/calculate','POST',draft);assert.deepEqual(calc.results[0].issues,[]);assert.equal(calc.results[0].lines.find(p=>p.name==='Sash vertical').first,1435);
 draft=await api(endpoint,'POST',{...draft,review:{prepared_by:'Workshop preparer',reviewed_by:'Workshop reviewer',status:'reviewed'}});await api(endpoint,'POST',{...draft,version:0},409);
 await api(endpoint,'POST',{...draft,rows:[draft.rows[0],draft.rows[0]]},400);
 const issued=await api(endpoint+'/issue','POST',{version:draft.version});assert.equal(issued.revisions[0].revision,1);
 const service=await import('../server/fabrication/service.mjs'),standalone=require('../server/fabrication/standalone.cjs'),access={user,all_projects:true,capabilities:require('../server/certificate-access.cjs').CAPABILITIES};
 const current=()=>standalone.current(db,access,created.id);
 const summary=service.output(db,current(),{kind:'assembly-summary',locale:'en',revision:1},{});assert.ok(summary.html.includes('Direct customer'));assert.ok(summary.html.includes('Ground floor'));
 const labels=service.output(db,current(),{kind:'tickets',locale:'en',revision:1},{});const codes=[...labels.html.matchAll(/data-ticket-code="(EC1-\d{20})"/g)].map(m=>m[1]);assert.equal(codes.length,2);
 for(const code of codes){const record=await api('/project-operations/fabrication/tickets/'+code);assert.equal(record.standalone_id,created.id);assert.equal(record.order_id,null);assert.equal(record.tag,'W01');}
 draft=await api(endpoint,'POST',{...issued,metadata:{...issued.metadata,customer:'Changed draft customer'}});
 assert.equal(service.output(db,current(),{kind:'assembly-summary',locale:'en',revision:1},{}).html,summary.html,'Issued metadata is immutable');
 for(const kind of ['assembly-summary','tickets'])fs.writeFileSync(path.join(target,kind+'.pdf'),await api(endpoint+'/pdf','POST',{kind,locale:'en',revision:1}));
 const exportJob=await api(endpoint+'/export-jobs','POST',{revision:1,locale:'en',ticket_size:{width:100,height:50}});let status;
 for(let attempt=0;attempt<180;attempt++){status=await api(endpoint+'/export-jobs/'+exportJob.id);if(status.state!=='running')break;await new Promise(resolve=>setTimeout(resolve,250));}
 assert.equal(status.state,'ready',JSON.stringify(status));
 const archiveResponse=await fetch(origin+'/api'+endpoint+'/export-jobs/'+exportJob.id+'/download',{headers:{Authorization:'Bearer '+user.certificate_session}});assert.equal(archiveResponse.status,200);const bytes=Buffer.from(await archiveResponse.arrayBuffer()),zip=await require('jszip').loadAsync(bytes);assert.equal(Object.keys(zip.files).length,10);assert.ok(zip.file('Cutting and material orders.xlsx'));fs.writeFileSync(path.join(target,'Standalone workshop files.zip'),bytes);
 assert.deepEqual(counts(),before,'Standalone fabrication creates no financial or source work orders');
 const old=await api(base,'POST',{title:'Allowance test'});db.run("UPDATE ops_fabrication_standalone SET created_at='2020-01-01 00:00:00' WHERE id=?",[old.id]);await api(base+'/'+old.id,'DELETE',{version:0},409);
 await api(base+'/'+old.id,'POST',{version:0,rows:[]},409);
 const accounts=[];
 for(const name of ['owner','other','readonly']){const password=crypto.randomUUID(),id=db.run('INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,?,?)',['standalone-'+name,name,'employee',crypto.createHash('sha256').update(password).digest('hex')]).lastInsertRowid;require('../server/certificate-access.cjs').setGrant(db,user,id,{capabilities:name==='readonly'?['ops_view']:['ops_view','ops_edit','ops_export','ops_release'],all_projects:false});accounts.push((await api('/auth/login','POST',{username:'standalone-'+name,password})).user);}
 const as=async(account,route,method='GET',body,status=200)=>{const r=await fetch(origin+'/api'+route,{method,headers:{Authorization:'Bearer '+account.certificate_session,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const value=await r.json();assert.equal(r.status,status,JSON.stringify(value));return value;};
 const owned=await as(accounts[0],base,'POST',{title:'Private draft'});
 await as(accounts[1],base+'/'+owned.id,'GET',null,404);await as(accounts[2],base,'POST',{title:'Forbidden'},403);assert.equal((await as(accounts[1],base)).some(r=>r.id===owned.id),false);
 if(process.env.AM_ENTRY_UI)await require('./test_rapid_entry_ui.cjs')({origin,user,api,standalone:created,project});
 await api(endpoint,'DELETE',{version:draft.version});await api(endpoint,'GET',undefined,404);for(const code of codes)await api('/project-operations/fabrication/tickets/'+code,'GET',undefined,404);
 assert.equal(db.all('PRAGMA foreign_key_check').length,0);
 console.log('Standalone manufacturing: isolated drafts, calculations, issue/revisions, PDF/tickets, permissions, optimistic locking and allowance deletion passed.');
};

if(require.main===module){const result=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=result.status??1;}
