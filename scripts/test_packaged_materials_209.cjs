const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
async function main(){
 // RUN_AS_NODE has no BrowserWindow. Use the matching development Electron
 // binary only to launch the embedded print helper, keeping the packaged
 // server and UI under test and leaving the installed app untouched.
 const rendererRuntime=require('electron');delete process.env.ELECTRON_RUN_AS_NODE;
 const Module=require('node:module'),load=Module._load;Module._load=function(name,...args){return name==='electron'?rendererRuntime:load.call(this,name,...args);};
 const archive=path.resolve(process.argv[2]),{createServer}=require(path.join(archive,'server/index.cjs'));
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'commercial-packaged-209-')),app=await createServer({dataDir:directory,dbPath:path.join(directory,'test.db'),port:0}),http=await app.listen(0,'127.0.0.1'),db=app.database;
 const origin='http://127.0.0.1:'+http.address().port,fetchActual=global.fetch;let token;
 global.fetch=(url,options)=>String(url).startsWith(origin)?fetchActual(url,options):Promise.resolve(Response.json({has_access:true}));
 async function api(route,method='GET',body,status=200){const response=await fetchActual(origin+'/api'+route,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});const result=response.headers.get('content-type')?.includes('pdf')?Buffer.from(await response.arrayBuffer()):await response.json();assert.equal(response.status,status,route+' '+JSON.stringify(result).slice(0,500));return result;}
 try{
  db.run('INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)',['company_profile',JSON.stringify({free_access_until:'2099-01-01T00:00:00Z'})]);
  const password=crypto.randomUUID();db.run('INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,?,?)',['packaged-review','Packaged review','manager',crypto.createHash('sha256').update(password).digest('hex')]);
  const user=(await api('/auth/login','POST',{username:'packaged-review',password})).user;token=user.certificate_session;
  await require('./test_materials_workshop_209.cjs')({api,db,origin,user});
  // Each case starts with the catalogue defaults in this disposable test DB.
  // The materials case deliberately saves absolute deductions for its own sample.
  db.run('DELETE FROM ops_fabrication_components');
  await require('./test_workshop_flow_209.cjs')({api,db,origin,user});
  db.run('DELETE FROM ops_fabrication_components');
  await require('./test_workshop_repair_209.cjs')({api,db,origin,user});
  console.log('Packaged Electron runtime and embedded server: section sizing, automatic worksheet calculation, tilt hardware, catalogue names and issued snapshots passed.');
 }finally{global.fetch=fetchActual;http.closeAllConnections();await new Promise(resolve=>http.close(resolve));app.close();await fs.rm(directory,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
