const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
async function main(){
 // RUN_AS_NODE has no BrowserWindow. Use the matching development Electron
 // binary only to launch the embedded print helper, keeping the packaged
 // server and UI under test and leaving the installed app untouched.
 const rendererRuntime=require('electron');delete process.env.ELECTRON_RUN_AS_NODE;
 const Module=require('node:module'),load=Module._load;Module._load=function(name,...args){return name==='electron'?rendererRuntime:load.call(this,name,...args);};
 const archive=path.resolve(process.argv[2]),{createServer}=require(path.join(archive,'server/index.cjs'));
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'commercial-packaged-210-')),app=await createServer({dataDir:directory,dbPath:path.join(directory,'test.db'),port:0}),http=await app.listen(0,'127.0.0.1'),db=app.database;
 const origin='http://127.0.0.1:'+http.address().port,fetchActual=global.fetch;let token;
 global.fetch=(url,options)=>String(url).startsWith(origin)?fetchActual(url,options):Promise.resolve(Response.json({has_access:true}));
 async function api(route,method='GET',body,status=200,session=token){const response=await fetchActual(origin+'/api'+route,{method,headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:body===undefined?undefined:JSON.stringify(body)});const result=response.headers.get('content-type')?.includes('pdf')?Buffer.from(await response.arrayBuffer()):await response.json();assert.equal(response.status,status,route+' '+JSON.stringify(result).slice(0,500));return result;}
 try{
  db.run('INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)',['company_profile',JSON.stringify({free_access_until:'2099-01-01T00:00:00Z'})]);
  const password=crypto.randomUUID();db.run('INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,?,?)',['packaged-review','Packaged review','manager',crypto.createHash('sha256').update(password).digest('hex')]);
  const user=(await api('/auth/login','POST',{username:'packaged-review',password})).user;token=user.certificate_session;
  if(process.argv.includes('--progress-limit-only'))return await require('./test_progress_limit_235.cjs')({api,db,archive});
  if(process.argv.includes('--hd-products-only')){
    process.env.EC_TEST_PACKAGE=archive;
    const customer=await api('/certificates/customers','POST',{name:'HD fixture'},201);
    return await require('./test_hd_products_235.cjs')({api,db,origin,user,customer});
  }
  if(process.argv.includes('--payment-stages-only'))return await require('./test_payment_stages_232.cjs')({api,db,origin,user});
  if(process.argv.includes('--certificate-studio-only'))return await require('./test_certificate_studio.cjs')({api,db,origin,user});
  if(process.env.AM_MANUAL_220==='1'||process.argv.includes('--manual-only'))await require('./test_manual_allowance_220.cjs')({api,db,origin,user});
  if(process.argv.includes('--manual-only'))return;
  if(process.env.AM_STUDIO_220==='1'||process.argv.includes('--studio-only'))await require('./test_report_studio_220.cjs')({api,db,origin,user});
  if(process.argv.includes('--studio-only'))return;
  if(process.env.AM_CERT_212==='1')await require('./test_certificate_212.cjs')({api,db,origin,user});
  await require('./test_updates_210.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_STATEMENT==='1')await require('./test_statement_locations_211.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_APPROVAL==='1')await require('./test_iso_ipc_approval_211.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_ISO==='1')await require('./test_iso_ipc_211.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_REPAIRS==='1')await require('./test_repair_210_dec09.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_LABELS==='1')await require('./test_financial_labels_210_ui.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_GRID==='1')await require('./test_loading_grid_210_ui.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_NOTES==='1')await require('./test_loading_notes_filters_210_ui.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_CAR_NOTES==='1')await require('./test_shipment_item_notes_210.cjs')({api,db,origin,user});
  if(process.env.AM_PACKAGED_ENTRY==='1'){const c=await api('/certificates/customers','POST',{name:'Packaged entry customer'},201),project=await api('/certificates/projects','POST',{customer_id:c.id,name:'Packaged entry project'},201),doc=db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,party_role,project,customer_name) VALUES('invoice',21099,'021099','draft',?,'customer',?,?)",[c.id,project.name,c.name]).lastInsertRowid;db.run("INSERT INTO work_items(document_id,party_id,project,description,item_count,width_cm,height_cm,total_quantity,quantity,unit,unit_code,rate,gross_total,net_total) VALUES(?,?,?,'Entry check',1,100,150,1,1,'Pcs','count',100,100,100)",[doc,c.id,project.name]);await api('/documents/'+doc,'PUT',{status:'approved'});await api('/project-operations/projects/'+project.id,'POST',{boq_id:doc});const items=(await api('/project-operations/projects/'+project.id+'/items?all=1')).items;await api('/project-operations/projects/'+project.id+'/specifications','POST',{remember:false,rows:items.map(i=>({id:i.id,version:i.version,category:'windows',system:'windows-8',technical:{...i.technical,leaves:2,width_mm:1000,height_mm:1500}}))});await require('./test_standalone_fabrication.cjs')({api,db,origin,user,project});}
  console.log('Packaged Electron runtime and embedded server: 160+32 additions, loading, appendices, global review, cutting defaults, accessory scopes and project export folders passed.');
 }finally{global.fetch=fetchActual;http.closeAllConnections();await new Promise(resolve=>http.close(resolve));app.close();await fs.rm(directory,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
