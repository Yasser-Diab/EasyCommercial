// Copies *only* the private, pinned snapshot to the EC import service.
// No redirects and no API token in command arguments. Calling this again is safe.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const cfg=require('../cloud/company.json');
const dir=path.resolve(process.argv[2]);
const base='https://ec-company-store.yasserdyabhgad1.workers.dev/';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=file=>fs.readFileSync(path.join(dir,file));
const manifest=read('manifest.json'),m=JSON.parse(manifest);
assert.equal(digest(manifest),cfg.vars.SNAPSHOT_SHA);
assert.equal(digest(read('schema.json')),cfg.vars.SCHEMA_SHA);
assert.equal(digest(fs.readFileSync('cloud/company-schema.json')),cfg.vars.SCHEMA_SHA);
assert.equal(cfg.account_id,'b66ed1366e699f6a4945ee5bd301219d');
assert(Number(cfg.vars.DAY_BUDGET)>0 && Number(cfg.vars.DAY_BUDGET)<=74000);
const auth=process.env.EC_IMPORT_BEARER;
assert(auth?.length>=40,'Use the protected account transfer command');
const block=i=>read(String(i).padStart(5,'0')+'.gz');
async function send(part,body){
  for(let i=0;i<5;i++){
    try{
      const r=await fetch(base+part,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+auth,'content-type':'application/octet-stream'},body,signal:AbortSignal.timeout(60000)});
      if(r.status===409)throw new Error('Rejected block '+part);
      if(!r.ok)throw new Error('HTTP '+r.status+' at '+part);
      const info=await r.json();
      if(info.snapshot)assert.equal(info.snapshot,cfg.vars.SNAPSHOT_SHA);
      return info;
    }catch(error){
      if(i===4||error.message.startsWith('Rejected'))throw error;
      await new Promise(r=>setTimeout(r,1200*(i+1)));
    }
  }
}
function candidate(directory,deltaPath){
  const zlib=require('node:zlib');
  const doc=fs.readFileSync(path.join(directory,'manifest.json'));
  const head=digest(doc),next=JSON.parse(doc);
  const bytes=fs.readFileSync(deltaPath);
  assert(bytes.length<=7000000);
  const changes=JSON.parse(zlib.gunzipSync(bytes,{maxOutputLength:16000000}));
  assert.equal(changes.head,head);
  assert.equal(changes.schema,cfg.vars.SCHEMA_SHA);
  assert.equal(next.schema,cfg.vars.SCHEMA_SHA);
  assert.deepEqual(changes.tables,next.tables);
  assert.deepEqual(changes.sequences,next.sequences);
  const schema=JSON.parse(read('schema.json'));
  const budget=changes.changes.reduce((n,[t])=>n+schema.cost[t]*2+2,32+2*Object.keys(changes.sequences).length);
  assert(budget<=60000);
  const file=i=>fs.readFileSync(path.join(directory,String(i).padStart(5,'0')+'.gz'));
  for(const [i,b] of next.parts.entries())assert.equal(digest(file(i)),b.sha);
  return {doc,head,bytes,next,file,parent:changes.parent,reserve:budget+next.parts.length*3+12};
}
(async()=>{
  const command=process.argv[3];
  if(['--preflight','--verify-final'].includes(command)){
    const plan=candidate(process.argv[4],process.argv[5]);
    const s=await send('status');
    const current=s.head||s.snapshot;
    const cost=s.date===new Date().toISOString().slice(0,10)?s.today:0;
    const limit=cfg.vars.IMPORT_WINDOW===new Date().toISOString().slice(0,10)?800000:Number(cfg.vars.DAY_BUDGET);
    const ready=!!(s.phase==='verified'&&!s.next&&!s.live&&
      (current===plan.parent||current===plan.head)&&
      (s.audited===plan.head||cost+plan.reserve<=limit));
    const facts={ready,phase:s.phase,remaining:limit-cost,reserve:plan.reserve,head:plan.head,delta:digest(plan.bytes)};
    if(command==='--preflight'){console.log(JSON.stringify(facts));return}
    assert(ready,'Wait until import verification, matching parent and daily budget are confirmed');
    const updated=await send('delta',plan.bytes);
    assert.equal(updated.head,plan.head);
    let state=await send('audit',plan.doc);
    assert.equal(state.review.head,plan.head);
    for(let i=state.review.part;i<plan.next.parts.length;i++){
      state=await send('audit/'+i,plan.file(i));
      assert.equal(state.review.part,i+1);
      if(state.review.part%50===0)console.log('Checked',state.review.part,'blocks');
    }
    assert.equal(state.audited,plan.head);
    assert.equal(state.review.rows,Object.values(plan.next.tables).reduce((a,b)=>a+b,0));
    console.log('Full final snapshot verified',state.review.rows,state.audited);
    return;
  }
  const s=await send('status');
  if(process.argv[3]==='--resume'&&s.phase==='import'&&(!s.next||cfg.vars.IMPORT_WINDOW===new Date().toISOString().slice(0,10))){console.log(await send('seal'));return}
  if(process.argv[3]!=='--send'||s.phase&&s.phase!=='upload'){console.log(s);return}
  for(const [i,p] of m.parts.entries())assert.equal(digest(block(i)),p.sha);
  await send('manifest',manifest);
  let i=0;
  await Promise.all(Array.from({length:3},async()=>{
    while(i<m.parts.length){
      const n=i++;
      const r=await send(n,block(n));
      if(r.received%50===0)console.log('Confirmed',r.received,'of',r.blocks);
    }
  }));
  const done=await send('status');assert.equal(done.received,m.parts.length);
  console.log('All blocks verified. Daily scheduled import:',await send('seal'));
})().catch(e=>{console.error(e.message);process.exitCode=1});
