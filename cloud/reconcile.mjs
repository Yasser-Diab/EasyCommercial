// Only pinned, private pre-cutover data. No SQL or DDL accepted from the caller.
import schema from './company-schema.json';
import {Buffer} from 'node:buffer';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const digest=b=>createHash('sha256').update(b).digest('hex');
const quote=k=>'"'+k.replaceAll('"','""')+'"';
const bind=v=>v&&typeof v==='object'?Buffer.from(v.b,'base64'):v;
const check=ok=>{if(!ok)throw Error('Reconciliation stopped')};
const same=(actual,value)=>actual===value||(actual instanceof ArrayBuffer && Buffer.from(actual).toString('base64')===value?.b);
export function reconcile(company,compressed){
  compressed=Buffer.from(compressed);
  const {sql,env}=company,meta=company.state();
  check(meta?.phase==='verified'&&!meta.live&&env.DELTA_SHA&&compressed.byteLength<=7000000&&digest(compressed)===env.DELTA_SHA);
  const data=JSON.parse(gunzipSync(compressed,{maxOutputLength:16000000}).toString());
  check(data.schema===env.SCHEMA_SHA && meta.snapshot===env.SNAPSHOT_SHA);
  check(env.HEAD_SHA===data.head&&/^[a-f0-9]{64}$/.test(data.head)&&env.EC_LIVE!=='yes');
  if(meta.head===data.head)return meta;
  check(data.parent===(meta.head||meta.snapshot));
  const allowed=Object.keys(company.manifest().tables);
  check(Object.keys(data.tables).length===allowed.length&&allowed.every(t=>Object.hasOwn(data.tables,t)));
  const today=new Date().toISOString().slice(0,10);
  const budget=env.IMPORT_WINDOW===today?800000:Number(env.DAY_BUDGET);
  let cost=32+2*Object.keys(data.sequences).length;
  const before=[],after=[],upserts=[],deletes=[];
  for(const [table,old,next] of data.changes){
    check(allowed.includes(table));
    const columns=schema.columns[table],keys=schema.keys[table],row=old||next;
    check(row&&[old,next].every(r=>r===null||r.length===columns.length));
    const values=keys.map(k=>bind(row[columns.indexOf(k)]));
    const target=quote(table),where=keys.map(k=>quote(k)+' IS ?').join(' AND ');
    const verify=expected=>{
      const found=sql.exec('SELECT * FROM '+target+' WHERE '+where,...values).toArray();
      if(!expected)check(!found.length);
      else check(found.length===1&&columns.every((c,i)=>same(found[0][c],expected[i])));
    };
    before.push(()=>verify(old));after.push(()=>verify(next));
    cost+=schema.cost[table]*2+2;
    if(!next)deletes.push(()=>sql.exec('DELETE FROM '+target+' WHERE '+where,...values));
    else if(!old)upserts.push(()=>sql.exec('INSERT INTO '+target+' ('+columns.map(quote)+') VALUES ('+columns.map(()=>'?')+')',...next.map(bind)));
    else upserts.push(()=>sql.exec('UPDATE '+target+' SET '+columns.map(k=>quote(k)+'=?')+' WHERE '+where,...next.map(bind),...values));
  }
  if(meta.date!==today){meta.today=0;meta.date=today}
  check(budget>0&&cost<=60000&&meta.today+cost<=budget);
  return company.ctx.storage.transactionSync(()=>{
    before.forEach(f=>f());
    // Preserve imported customer/project codes exactly. Automatically assigning
    // them here would duplicate the corresponding profile records in the delta.
    const triggers=schema.finish.filter(s=>/^CREATE TRIGGER /i.test(s));
    for(const ddl of triggers)sql.exec('DROP TRIGGER '+quote(ddl.match(/^CREATE TRIGGER (\w+)/i)[1]));
    sql.exec('PRAGMA defer_foreign_keys=ON');
    let written=0;
    for(const f of [...upserts,...deletes.reverse()])written+=f().rowsWritten;
    after.forEach(f=>f());
    for(const t of allowed)check(sql.exec('SELECT COUNT(*) n FROM '+quote(t)).one().n===data.tables[t]);
    for(const [name,seq] of Object.entries(data.sequences)){
      check(allowed.includes(name));
      const current=sql.exec('SELECT seq FROM sqlite_sequence WHERE name=?',name).toArray()[0];
      if(!current)sql.exec('INSERT INTO sqlite_sequence VALUES(?,?)',name,seq);
      else if(current.seq<seq)sql.exec('UPDATE sqlite_sequence SET seq=? WHERE name=?',seq,name);
      else check(current.seq===seq);
    }
    for(const ddl of triggers)sql.exec(ddl);
    check(!sql.exec('PRAGMA foreign_key_check').toArray().length&&written<=cost);
    delete meta.audited;delete meta.review;
    meta.head=data.head;meta.rows=Object.values(data.tables).reduce((a,b)=>a+b,0);
    meta.today+=cost;meta.writes+=written;
    company.save(meta);
    return meta;
  });
}
