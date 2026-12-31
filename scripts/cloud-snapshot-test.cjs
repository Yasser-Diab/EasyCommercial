const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const dir=path.resolve(process.argv[2]);
const read=n=>fs.readFileSync(path.join(dir,n));
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const manifest=JSON.parse(read('manifest.json'));
const runtime=process.argv.includes('--runtime');
const script=runtime?require('./cloud-bundle.cjs')('cloud/harness.mjs',!process.argv.includes('--minified')):require('esbuild').buildSync({entryPoints:['cloud/import.mjs'],format:'esm',bundle:true,write:false,platform:'node',external:['cloudflare:*']}).outputFiles[0].text;
const key=crypto.randomUUID();
const ownerChallenge=crypto.randomBytes(32).toString('hex');
const delta=process.argv.includes('--delta')?read('../diff1.gz'):null;
const options=convertV4MiniflareOptions({
  host:'127.0.0.1',port:0,compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],
  modules:true,script,r2Buckets:runtime?['FILES']:[],d1Databases:runtime?['PLATFORM']:[],durableObjects:{COMPANIES:{className:'Company',useSQLite:true},...(runtime?{IDENTITY:{className:'Identity',useSQLite:true}}:{})},
  bindings:{...(delta?{IMPORT_VERIFIED_HEAD:sha(read('../refresh1/manifest.json')),IMPORT_SNAPSHOT_AT:'2026-12-28T00:00:00Z'}:{}),OWNER_ACTIVATION_DIGEST:sha(ownerChallenge),OWNER_ACTIVATION_UNTIL:String(Date.now()+900000),HEAD_SHA:delta?sha(read('../refresh1/manifest.json')):'',HD_SESSION_KEY:crypto.randomBytes(32).toString('base64'),EXPECTED:delta?sha(read('../refresh1/manifest.json')):sha(read('manifest.json')),DELTA_SHA:delta?sha(delta):"",INGEST_KEY:key,EC_LOCAL_TEST:'yes',SNAPSHOT_SHA:sha(read('manifest.json')),SCHEMA_SHA:sha(read('schema.json')),DAY_BUDGET:process.argv.includes('--limited')?'74000':'900000'}
});
if(runtime&&process.argv.includes("--reuse")) options.resourcePersistencePath=path.join(dir,"..",(delta?"delta-":"sim-")+sha(read("manifest.json")).slice(0,10));
const mf=new Miniflare(options);
async function send(route,body,auth=key){
  const r=await mf.dispatchFetch('http://localhost/'+route,{method:'POST',body,headers:{authorization:'Bearer '+auth}});
  if(auth!==key){assert.equal(r.status,404);return}
  if(!r.ok)throw Error('Failed '+route+' '+r.status+' '+(await r.text()).slice(0,400));
  return r.json();
}
(async()=>{
  await send('status',null,'bad');
  const initial=await send('manifest',read('manifest.json'));
  if(initial.phase!=='verified'){
  for(const [i,meta] of manifest.parts.entries()){
    const b=read(String(i).padStart(5,'0')+'.gz');
    assert.equal(sha(b),meta.sha);
    const s=await send(i,b);
    assert.equal(s.received,i+1);
    if(!i){
      assert.equal((await send(i,b)).received,1);
      await assert.rejects(()=>send('seal'),/409/);
      await assert.rejects(()=>send(i,Buffer.from('damaged')),/409/);
    }
  }
  console.log('Verified staged compressed blocks',manifest.parts.length);
  if(process.argv.includes('--limited')){
    const scheduled=await send('seal');
    assert(scheduled.next>Date.now());
    await new Promise(resolve=>setTimeout(resolve,3500));
    let s=await send('status');assert(s.position>0);
    while(true){
      const a=await send('advance');
      assert(a.today<=74000);
      if(a.position===s.position){console.log('Daily stop verified',a);return}
      s=a;
    }
  }
  let s=await send('status');
  while(s.phase!=='verified'){
    if(s.position%15===0)console.log(s.position,manifest.parts[s.position]?.t,s.rows,s.writes,s.today);
    const before=s.position;
    s=await send('advance');
    assert(s.position>before);
  }
  assert.equal(s.rows,Object.values(manifest.tables).reduce((a,b)=>a+b,0));
  assert.equal((await send('advance')).rows,s.rows);
  console.log('Verified',s);
  }
  if(delta){
    const verify=(path,body,auth=key)=>mf.dispatchFetch('http://localhost/verify/'+path,{method:'POST',body,headers:{authorization:'Bearer '+auth}});
    const manifest=read('../refresh1/manifest.json');
    const candidate=JSON.parse(manifest),expected=sha(manifest);
    assert.equal((await verify('delta',delta,'wrong')).status,404);
    assert.equal((await verify('delta',Buffer.from('damaged'))).status,409);
    for(let i=0;i<2;i++){
      const res=await verify('delta',delta);
      assert.equal(res.status,200);
      assert.equal((await res.json()).head,expected);
    }
    assert.equal((await verify('audit',Buffer.from('bad'))).status,409);
    let state=await (await verify('audit',manifest)).json();
    assert.equal(state.head,expected);
    if(!state.review.part){
      assert.equal((await mf.dispatchFetch('http://localhost/api/bootstrap',{headers:{'x-test-user':'11'}})).status,503);
      assert.equal((await verify('audit/1',Buffer.from('bad'))).status,409);
      assert.equal((await verify('audit/0',Buffer.from('bad'))).status,409);
    }
    for(let i=state.review.part;i<candidate.parts.length;i++){
      const block=read('../refresh1/'+String(i).padStart(5,'0')+'.gz');
      const res=await verify('audit/'+i,block);
      assert.equal(res.status,200,'Snapshot comparison failed at '+i);
      state=await res.json();
      assert.equal(state.review.part,i+1);
      if(!i)assert.deepEqual(await (await verify('audit/0',block)).json(),state);
    }
    assert.equal(state.audited,expected);
    assert.equal(state.review.rows,state.rows);
    console.log('Authenticated delta, replay and all-row verification passed',state.rows);
  }
  if(runtime){
    await require('./test-company-runtime.cjs')(mf);
    await require('./test-company-gateway.cjs')(mf,(delta?sha(read('../refresh1/manifest.json')):sha(read('manifest.json'))),sha(read('manifest.json')),ownerChallenge);
  }
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>mf.dispose());
