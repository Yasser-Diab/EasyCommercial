const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const policy=require('../server/document-permissions.cjs');
const store=new DatabaseSync(':memory:');
const db=Object.fromEntries(['all','get','run'].map(method=>[method,(sql,args)=>store.prepare(sql)[method](...args)]));
store.exec([
  'CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)',
  'CREATE TABLE cert_access(user_id INTEGER,all_projects INTEGER,grants_json TEXT)',
  'CREATE TABLE cert_projects(id INTEGER,customer_id INTEGER,name TEXT,code TEXT,alternate_name TEXT,raw_json TEXT)',
  'CREATE TABLE cert_project_grants(user_id INTEGER,project_id INTEGER)',
  'CREATE TABLE work_items(document_id INTEGER,party_id INTEGER,party_role TEXT,project TEXT,collection_amount REAL,deleted_at TEXT)',
  'INSERT INTO cert_access VALUES (7,0,NULL)',
  "INSERT INTO cert_projects VALUES (10,21,'East','A','Eastern',NULL),(11,21,'West','B','Western','{\"name_history\":[\"Other\"]}')",
  'INSERT INTO cert_project_grants VALUES (7,10)'
].join(';'));
const employee=()=>policy.attach(db,{id:7,role:'user'});
const invoice={id:45,document_type:'invoice',party_id:21,party_role:'customer',project:'East'};
const old=employee();
const {tick}=require('../server/work-time.cjs');
const before=Date.parse('2026-12-31T21:59:30Z');
const first=tick(null,before,3600),next=tick(first,before+60000);
assert.equal(next.today,30);
assert.equal(next.total,3660);
assert.equal(tick(next,before+60000).total,3660);
assert.equal(tick(next,before+600000).total,3660);
const {summarize,outstanding}=require('../server/project-operations/delivery-summary.cjs');
const base={projectId:1,project:'Site',opening:true,openingKey:'linked:44',width:800,height:1000,unit:'Pcs'};
const frame={...base,sequence:'1',loading:'010',quantity:0,remaining:outstanding({frames:1,hinged:2},{frames:1},'en')};
const leaves={...base,sequence:'2',loading:'020',quantity:1,remaining:''};
const whole=summarize([leaves,frame],{area:'minimum'});
assert.equal(whole.items.length,1);
assert.equal(whole.totalArea,1);
assert.equal(whole.totals.get('Pcs'),1);
assert(!whole.columns.remaining);
assert.equal(summarize([frame]).items[0].remaining,'2 Hinged leaf');
assert(!summarize([frame],{show_remaining:false}).columns.remaining);
assert.equal(summarize([leaves,frame],{grouping:'order'}).items.length,2);
for(const type of Object.values(policy.commercial)){
  assert(policy.can(old,type));
  for(const action of ['create','edit','delete'])assert(!policy.can(old,type,action));
}
const {documentAction,permits}=require('../server/project-operations/document-actions.cjs');
const workflow=['ops_view','ops_edit','ops_load','ops_release','view','create'];
db.run('UPDATE cert_access SET grants_json=? WHERE user_id=7',[JSON.stringify(workflow)]);
assert(policy.can(employee(),'work','edit')&&policy.can(employee(),'delivery','create'));
assert(policy.can(employee(),'progress-certificates','create')&&!policy.can(employee(),'progress-certificates','edit'));
policy.save(db,7,{work:{view:true,delete:false}});
assert(policy.can(employee(),'work','create'),'Pre-matrix workflow preserved');
policy.save(db,7,policy.validate({work:{view:true,create:true},loading:{view:true,edit:true}}));
assert(!policy.can(employee(),'work','edit')&&!policy.can(employee(),'loading','create'));
for(const [kind,create,edit] of [
  ['work','/projects/:projectId/orders','/projects/:projectId/orders/:orderId/installation'],
  ['loading','/loading-orders','/loading-orders/:loadingId'],
  ['delivery','/loading-orders/:loadingId/shipments','/delivery-notes/:noteId'],
  ['inspections','/requests','/requests/:id']
]){
  for(const action of ['create','edit']){
    const access={capabilities:['ops_view','ops_release','ops_load'],document_permissions:policy.validate({[kind]:{view:true,[action]:true}})};
    for(const [verb,url] of [['post',create],['patch',edit]]){
      const expected=verb==='post'?'create':'edit';
      const resolved=documentAction(verb,url);
      assert.deepEqual(resolved,[kind,expected]);
      assert.equal(permits(access,'ops_edit',resolved),action===expected);
      assert(!permits(access,'ops_qc',resolved));
      assert(!permits(access,'ops_edit',null));
    }
  }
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
