// Private SQLite import. The snapshot digest is pinned at deployment. There
// is no SQL endpoint, identity fallback, download route, or call to Manager.
import {DurableObject} from 'cloudflare:workers';
import {createHash,timingSafeEqual} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {Buffer} from 'node:buffer';
import schema from './company-schema.json';
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const quote=name=>{if(!/^[a-z_]\w*$/i.test(name))throw Error('identifier');return '"'+name+'"'};
const bind=v=>v && typeof v==='object'?Buffer.from(v.b,'base64'):v;
const fail=(message)=>{throw Error(message)};
const same=(a,b)=>a===b || (a instanceof ArrayBuffer && b?.b===Buffer.from(a).toString('base64'));
const KiB=1024;
const STAGE=192*KiB;
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}});
export class Company extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS ec_transfer (id INTEGER PRIMARY KEY, digest TEXT NOT NULL, bytes BLOB NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS ec_cursor (id INTEGER PRIMARY KEY, info TEXT NOT NULL)');
  }
  state(){return JSON.parse(this.sql.exec("SELECT info FROM ec_cursor WHERE id=1").toArray()[0]?.info||'null')}
  save(s){this.sql.exec('INSERT OR REPLACE INTO ec_cursor VALUES(1,?)',JSON.stringify(s))}
  manifest(){return JSON.parse(Buffer.from(this.sql.exec('SELECT bytes FROM ec_transfer WHERE id=-1').one().bytes).toString())}
  chunk(index){
    return Buffer.concat(this.sql.exec('SELECT bytes FROM ec_transfer WHERE id>=? AND id<? ORDER BY id',index*100,(index+1)*100).toArray().map(r=>Buffer.from(r.bytes)));
  }
  upload(part,buf) {
    const digest=sha(buf);
    const state=this.state();
    if(part===-1){
      if(digest!==this.env.SNAPSHOT_SHA)fail('manifest');
      if(state){if(state.snapshot!==digest)fail('conflict');return state}
      const m=JSON.parse(buf.toString());
      if(m.schema!==this.env.SCHEMA_SHA||!m.parts.length)fail('schema');
      return this.ctx.storage.transactionSync(()=>{
        this.sql.exec('INSERT INTO ec_transfer VALUES(-1,?,?)',digest,buf);
        const initial={snapshot:digest,phase:'upload',blocks:m.parts.length,received:0,position:0,rows:0,writes:0};
        this.save(initial);return initial;
      });
    }
    if(!state||state.snapshot!==this.env.SNAPSHOT_SHA)fail('snapshot');
    const meta=this.manifest().parts[part];
    if(!meta||buf.length!==meta.size||digest!==meta.sha)fail('digest');
    if(state.phase!=='upload')fail('sealed');
    if(this.sql.exec('SELECT id FROM ec_transfer WHERE id=?',part*100).toArray().length)return state;
    return this.ctx.storage.transactionSync(()=>{
      for(let offset=0;offset<buf.length;offset+=STAGE){
        this.sql.exec('INSERT INTO ec_transfer VALUES(?,?,?)',part*100+offset/STAGE,digest,buf.subarray(offset,offset+STAGE));
      }
      if(sha(this.chunk(part))!==digest)fail('persist');
      state.received++;
      this.save(state);return state;
    });
  }
  start(s){
    if(s.phase!=='upload')return;
    if(s.received!==s.blocks)fail('missing blocks');
    this.ctx.storage.transactionSync(()=>{
      for(const sql of Object.values(schema.tables))this.sql.exec(sql);
      for(const sql of schema.indexes)this.sql.exec(sql);
      this.sql.exec('CREATE TABLE ec_fragments (id INTEGER PRIMARY KEY, content BLOB NOT NULL)');
      s.phase='import';this.save(s);
    });
  }
  load(part,meta){
    const blob=this.chunk(part);
    if(sha(blob)!==meta.sha)fail('digest');
    const rows=JSON.parse(gunzipSync(blob,{maxOutputLength:8*1024*KiB}).toString());
    const name=meta.t,cols=schema.columns[name],keys=schema.keys[name];
    if(rows.length!==meta.n||!cols||!keys?.length)fail('count');
    const insert='INSERT INTO '+quote(name)+' ('+cols.map(quote).join(',')+') VALUES('+cols.map(()=>'?').join(',')+')';
    const get='SELECT '+cols.map(quote).join(',')+' FROM '+quote(name)+' WHERE '+keys.map(k=>quote(k)+' IS ?').join(' AND ');
    let writes=0;
    for(const row of rows){
      if(row.length!==cols.length)fail('columns');
      const vals=row.map(bind);
      const cursor=this.sql.exec(insert,...vals);
      writes+=cursor.rowsWritten;
      const actual=this.sql.exec(get,...keys.map(k=>vals[cols.indexOf(k)])).one();
      if(cols.some((k,i)=>!same(actual[k],row[i])))fail('readback '+name);
    }
    return writes;
  }
  finish(s,m){
    for(const pair of m.restoreAccounts)this.sql.exec('UPDATE cert_accounts SET source_final_id=? WHERE id=?',...pair);
    for(const [t,count] of Object.entries(m.tables)){
      if(this.sql.exec('SELECT COUNT(*) n FROM '+quote(t)).one().n!==count)fail('count '+t);
    }
    for(const [name,seq] of Object.entries(m.sequences)){
      const cur=this.sql.exec('SELECT seq FROM sqlite_sequence WHERE name=?',name).toArray()[0];
      if(!cur)this.sql.exec('INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)',name,seq);
      else if(cur.seq<seq)this.sql.exec('UPDATE sqlite_sequence SET seq=? WHERE name=?',seq,name);
    }
    for(const sql of schema.finish)this.sql.exec(sql);
    if(this.sql.exec('PRAGMA foreign_key_check').toArray().length)fail('foreign keys');
    s.phase='verified';this.save(s);
  }
  advance(limit) {
    const s=this.state();
    if(!s||s.snapshot!==this.env.SNAPSHOT_SHA)fail('snapshot');
    if(s.phase==='verified')return s;
    this.start(s);
    const m=this.manifest();
    const date=new Date().toISOString().slice(0,10);
    if(s.date!==date){s.date=date;s.today=0}
    if(s.phase!=='import')fail('not ready');
    // Charge conservatively for index changes, receipts and the final audit.
    for(let i=0;i<limit&&s.position<m.parts.length;i++){
      const meta=m.parts[s.position];
      const cost=meta.n*(schema.cost[meta.t]+1)+8;
      // A one-off paid migration never changes normal per-day settings.
      const paid=this.env.IMPORT_WINDOW===date&&s.snapshot===this.env.SNAPSHOT_SHA;
      if(s.today+cost>(paid?800000:Number(this.env.DAY_BUDGET)))break;
      this.ctx.storage.transactionSync(()=>{
        const actual=this.load(s.position,meta);
        s.writes+=actual;
        s.today+=Math.max(actual+8,cost);
        s.rows+=meta.n;s.position++;
        this.save(s);
      });
    }
    if(s.position===m.parts.length)this.ctx.storage.transactionSync(()=>this.finish(s,m));
    return {...s,size:this.sql.databaseSize};
  }
  async scheduleStep(){
    const before=this.state();
    if(!before||before.phase==='verified')return before;
    // Re-arm before processing. Termination mid-batch leaves a resumable cursor.
    await this.ctx.storage.setAlarm(Date.now()+120000);
    const after=this.advance(3);
    if(after.phase==='verified')await this.ctx.storage.deleteAlarm();
    else {
      const next=new Date();
      if(after.position===before.position)next.setUTCHours(24,12,0,0);
      else next.setTime(Date.now()+2000);
      await this.ctx.storage.setAlarm(next.getTime());
    }
    return after;
  }
  async alarm(){
    try{await this.scheduleStep()}
    catch(error){
      await this.ctx.storage.deleteAlarm();
      const state=this.state();
      console.error({event:'migration-paused',position:state?.position});
    }
  }
  async fetch(req){
    const part=new URL(req.url).pathname.slice(1);
    if(part==='status')return json({...this.state(),next:await this.ctx.storage.getAlarm()});
    if(part==='seal'){
      const s=this.state();
      if(!s||s.received!==s.blocks)return json({error:'incomplete'},409);
      if(s.phase!=='verified'&&(!await this.ctx.storage.getAlarm()||
        (this.env.IMPORT_WINDOW===new Date().toISOString().slice(0,10)&&s.phase==='import'&&s.today<800000)))
        await this.ctx.storage.setAlarm(Date.now()+2000);
      return json({...s,next:await this.ctx.storage.getAlarm()});
    }
    if(part==='advance')return json(this.advance(3));
    if(!/^(manifest|\d{1,5})$/.test(part))return json({},404);
    const buf=Buffer.from(await req.arrayBuffer());
    return json(this.upload(part==='manifest'?-1:Number(part),buf));
  }
}
export default {async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(req.method!=='POST'||!env.INGEST_KEY||!/^\/(manifest|status|advance|seal|\d{1,5})$/.test(path))return new Response(null,{status:404});
  const auth=req.headers.get('authorization')||'';
  if(!timingSafeEqual(Buffer.from(sha(auth)),Buffer.from(sha('Bearer '+env.INGEST_KEY))))return new Response(null,{status:404});
  if(Number(req.headers.get('content-length'))>8000000)return new Response(null,{status:413});
  if(path==='/advance'&&env.EC_LOCAL_TEST!=='yes')return new Response(null,{status:404});
  const stub=env.COMPANIES.get(env.COMPANIES.idFromName('initial:HGAD:'+env.SNAPSHOT_SHA));
  try{return await stub.fetch(req)}catch{ return json({error:'transfer rejected'},409) }
}};
