'use strict';
const {randomUUID}=require('node:crypto');
const {fail}=require('../../certificate-access.cjs');
const {record}=require('../../project-operations/core.cjs');
const link=require('./server-link.cjs');
const review=require('./review.cjs');
const preview=require('./preview.cjs'),transport=require('./transport.cjs');
const catalogue=require('./catalogue.cjs'),{merge,kinds}=catalogue;
function initialize(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS hd_projects(project INTEGER PRIMARY KEY, origin TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0, library_cursor INTEGER DEFAULT 0,event_cursor INTEGER DEFAULT 0,
      ack INTEGER DEFAULT 0, last_success TEXT, error TEXT, attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS hd_receipts(project INTEGER,order_id INTEGER,revision INTEGER,receipt TEXT,estimate TEXT,library_revision INTEGER,PRIMARY KEY(project,order_id,revision));
    CREATE TABLE IF NOT EXISTS hd_systems(project INTEGER PRIMARY KEY, revision INTEGER,data TEXT,complete INTEGER);
    CREATE TABLE IF NOT EXISTS hd_review_config(order_id INTEGER PRIMARY KEY,project INTEGER NOT NULL,choices TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS hd_catalogue(project INTEGER,id TEXT,kind TEXT,revision INTEGER,active INTEGER,
      data TEXT NOT NULL,PRIMARY KEY(project,id));
    CREATE INDEX IF NOT EXISTS hd_by_kind ON hd_catalogue(project,active,kind);
    CREATE TABLE IF NOT EXISTS hd_previews(project INTEGER,order_id INTEGER,revision INTEGER,set_id TEXT,
      digest TEXT,content TEXT,sha TEXT,actor INTEGER,state TEXT DEFAULT 'queued',receipt TEXT,result TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(order_id,revision));
    CREATE TABLE IF NOT EXISTS hd_preview_evidence(order_id INTEGER,revision INTEGER,bindings TEXT NOT NULL,evidence TEXT NOT NULL,
      PRIMARY KEY(order_id,revision),FOREIGN KEY(order_id,revision) REFERENCES hd_previews(order_id,revision) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS hd_events(project INTEGER,id TEXT,type TEXT,payload TEXT,sent INTEGER DEFAULT 0,
      PRIMARY KEY(project,id));
    CREATE TABLE IF NOT EXISTS hd_inbox(project INTEGER,id TEXT,seq INTEGER,data TEXT,
      PRIMARY KEY(project,id), UNIQUE(project,seq));
  `);
}
function active(db,p){return db.get('SELECT * FROM hd_projects WHERE project=? AND enabled=1',[p]);}
function emit(db,p,type,payload,id=randomUUID()){
  if(!active(db,p))return;
  db.run('INSERT OR IGNORE INTO hd_events(project,id,type,payload) VALUES(?,?,?,?)',[p,id,type,JSON.stringify(payload)]);
}
function latest(db,id){return db.get('SELECT * FROM hd_previews WHERE order_id=? ORDER BY revision DESC LIMIT 1',[id]);}
function current(db,entry){
  if(!entry||entry.revision!==latest(db,entry.order_id)?.revision)return false;
  const order=db.get('SELECT * FROM ops_orders WHERE id=? AND project_id=?',[entry.order_id,entry.project]);
  return order&&preview.build(db,order,entry.set_id).digest===entry.digest;
}
function receive(db,p,events){
  let cursor=active(db,p).event_cursor;
  if(!Array.isArray(events))throw Error('Invalid HD events');
  for(const ev of events){
    if(typeof ev.id!=='string'||typeof ev.type!=='string'||!Number.isSafeInteger(ev.seq)||!ev.payload)throw Error('Malformed HD event');
    if(ev.seq<=cursor){
      if(db.get('SELECT data FROM hd_inbox WHERE project=? AND id=?',[p,ev.id])?.data!==JSON.stringify(ev))throw Error('Conflicting event');
      continue;
    }
    if(ev.seq!==cursor+1)throw Error('Missing HD event');
    db.run('INSERT INTO hd_inbox VALUES(?,?,?,?)',[p,ev.id,ev.seq,JSON.stringify(ev)]);
    // The bridge emits ec_pilot_only for physical scans. This is an
    // acknowledgement, not a hold on the engineering revision of the same number.
    if(['order.held','package.held','package.superseded','engineering.query'].includes(ev.type)&&ev.payload.message!=='ec_pilot_only'){
      const args=[p,ev.payload.order,ev.payload.revision,ev.payload.receiptId||null];
      db.run("UPDATE hd_previews SET state='held' WHERE project=? AND order_id=? AND revision=? AND (coalesce(?,receipt)=receipt OR receipt IS NULL) AND state<>'stale'"+
        (ev.type==='engineering.query'?" AND state='preview'":''),args);
    }
    cursor=ev.seq;
  }
  if(events.length)db.run('UPDATE hd_projects SET event_cursor=? WHERE project=?',[cursor,p]);
  return cursor;
}
async function exchange(db,c,send=transport.request){
  const p=c.project;
  const call=async(path,body)=>{
    if(active(db,p)?.origin!==c.origin)throw Error('Disconnected');
    const result=await send(p,'/v1/'+path,body);
    if(active(db,p)?.origin!==c.origin)throw Error('Disconnected');
    return result;
  };
  const events=await call('events?project='+p+'&after='+c.event_cursor);
  const cursor=Array.isArray(events.events)&&!events.events.length?c.event_cursor:db.transaction(()=>receive(db,p,events.events));
  if(cursor>c.ack){
    const ack=await call('events/ack',JSON.stringify({project:p,cursor}));
    if(ack.cursor!==cursor)throw Error('HD cursor acknowledgement mismatch');
    db.run('UPDATE hd_projects SET ack=? WHERE project=?',[cursor,p]);
  }
  if(!await catalogue.pull(db,c,call))return;
  // Persist one acknowledgement batch even when a later request fails.
  // Replaying after a crash uses the same immutable event IDs.
  const accepted=[],rejected=[];
  try{
    for(const evt of db.all('SELECT * FROM hd_events WHERE project=? AND sent=0 ORDER BY rowid LIMIT 40',[p])){
      let reply;
      try{
        reply=await call('events',JSON.stringify({id:evt.id,project:p,type:evt.type,payload:JSON.parse(evt.payload)}));
      }catch(err){
        if(![409,413,422].includes(err.http))throw err;
        // Quarantine permanent protocol errors without blocking the next vehicle.
        rejected.push(evt.id);continue;
      }
      if(reply.id!==evt.id)throw Error('Event receipt mismatch');
      accepted.push(evt.id);
    }
  }finally{
    if(accepted.length||rejected.length)db.transaction(()=>{
      for(const id of rejected)db.run('UPDATE hd_events SET sent=-1 WHERE project=? AND id=?',[p,id]);
      for(const id of accepted)db.run('UPDATE hd_events SET sent=1 WHERE project=? AND id=?',[p,id]);
    });
  }
  const pending=db.all("SELECT * FROM hd_previews WHERE project=? AND state IN ('queued','received') ORDER BY created_at LIMIT 15",[p]);
  for(const entry of pending){
    const params=[entry.order_id,entry.revision];
    if(!current(db,entry)){
      db.run("UPDATE hd_previews SET state='stale' WHERE order_id=? AND revision=?",params);
      emit(db,p,'order.held',{order:String(entry.order_id),revision:entry.revision});continue;
    }
    try{
    if(!entry.receipt){
      const saved=db.get('SELECT bindings FROM hd_preview_evidence WHERE order_id=? AND revision=?',params);
      if(!saved||transport.hash(entry.content)!==entry.sha)throw Error('Missing preview evidence');
      const id='bindings-'+entry.sha;
      const payload={order:String(entry.order_id),revision:entry.revision,inputSha256:entry.sha,materials:JSON.parse(saved.bindings)};
      const ack=await call('events',JSON.stringify({id,project:p,type:'order.bindings',payload}));
      if(ack.id!==id)throw Error('Materials receipt mismatch');
      if(!current(db,entry))continue;
      const {receiptId}=await call('order-previews',entry.content);
      if(typeof receiptId!=='string'||!/^[\w-]{1,120}$/.test(receiptId))throw Error('Invalid HD receipt');
      db.run("UPDATE hd_previews SET state='received',receipt=? WHERE order_id=? AND revision=? AND state='queued'",[receiptId,...params]);
    }else{
      const reply=await call('order-previews/'+entry.receipt);
      if(reply.state==='pending')continue;
      const result=preview.verify(entry,reply.result);
      if(!current(db,entry))continue;
      db.transaction(()=>{
        const query=db.get("SELECT 1 FROM hd_inbox WHERE project=? AND json_extract(data,'$.type')='engineering.query' AND json_extract(data,'$.payload.receiptId')=?",[p,entry.receipt]);
        db.run("UPDATE hd_previews SET state=?,result=? WHERE order_id=? AND revision=? AND state='received'",
          [query||result.some(r=>r.state==='held')?'held':'preview',JSON.stringify(result),...params]);
        db.run('INSERT OR REPLACE INTO hd_receipts VALUES(?,?,?,?,?,?)',[p,...params,entry.receipt,String(reply.result.hendasaEstimateNumber||''),reply.result.libraryRevision||null]);
      });
    }
    }catch(err){
      if(![409,413,422].includes(err.http))throw err;
      const issue=err.hdCode||'hd_rejected';
      db.run("UPDATE hd_previews SET state='held',result=? WHERE order_id=? AND revision=? AND state IN ('queued','received')",
        [JSON.stringify([{row:'',tag:'HD',issues:[issue],dimensions:{},state:'held'}]),...params]);
    }
  }
}
const workers=new WeakSet();
function start(db){
  if(workers.has(db))return;
  workers.add(db);
  // SQL.js persists the entire database for a write. Keep idle polling timers
  // in memory. Failures, retry deadlines and all exchanges remain durable.
  const sleepUntil=new Map();
  async function tick(){
    try{
      const now=Date.now();
      const c=db.all('SELECT * FROM hd_projects WHERE enabled=1 AND due<=? ORDER BY due',[now])
        .find(row=>(sleepUntil.get(row.project)||0)<=now);
      if(!c)return;
      try{
        if(!link.authorized(db,c.project,c.origin)||(await transport.identity()).id!==c.origin)throw Error('Wrong server identity');
        await exchange(db,c);
        sleepUntil.set(c.project,Date.now()+30000);
        if(c.error||c.attempts||!c.last_success||Date.now()-Date.parse(c.last_success.replace(' ','T')+'Z')>=600000)
          db.run('UPDATE hd_projects SET last_success=CURRENT_TIMESTAMP,error=NULL,attempts=0,due=0 WHERE project=? AND enabled=1',[c.project]);
      }catch(err){
        const delay=Math.min(900000,5000*2**Math.min(8,c.attempts))+Math.random()*1500;
        const error=/^HD HTTP \d+( [a-z_]+)?$/.test(err.message)?err.message:'HD connection or validation failed';
        db.run('UPDATE hd_projects SET attempts=attempts+1,error=?,due=? WHERE project=?',[error,Math.ceil(Date.now()+delay),c.project]);
      }
    }catch{}finally{setTimeout(tick,4000).unref();}
  }
  link.enroll(db).catch(()=>console.warn('HD enrolment unavailable')).finally(()=>setTimeout(tick,5000).unref());
}
function register({db,get,post,endpoint,base,order}){
  if(!db.cloudRuntime)start(db);
  require("./employee-session.cjs").register({db,endpoint});
  require("./studio.cjs").register({db,get,base,order});
  const path=base+'/orders/:orderId/hendasa';
  get(path,(req,access,p)=>{
    const o=order(req,p),config=active(db,p),last=latest(db,o.id);

    const selection=req.query.set||last?.set_id||review.mode;
    const {evidence,...check}=preview.build(db,o,selection);
    const state=last?(last.digest===(selection===last.set_id?check:preview.build(db,o,last.set_id)).digest?last.state:'stale'):null;
    return {admin:access.can_admin,available:db.cloudRuntime?!!db.hd?.matches(p,db.hd.id):transport.available(),connected:!!config,origin:config?.origin,
      target:transport.target,synced:config?.last_success,error:config?.error,project:p,
      state,revision:last?.revision,setId:last?.set_id,selection,receipt:last?.receipt,
      estimate:last&&db.get('SELECT estimate,library_revision FROM hd_receipts WHERE project=? AND order_id=? AND revision=?',[p,o.id,last.revision]),
      rejected:db.get('SELECT count(*) n FROM hd_events WHERE project=? AND sent=-1',[p]).n,
      pending:db.get('SELECT count(*) n FROM hd_events WHERE project=? AND sent=0',[p]).n,
      results:state==='preview'||state==='held'?JSON.parse(last.result||'[]'):[],
      queries:db.all("SELECT data FROM hd_inbox WHERE project=? AND json_extract(data,'$.payload.order')=? AND coalesce(json_extract(data,'$.payload.message'),'')<>'ec_pilot_only' ORDER BY seq DESC LIMIT 10",[p,String(o.id)]).map(r=>JSON.parse(r.data)),
      ...check,...catalogue.index(db,p,selection)};
  });
  endpoint('post',base+'/hendasa/connection','ops_release',async(req,access,p)=>{
    if(!access.can_admin)fail(403,'Administrator required');
    const enabled=req.body.enabled===true;
    let identity;
    if(enabled){
      try{
        if(db.cloudRuntime&&!db.hd)fail(403,'Bridge not enrolled');
        identity=db.cloudRuntime?{id:db.hd.id}:await transport.identity();
        if(!link.authorized(db,p,identity.id))fail(403,'Project is not enrolled on this EC server');
        await catalogue.systems(route=>(db.hd?.send||transport.request)(p,'/v1/'+route),p);
      }catch(err){
        if(err.http===403||err.status===403)fail(403,'HD has not enabled this project for this server');
        fail(502,'Could not verify this server and project with Hendasa');
      }
    }
    return db.transaction(()=>{
      if(!enabled)db.run('UPDATE hd_projects SET enabled=0 WHERE project=?',[p]);
      else db.run('INSERT INTO hd_projects(project,origin,enabled) VALUES(?,?,1) ON CONFLICT(project) DO UPDATE SET origin=excluded.origin,enabled=1,due=0',[p,identity.id]);
      record(db,access.user,p,'engineering_connection',p,{enabled});
      return {enabled};
    });
  });
  post(path+'/materials','ops_edit',(req,access,p)=>{
    const o=order(req,p);
    if(!active(db,p))fail(409,'Connect this project first');
    if(!['draft','released'].includes(o.status)||require('../../project-operations/order-batches.cjs').physicalStarted(db,o))fail(409,'Physical work has started. Create an appendix first.');
    const digest=review.save(db,o,req.body,preview.build);
    record(db,access.user,p,'engineering_materials',o.id,{digest});
    return {digest};
  });
  post(path,'ops_release',(req,access,p)=>{
    const c=active(db,p),o=order(req,p);if(!c)fail(409,'Connect this project first');
    if(!db.get('SELECT complete FROM hd_systems WHERE project=?',[p])?.complete)fail(409,'Wait for the HD catalogue to finish syncing');
    const revision=preview.queue(db,o,access.user,req.body,c.origin);
    record(db,access.user,p,'engineering_preview',o.id,{revision});
    return {revision};
  });
  // Read this project's last completed synchronization only. This endpoint never contacts HD.
  const products=require('./products.cjs');
  get('/hendasa/catalogues',(req,access)=>products.registers(db,access));
  get('/product-options',()=>products.localOptions(db));
  get(base+'/hendasa/worksheets',(req,access,p)=>products.catalogue(db,p,req.query.profiles==='1'));
  get(base+'/hendasa/materials',(req,access,p)=>{
    if(!active(db,p))return [];
    return catalogue.search(db,p,req.query);
  });
  get(base+'/hendasa/library',async(req,access,p)=>{
    const q=String(req.query.q||'').trim().slice(0,150);
    if(!q)return [];
    const profileList=(await import('../../fabrication/service.mjs')).library(db,{type:'Profile',q,limit:40},access.user);
    const ec=profileList.items.map(r=>({id:r.id,kind:'profile',system:r.system,role:r.role,code:r.code,name:r.catalogue_name||r.label}));
    for(const category_id of ['glass','accessories']){
      const items=require('../../company-library.cjs').entries(db,{q,category_id,limit:25});
      ec.push(...items.map(r=>({id:r.id,kind:category_id==='glass'?'glass':'accessory',name:r.label,code:r.code||r.reference,system:r.system})));
    }
    return ec;
  });
  post(base+'/hendasa/proposals','ops_edit',(req,access,p)=>{
    const {kind,code,name,system,role}=req.body;
    if(!active(db,p)||!kinds.includes(kind)||![code,name,system,role].every(v=>typeof v==='string'&&v.length<=150)||!name.trim()||!code.trim())fail(422,'Invalid library proposal');
    emit(db,p,'library.proposed',{kind,code,name,system,role});
    record(db,access.user,p,'engineering_proposal',p,{kind,code});return {queued:true};
  });
}
module.exports={initialize,register,merge,receive,exchange,emit,active};
