const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const policy=require('../server/document-permissions.cjs');
const store=new DatabaseSync(':memory:');
const db=Object.fromEntries(['all','get','run'].map(method=>[method,(sql,args)=>store.prepare(sql)[method](...args)]));
store.exec([
  'CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)',
  'CREATE TABLE cert_access(user_id INTEGER,all_projects INTEGER)',
  'CREATE TABLE cert_projects(id INTEGER,customer_id INTEGER,name TEXT,code TEXT,alternate_name TEXT,raw_json TEXT)',
  'CREATE TABLE cert_project_grants(user_id INTEGER,project_id INTEGER)',
  'CREATE TABLE work_items(document_id INTEGER,party_id INTEGER,party_role TEXT,project TEXT,collection_amount REAL,deleted_at TEXT)',
  'INSERT INTO cert_access VALUES (7,0)',
  "INSERT INTO cert_projects VALUES (10,21,'East','A','Eastern',NULL),(11,21,'West','B','Western','{\"name_history\":[\"Other\"]}')",
  'INSERT INTO cert_project_grants VALUES (7,10)'
].join(';'));
const employee=()=>policy.attach(db,{id:7,role:'user'});
const invoice={id:45,document_type:'invoice',party_id:21,party_role:'customer',project:'East'};
const old=employee();
for(const type of Object.values(policy.commercial)){
  assert(policy.can(old,type));
  for(const action of ['create','edit','delete'])assert(!policy.can(old,type,action));
}
const grant={view:true,delete:true};
policy.save(db,7,policy.validate({invoice:grant}));
assert(policy.mayDelete(db,employee(),invoice));
for(const project of ['West','WEST','Western','Other','B'])assert(!policy.mayDelete(db,employee(),{...invoice,project}),project);
assert(!policy.mayDelete(db,employee(),{...invoice,document_type:'price_offer'}));
store.exec("INSERT INTO work_items VALUES (45,21,'customer','West',0,NULL)");
assert(!policy.mayDelete(db,employee(),invoice));
store.exec("UPDATE work_items SET project='East',collection_amount=1500");
assert(!policy.mayDelete(db,employee(),invoice));
policy.save(db,7,policy.validate({invoice:grant,payments:grant}));
assert(policy.mayDelete(db,employee(),invoice));
policy.save(db,7,policy.validate({invoice:{view:false,delete:true}}));
assert(!policy.can(employee(),'invoice','delete'));
assert(!policy.can(employee(),'payments'));
assert.throws(()=>policy.validate({payments:{delete:1}}));
assert.throws(()=>policy.validate({unlisted:{view:true}}));
store.exec("UPDATE app_settings SET value='bad policy'");
assert(!policy.can(employee(),'invoice'));
assert(policy.mayDelete(db,policy.attach(db,{id:8,role:'manager'}),invoice));
store.close();
console.log('Legacy read-only, explicit denial, manager access, scoped deletion and payment dependencies passed.');
