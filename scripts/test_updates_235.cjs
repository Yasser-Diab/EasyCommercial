const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http')
const {selectHistory,validMeta,metaName}=require('./cloudflare.cjs')
const {policyOf,defaults,decision}=require('../server/update-center.cjs')
const {transfer}=require('../server/update-transfer.cjs')
const {checkVersions}=require('./release-identity.cjs')
const {issueCertificateSession}=require('../server/certificate-access.cjs')
const {createServer}=require('../server/index.cjs')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ec235-test-'))
const digest=data=>crypto.createHash('sha256').update(data).digest('hex')
async function run(){
 checkVersions()
 const {rangeFor,serve}=await import('./worker-response.mjs')
 const parts=[Buffer.from('ABCDE'),Buffer.from('FGHIJ'),Buffer.from('KLMNO')]
 const data=Buffer.concat(parts)
 global.FixedLengthStream=class extends TransformStream{constructor(){super()}}
 const files={'/file':{size:data.length,parts:parts.map((p,i)=>({name:String(i),size:p.length})),sha256:digest(data),type:'application/octet-stream',cache:'no-store'}}
 async function worker(range,method='GET',nativeRange=false){
  const response=await serve(files,new Request('https://test.invalid/file',{method,headers:range?{range}:{}}),{ASSETS:{fetch:async (url,options)=>{
   const part=parts[Number(new URL(url).pathname.slice(1))];
   if(nativeRange&&options?.headers?.Range){
    const [a,b]=rangeFor(options.headers.Range,part.length);
    return new Response(part.subarray(a,b+1),{status:206,headers:{'content-range':'bytes '+a+'-'+b+'/'+part.length}});
   }
   return new Response(part);
  }}},{waitUntil:p=>p.catch(()=>{})})
  return [response.status,await response.text(),response.headers.get('content-range')]
 }
 assert.deepEqual(await worker('bytes=3-11'),[206,'DEFGHIJKL','bytes 3-11/15'])
 assert.deepEqual(await worker('bytes=3-11','GET',true),[206,'DEFGHIJKL','bytes 3-11/15'])
 assert.equal((await worker('bytes=-2','GET',true))[1],'NO')
 assert.equal((await worker('bytes=-2'))[1],'NO')
 assert.equal((await worker('bytes=4-'))[1],'EFGHIJKLMNO')
 assert.equal((await worker())[1],data.toString())
 assert.equal((await worker(null,'HEAD'))[1],'')
 assert.equal((await worker('bytes=20-'))[0],416)
 assert.equal((await worker(null,'POST'))[0],405)
 files['/file'].ranges={'2-5':'delta.bin'}
 const direct=await serve(files,new Request('https://test.invalid/file',{headers:{Range:'bytes=2-5'}}),{ASSETS:{fetch:async url=>{
   assert.equal(new URL(url).pathname,'/delta.bin')
   return new Response('CDEF')
 }}},{waitUntil:p=>p.catch(()=>{})})
 assert.equal(direct.status,206)
 assert.equal(direct.headers.get('content-range'),'bytes 2-5/15')
 assert.equal(direct.headers.get('x-ec-range'),'native')
 assert.equal(await direct.text(),'CDEF')
 delete files['/file'].ranges
 const received=[]
 const server=http.createServer((req,res)=>{
  received.push(req.headers.range)
  if(!req.headers.range){res.writeHead(200);res.end(data.subarray(0,7));return}
  const [start]=rangeFor(req.headers.range,data.length)
  res.writeHead(206,{'Content-Range':'bytes '+start+'-14/15'});res.end(data.subarray(start))
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 try{
  const options={file:path.join(temp,'fixture'),size:data.length,sha256:digest(data),url:'http://127.0.0.1:'+server.address().port,delay:1}
  await transfer(options)
  assert.deepEqual(fs.readFileSync(options.file),data)
  assert.deepEqual(received,[undefined,'bytes=7-'])
  await assert.rejects(transfer({...options,sha256:'a'.repeat(64),attempts:2}),/checksum/)
  assert.deepEqual(fs.readFileSync(options.file),data)
 }finally{server.close()}
 console.log('Worker range handling, retry, resume and corrupt download rejection passed')
 const archive={}
 for(let i=1;i<=5;i++){
   archive['EasyCommercial-Setup-2.3.'+i+'.exe']='x'
   archive['EasyCommercial-Setup-2.3.'+i+'.exe.blockmap']='y'
   archive['EasyCommercial-Android-v2.3.'+i+'.apk']='z'
 }
 const kept=selectHistory(archive,['EasyCommercial-Setup-2.3.1.exe'])
 assert.equal(Object.keys(kept).length,11)
 assert.equal(metaName('android','testing'),'beta-android.json')
 assert.equal(metaName('legacy','stable'),'latest-legacy.json')
 const legacy={version:'3.0.0',versionCode:3000000,url:'EasyCommercial-Android-Legacy-v3.0.0.apk',size:1024,sha256:'b'.repeat(64)}
 assert.equal(validMeta('latest-legacy.json',legacy),legacy.url)
 assert.throws(()=>validMeta('latest-android.json',legacy))
 assert.throws(()=>validMeta('latest-legacy.json',{...legacy,url:'EasyCommercial-Android-v3.0.0.apk'}))
 assert.throws(()=>validMeta('latest-android.json',{version:'2.3.3',versionCode:2003004,url:'EasyCommercial-Android-v2.3.3.apk',size:12,sha256:'a'.repeat(64)}))
 const id='eeaaccdd11112222'
 const p=policyOf({...defaults,rollout:0,minimum:'2.3.5',testers:[id]})
 assert(!decision(p,'ffff','2.3.4').eligible)
 assert(decision(p,id,'2.3.4').mandatory)
 assert.equal(decision(p,id,'2.3.5').channel,'testing')
 assert(!decision({...p,paused:true},id,'2.3.4').eligible)
 assert.throws(()=>policyOf({...p,channel:'unknown'}))
 const {exportDrafts,importDrafts}=await import('../src/update-migration.mjs')
 const src={'one:entry':'{"rows":[1]}','one:recovery:wo':'{"x":1}','priceOfferUser':'private','two:entry':'{}'}
 const store={...src};delete store['one:entry']
 Object.defineProperties(store,{getItem:{value:k=>store[k]??null},setItem:{value:(k,v)=>{store[k]=v}}})
 const pw='local test only'
 const sealed=await exportDrafts('one',pw,store)
 assert(!sealed.includes('private'))
 await assert.rejects(importDrafts('two',pw,sealed,store))
 const copy=await exportDrafts('one',pw,{...src,getItem:k=>src[k]??null})
 assert.equal(await importDrafts('one',pw,copy,store),1)
 assert.equal(store['one:entry'],src['one:entry'])
 assert.equal(await importDrafts('one',pw,copy,store),0)
 console.log('Release retention, identity, rollout, migration and conflict checks passed')
 let origin='';const standardFetch=global.fetch
 global.fetch=(url,opts)=>String(url).startsWith(origin+'/')?standardFetch(url,opts):Promise.resolve(Response.json({status:'active',has_access:true,can_use_app:true,access:{allowed:true,status:'allowed'}}))
 const api=await createServer({dataDir:temp,port:0})
 const svr=await api.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+svr.address().port
 const db=api.database
 db.run('INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)',['company_profile',JSON.stringify({free_access_until:'2099-01-01T00:00:00Z'})])
 function mockUser(role){
  db.run("INSERT INTO users(username,display_name,pin_hash,role) VALUES(?,?,?,?)",['test'+role,role,'fixture',role])
  const u=db.get('SELECT * FROM users WHERE username=?',['test'+role])
  return {id:u.id,role,display_name:role,username:u.username,is_active:1,certificate_session:issueCertificateSession(db,u)}
 }
 const admin=mockUser('admin'),employee=mockUser('user')
 const request=(user,method='GET',body,route='fleet')=>fetch(origin+'/api/update/'+route,{method,body:JSON.stringify(body),headers:{Authorization:'Bearer '+(user?.certificate_session||''),'Content-Type':'application/json'}})
 try{
  assert.equal((await request(null)).status,401)
  assert.equal((await request(employee,'PUT',p)).status,403)
  assert.equal((await request(admin,'PUT',p)).status,200)
  const response=await request(employee,'POST',{id,platform:'win32',installed:'2.3.4'},'device')
  assert.equal((await response.json()).channel,'testing')
  const fleet=await (await request(admin)).json()
  assert.equal(fleet.devices[0].id,id);assert.equal(fleet.history.length,1)
  assert.equal((await fetch(origin+'/api/update/cache/missing/file')).status,404)
  console.log('Authenticated fleet, audit and access controls passed')
  if(process.env.EC_TEST_UI)await require('./test_update_center_ui.cjs')({admin,origin})
 }finally{svr.closeAllConnections();svr.close();await api.close();global.fetch=standardFetch}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('ec235-test-'))fs.rmSync(temp,{recursive:true,force:true})})
