import {Buffer} from 'node:buffer';
import {gzipSync,gunzipSync} from 'node:zlib';
function bind(value){
  if(value===undefined)return null;
  if(typeof value==='boolean')return +value;
  if(typeof value==='number'&&!Number.isFinite(value))throw Error('Invalid numeric input');
  return value;
}
// SQLite in the cloud limits LIKE patterns by UTF-8 bytes. EC binds its
// search terms as %text% (or text% for prefix ranking). Long Arabic names
// must be compared in full. Leave short patterns and all scope bindings alone.
export function searchBindings(sql,args){
  if(!/\bLIKE\s+\?/i.test(sql)||!args.some(isLongPattern))return {sql,args};
  const values=args.slice();
  let slot=0;
  // Only anonymous parameters on EC's identifiers, casts and JSON fields.
  // Skip quoted SQL literals so a '?' in a string never shifts the bindings.
  sql=sql.replace(/'(?:''|[^'])*'|((?:CAST|json_extract)\([^()]+\)|[\w.]+)\s+LIKE\s+\?|\?/gi,(token,column)=>{
    if(token.startsWith("'"))return token;
    const index=slot++,pattern=args[index];
    if(!column||!isLongPattern(pattern))return token;
    const contains=pattern.startsWith('%');
    values[index]=pattern.slice(contains?1:0,-1);
    return 'instr(lower('+column+'),lower(?))'+(contains?'>0':'=1');
  });
  return {sql,args:values};
}
function isLongPattern(value){
  return typeof value==='string'&&value.endsWith('%')&&Buffer.byteLength(value)>50;
}
export class CompanyDatabase {
  #sessions=new WeakMap();
  constructor(storage){
    this.storage=storage;
    // Cache only shared company projections. Invalidate in the mutating SQL
    // transaction, including cascading changes and rollback, even after eviction.
    storage.transactionSync(()=>{
      const sql=storage.sql;
      sql.exec('CREATE TABLE IF NOT EXISTS ec_document_owners(document INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE, employee INTEGER NOT NULL REFERENCES users(id))');
      sql.exec('CREATE TABLE IF NOT EXISTS ec_projection(path TEXT PRIMARY KEY, body BLOB NOT NULL)');
      for(const table of ['work_items','documents','cert_projects','parties','app_settings']){
        for(const command of ['INSERT','UPDATE','DELETE']){
          const only=table==='app_settings'?" WHEN "+(command==='DELETE'?'OLD':'NEW')+".key='company_profile'":'';
          const scope=['parties','cert_projects'].includes(table)?" WHERE path='/api/lookups'":['app_settings','documents'].includes(table)?" WHERE path='/api/bootstrap'":'';
          sql.exec('CREATE TRIGGER IF NOT EXISTS ec_change_'+table+'_'+command+' AFTER '+command+' ON '+table+only+' BEGIN DELETE FROM ec_projection'+scope+'; END');
        }
      }
    });
    this.cloudRuntime=true;
    this.read=0;this.written=0;this.transactionDepth=0;this.searchRevision=1;
    this.db={prepare:sql=>({run:args=>this.run(sql,args),free(){}}),exec:sql=>this.exec(sql)};
  }
  projection(path){
    const row=this.get('SELECT body FROM ec_projection WHERE path=?',[path]);
    return row?gunzipSync(row.body).toString():null;
  }
  remember(path,body){
    const data=gzipSync(Buffer.from(body),{level:2});
    if(data.byteLength<2000000)this.#query('INSERT OR REPLACE INTO ec_projection(path,body) VALUES(?,?)',[path,data]);
  }
  // Collect all nine suggestion lists in one scan, keeping only unique values.
  lookups(visible="1"){
    const fields=['project','work_type','building_unit','floor_apartment','description','glass_spec','profile_spec','color','rate'];
    const maps=Object.fromEntries(fields.map(key=>[key,new Map()]));
    const rows=this.storage.sql.exec('SELECT '+fields.join(',')+' FROM active_work_items wi WHERE '+visible);
    for(const row of rows){
      for(const key of fields){
        const value=row[key];
        if(value!==null&&value!=='')maps[key].set(value,(maps[key].get(value)||0)+1);
      }
    }
    this.read+=rows.rowsRead;
    return (key,limit=300)=>Array.from(maps[key],([value,count])=>({value,count}))
      .sort((a,b)=>b.count-a.count||(a.value<b.value?-1:a.value>b.value?1:0)).slice(0,limit);
  }
  bindPrincipal(req,user){this.#sessions.set(req,user)}
  principal(req){return this.#sessions.get(req)||null}
  #query(sql,args=[]){
    const query=searchBindings(sql,args);
    const c=this.storage.sql.exec(query.sql,...query.args.map(bind));
    const rows=c.toArray();
    this.read+=c.rowsRead;
    this.written+=c.rowsWritten;
    for(const r of rows)for(const k of Object.keys(r))if(r[k] instanceof ArrayBuffer)r[k]=Buffer.from(r[k]);
    return rows;
  }
  all(sql,args){return this.#query(sql,args)}
  get(sql,args){return this.all(sql,args)[0]||null}
  lastInsertRowid(){return this.get('SELECT last_insert_rowid() AS id')?.id}
  run(sql,args){
    this.#query(sql,args);
    const {modified,lastInsertRowid}=this.get('SELECT changes() AS modified,last_insert_rowid() AS lastInsertRowid');
    // Heartbeats and message activity do not alter commercial summaries.
    if(modified&&!/^\s*(?:UPDATE\s+users\s+SET\s+last_seen_at|(?:INSERT(?: OR IGNORE)? INTO|UPDATE|DELETE FROM)\s+(?:chat_messages|chat_message_reads|message_reactions)\b)/i.test(sql))this.searchRevision++;
    return {modified,lastInsertRowid};
  }
  exec(sql){this.#query(sql);this.searchRevision++}
  transaction(callback){
    if(this.transactionDepth)return callback();
    return this.storage.transactionSync(()=>{
      this.transactionDepth++;
      try{
        const v=callback();
        if(v?.then)throw TypeError('Async transaction rejected');
        return v;
      }finally{this.transactionDepth--}
    });
  }
  save(){} // Cloudflare SQLite's output gate commits writes before the response.
}
