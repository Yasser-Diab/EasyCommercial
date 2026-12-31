// Dedicated pre-cutover entry point. Never mount alongside the public application.
import {Company as Importer} from './import.mjs';
import {reconcile} from './reconcile.mjs';
import schema from './company-schema.json';
import {createHash,timingSafeEqual} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {Buffer} from 'node:buffer';
const sha=b=>createHash('sha256').update(b).digest('hex');
const check=ok=>{if(!ok)throw Error('Final snapshot rejected')};
const quote=s=>{check(/^[a-z_]\w*$/i.test(s));return '"'+s+'"'};
const json=(o,status=200)=>Response.json(o,{status,headers:{'cache-control':'no-store'}});
const equal=(actual,v)=>actual===v||(actual instanceof ArrayBuffer&&v?.b===Buffer.from(actual).toString('base64'));
const key=v=>v&&typeof v==='object'?Buffer.from(v.b,'base64'):v;
function verifyBlock(sql,manifest,part,bytes){
  const spec=manifest.parts[part];
  check(spec&&spec.size===bytes.length&&sha(bytes)===spec.sha);
  const rows=JSON.parse(gunzipSync(bytes,{maxOutputLength:8*1024*1024}).toString());
  const columns=schema.columns[spec.t],keys=schema.keys[spec.t];
  check(rows.length===spec.n&&columns&&keys?.length);
  const refs=spec.t==='cert_accounts'?new Map(manifest.restoreAccounts.map(([ref,id])=>[id,ref])):null;
  const select='SELECT * FROM '+quote(spec.t)+' WHERE '+keys.map(k=>quote(k)+' IS ?').join(' AND ');
  for(const row of rows){
    check(row.length===columns.length);
    if(refs)row[columns.indexOf('source_final_id')]=refs.get(row[columns.indexOf('id')])??null;
    const saved=sql.exec(select,...keys.map(k=>key(row[columns.indexOf(k)]))).one();
    check(columns.every((k,i)=>equal(saved[k],row[i])));
  }
  return rows.length;
}
export async function finishRequest(company,req){
  const {sql,env,ctx}=company;
  const path=new URL(req.url).pathname;
  if(path==='/status')return json({...company.state(),next:await ctx.storage.getAlarm()});
  const bytes=Buffer.from(await req.arrayBuffer());
  // Read the cursor only after awaiting the body, including on retried requests.
  const meta=company.state();
  check(!company.application&&env.EC_LIVE!=='yes'&&meta?.phase==='verified'&&!meta.live);
  check(env.HEAD_SHA&&env.DELTA_SHA&&meta.snapshot===env.SNAPSHOT_SHA&&bytes.length<=8000000);
  if(path==='/delta')return json(reconcile(company,bytes));
  check(meta.head===env.HEAD_SHA);
  if(path==='/audit'){
    check(sha(bytes)===meta.head);
    if(meta.review?.head===meta.head)return json(meta);
    const manifest=JSON.parse(bytes.toString());
    check(manifest.schema===env.SCHEMA_SHA&&manifest.parts.length>0);
    const day=new Date().toISOString().slice(0,10);
    if(meta.date!==day){meta.date=day;meta.today=0}
    const allowance=manifest.parts.length*3+12;
    check(meta.today+allowance<=(env.IMPORT_WINDOW===day?800000:Number(env.DAY_BUDGET)));
    meta.today+=allowance;
    meta.review={head:meta.head,part:0,rows:0};
    ctx.storage.transactionSync(()=>{
      sql.exec('INSERT OR REPLACE INTO ec_transfer VALUES(-2,?,?)',meta.head,bytes);
      company.save(meta);
    });
    return json(meta);
  }
  const review=meta.review;
  check(review?.head===meta.head&&/^\/audit\/\d+$/.test(path));
  const part=Number(path.slice(7));
  check(part<=review.part);
  if(part<review.part)return json(meta);
  const bytesManifest=Buffer.from(sql.exec('SELECT bytes FROM ec_transfer WHERE id=-2').one().bytes);
  check(sha(bytesManifest)===meta.head);
  const m=JSON.parse(bytesManifest.toString());
  review.rows+=verifyBlock(sql,m,part,bytes);
  review.part++;
  if(review.part===m.parts.length){
    check(review.rows===meta.rows);
    for(const [name,count] of Object.entries(m.tables))check(sql.exec('SELECT COUNT(*) n FROM '+quote(name)).one().n===count);
    for(const [name,n] of Object.entries(m.sequences))check(sql.exec('SELECT seq FROM sqlite_sequence WHERE name=?',name).one().seq===n);
    check(!sql.exec('PRAGMA foreign_key_check').toArray().length);
    meta.audited=meta.head;
  }
  company.save(meta);
  return json(meta);
}
export class Company extends Importer{
  async fetch(req){return finishRequest(this,req)}
}
export default {async fetch(req,env){
  const url=new URL(req.url);
  const local=env.EC_LOCAL_TEST==='yes'&&url.hostname==='localhost';
  if((!local&&(url.protocol!=='https:'||url.hostname!==env.FINAL_HOST))||env.EC_LIVE==='yes'||
    req.method!=='POST'||!env.INGEST_KEY||!/^\/(status|delta|audit(?:\/\d+)?)$/.test(url.pathname))return new Response(null,{status:404});
  const auth=req.headers.get('authorization')||'';
  if(!timingSafeEqual(Buffer.from(sha(auth)),Buffer.from(sha('Bearer '+env.INGEST_KEY))))return new Response(null,{status:404});
  const len=Number(req.headers.get('content-length')||0);
  if(len>8000000)return new Response(null,{status:413});
  const obj=env.COMPANIES.get(env.COMPANIES.idFromName('initial:HGAD:'+env.SNAPSHOT_SHA));
  // Only the private DO receives the data. No bearer token is forwarded.
  try{return await obj.fetch(new Request(req,{headers:{'x-ec-final':'1'}}))}
  catch{return json({error:'Snapshot verification failed'},409)}
}};
