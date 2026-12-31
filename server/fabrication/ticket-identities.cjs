const {createHash,randomUUID}=require('node:crypto');
const {encode,parse,fail}=require('../certificate-access.cjs');
// Explicit prints, reprints and operator actions can introduce an existing code
// to a newly linked project. The outbox de-duplicates by immutable ticket code.
function publish(db,code,data){
 if(data.order_id&&!data.draft&&!data.standalone_id&&data.scope)
   require('../integrations/hendasa/index.cjs').emit(db,data.project_id,'ticket.registered',{
     code,order:String(data.order_id),revision:data.revision,opening:String(data.opening_id),
     unit:data.unit,scope:data.scope,component:data.kind,member:data.member
   },'register-'+code);
}
function register(db,identity,data){
 const table=data.standalone_id?'ops_standalone_fabrication_tickets':'ops_fabrication_tickets';
 let company=db.get("SELECT value FROM app_settings WHERE key='fabrication_ticket_namespace'")?.value;
 if(!company){company=randomUUID();db.run('INSERT OR IGNORE INTO app_settings(key,value) VALUES(?,?)',['fabrication_ticket_namespace',company]);company=db.get("SELECT value FROM app_settings WHERE key='fabrication_ticket_namespace'").value;}
 identity={company,...identity};data={...data,company_namespace:company};
 const key=createHash('sha256').update(JSON.stringify(identity)).digest('hex');
 const old=db.get(`SELECT code,data FROM ${table} WHERE identity_key=?`,[key]);
 if(old){
   const saved=parse(old.data,{});
   if(!saved.scope&&data.scope){saved.scope=data.scope;db.run(`UPDATE ${table} SET data=? WHERE code=?`,[encode(saved),old.code]);}
   publish(db,old.code,saved);
   return {code:old.code,...saved};
 }
 // A compact Code 128 value is an immutable lookup key. Full Unicode customer,
 // project and opening metadata stays in the application, not in narrow bars.
 const code='EC1-'+BigInt('0x'+key.slice(0,16)).toString().padStart(20,'0');
 const collision=db.get(`SELECT identity_key FROM ${table} WHERE code=?`,[code]);
 if(collision&&collision.identity_key!==key)fail(409,'Ticket identifier conflict. Generate a new fabrication revision');
 db.run(`INSERT INTO ${table}(code,identity_key,order_id,revision,opening_id,data) VALUES(?,?,?,?,?,?)`,[code,key,data.standalone_id||data.order_id,data.revision,String(data.opening_id),encode(data)]);
 publish(db,code,data);
 return {code,...data};
}
function lookup(db,code){
 if(!/^EC1-\d{20}$/.test(code))fail(404,'Fabrication ticket not found');
 const record=db.get('SELECT t.*,o.project_id FROM ops_fabrication_tickets t JOIN ops_orders o ON o.id=t.order_id WHERE t.code=?',[code])||db.get('SELECT t.*,o.project_id FROM ops_standalone_fabrication_tickets t JOIN ops_fabrication_standalone o ON o.id=t.order_id WHERE t.code=? AND NOT EXISTS (SELECT 1 FROM ops_retired_fabrication a WHERE a.id=o.id AND a.reference=o.reference)',[code]);
 if(!record)fail(404,'Fabrication ticket not found');return {...parse(record.data,{}),code,project_id:record.project_id};
}
module.exports={register,lookup,publish};
