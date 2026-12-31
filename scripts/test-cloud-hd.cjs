const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const crypto=require('node:crypto');

(async()=>{
  const {sessionsStore,exchangeOnce}=await import('../cloud/hd.mjs');
  const sql=new DatabaseSync(':memory:');
  const db={
    exec:text=>sql.exec(text),
    run:(text,args=[])=>sql.prepare(text).run(...args),
    get:(text,args=[])=>sql.prepare(text).get(...args),
    all:(text,args=[])=>sql.prepare(text).all(...args),
    transaction:fn=>fn()
  };
  require('../server/integrations/hendasa/index.cjs').initialize(db);
  const key=crypto.randomBytes(32).toString('base64');
  const store=sessionsStore(db,'one',key);
  const session={refresh:crypto.randomUUID()};
  await store.save('user',session);
  assert.deepEqual(await store.read('user'),session);
  assert.equal(await store.read('other'),null);
  assert(!Buffer.from(db.get('SELECT encrypted FROM ec_hd_session').encrypted).includes(session.refresh));
  await assert.rejects(()=>sessionsStore(db,'two',key).read('user'));
  await store.remove('user');
  assert.equal(await store.read('user'),null);
  db.exec("INSERT INTO hd_projects(project,origin,enabled,library_cursor,last_success) VALUES(1,'test',1,9,'original');INSERT INTO hd_systems VALUES(1,13,'[]',1);INSERT INTO hd_catalogue VALUES(1,'A','profile',13,1,'{}');");
  let enabled=false,failAt='catalog/systems',next,calls=[];
  db.hd={project:1,matches:(p,origin)=>p===1&&origin==='test',send:async(p,url,body)=>{
    assert.equal(body,undefined);
    calls.push(url);
    if(failAt&&url.startsWith('/v1/'+failAt))throw Object.assign(Error('HD HTTP 503 temporary_failure'),{http:503});
    if(url.startsWith('/v1/events?'))return {events:[]};
    if(url.startsWith('/v1/catalog/systems?'))return {catalogRevision:13,systems:[]};
    if(url.startsWith('/v1/library?'))return {cursor:9,items:[]};
    throw Error('Unexpected call');
  }};
  const company={db,ctx:{storage:{setAlarm:async t=>next=t}},env:{
    EC_LIVE:'yes',HD_SYNC:'no',PLATFORM:{prepare:()=>({bind:()=>({first:async()=>enabled?{ok:1}:null})})}
  }};
  await exchangeOnce(company);
  assert.equal(next,undefined);
  company.env.HD_SYNC='yes';
  await exchangeOnce(company);
  assert.equal(calls.length,0);
  enabled=true;
  const state=()=>db.get('SELECT * FROM hd_projects');
  const old=db.all('SELECT * FROM hd_catalogue');
  for(const [i,route] of ['catalog/systems','library'].entries()){
    failAt=route;
    const start=Date.now();
    await exchangeOnce(company);
    assert.equal(state().error,'HD HTTP 503 temporary_failure');
    assert.equal(state().last_success,'original');
    assert.equal(state().attempts,i+1);
    assert.equal(state().due,next);
    assert(next>=start+60000*2**i);
    assert.equal(state().library_cursor,9);
    assert.deepEqual(db.all('SELECT * FROM hd_catalogue'),old);
  }
  failAt=null;
  await exchangeOnce(company);
  assert.equal(state().attempts,0);
  assert.equal(state().error,null);
  assert.notEqual(state().last_success,'original');
  assert.deepEqual(db.all('SELECT * FROM hd_catalogue'),old);
  sql.close();
  console.log('HD session isolation, inactive gate, two catalogue outages and recovery passed');
})().catch(e=>{console.error(e.message);process.exitCode=1});
