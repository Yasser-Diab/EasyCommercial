const {randomUUID}=require('node:crypto');
const {parse,encode,fail,str,isAdmin,inScope,idOf}=require('../certificate-access.cjs');
const core=require('../project-operations/core.cjs'),window=require('../document-edit-window.cjs');
function initialize(db){db.exec(`
 CREATE TABLE IF NOT EXISTS ops_fabrication_standalone(id INTEGER PRIMARY KEY AUTOINCREMENT,reference TEXT NOT NULL UNIQUE,project_id INTEGER REFERENCES cert_projects(id) ON DELETE SET NULL,metadata TEXT NOT NULL,created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS ops_standalone_fabrication_jobs(order_id INTEGER PRIMARY KEY REFERENCES ops_fabrication_standalone(id) ON DELETE CASCADE,version INTEGER NOT NULL,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS ops_standalone_fabrication_revisions(id INTEGER PRIMARY KEY AUTOINCREMENT,order_id INTEGER NOT NULL REFERENCES ops_fabrication_standalone(id) ON DELETE CASCADE,revision INTEGER NOT NULL,data TEXT NOT NULL,created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(order_id,revision));
 CREATE TABLE IF NOT EXISTS ops_standalone_fabrication_tickets(code TEXT PRIMARY KEY,identity_key TEXT NOT NULL UNIQUE,order_id INTEGER NOT NULL REFERENCES ops_fabrication_standalone(id) ON DELETE CASCADE,revision INTEGER NOT NULL,opening_id TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS ops_retired_fabrication(id INTEGER PRIMARY KEY,reference TEXT NOT NULL,retired_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 `);
 // The retirement list is local to the requested database. Never touch work orders,
 // their job records or another company's standalone data. Keep archived ticket history.
 if(!db.dbPath||!process.env.LOCALAPPDATA)return;
 const fs=require('node:fs'),path=require('node:path');
 const file=path.join(process.env.LOCALAPPDATA,'EasyCommercial','Hendasa','retire.json');
 if(!fs.existsSync(file))return;
 let plan;
 try{plan=JSON.parse(fs.readFileSync(file,'utf8'));}catch{return;}
 if(typeof plan?.database!=='string'||path.resolve(plan.database).toLowerCase()!==path.resolve(db.dbPath).toLowerCase()||!Array.isArray(plan.records))return;
 for(const row of plan.records){
   if(!Number.isSafeInteger(row?.id)||!row.reference||!row.created_at)continue;
   db.run('INSERT OR IGNORE INTO ops_retired_fabrication(id,reference) SELECT id,reference FROM ops_fabrication_standalone WHERE id=? AND reference=? AND created_at=? AND project_id IS NULL',[row.id,row.reference,row.created_at]);
 }
}
const activeStandalone='SELECT * FROM ops_fabrication_standalone s WHERE NOT EXISTS (SELECT 1 FROM ops_retired_fabrication a WHERE a.id=s.id AND a.reference=s.reference)';
function permitted(access,record){return record.project_id?inScope(access,record.project_id):access.all_projects||record.created_by===access.user.id||isAdmin(access.user);}
function current(db,access,id){const record=db.get(activeStandalone+' AND s.id=?',[idOf(id)]);if(!record||!permitted(access,record))fail(404,'Manufacturing order not found');return {...record,standalone:true,metadata:parse(record.metadata,{})};}
function metadata(body={}){return {title:str(body.title,300),customer:str(body.customer,300),project:str(body.project,300)};}
function list(db,access,q){const needle=str(q,200).toLocaleLowerCase();return db.all(activeStandalone+' ORDER BY s.id DESC').filter(record=>permitted(access,record)).map(record=>({...record,...parse(record.metadata,{}),standalone:true})).filter(record=>[record.reference,record.title,record.customer,record.project].some(value=>String(value||'').toLocaleLowerCase().includes(needle))).slice(0,500);}
function create(db,access,body){return db.transaction(()=>{
 const projectId=body.project_id==null?null:idOf(body.project_id);
 if(body.project_id!=null&&(!projectId||!inScope(access,projectId)||!db.get('SELECT id FROM cert_projects WHERE id=?',[projectId])))fail(404,'Project not found');
 const values=metadata(body);if(!values.title)fail(400,'Enter a title for this manufacturing order');
 const reference='FAB-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+randomUUID().slice(0,8).toUpperCase();
 const id=db.run('INSERT INTO ops_fabrication_standalone(reference,project_id,metadata,created_by) VALUES(?,?,?,?)',[reference,projectId,encode(values),access.user.id]).lastInsertRowid;
 core.record(db,access.user,projectId,'standalone_fabrication_created',id,{reference});return {...current(db,access,id),...values};
 });}
function remove(db,access,record,body){return db.transaction(()=>{
 if(!access.capabilities.includes('ops_release'))fail(403,'Release permission is required to delete a manufacturing order');
 const saved=db.get('SELECT * FROM ops_standalone_fabrication_jobs WHERE order_id=?',[record.id]);
 if(Number(body.version)!==(saved?.version||0))fail(409,'This manufacturing draft changed. Reload it');
 if(!window.info(db,'standalone_fabrication',record.id,record.created_at).editable)fail(409,'The 24-hour deletion allowance has expired');
 window.revision(db,'standalone_fabrication_deleted',record.id,record.reference,{record,job:parse(saved?.data,{}),revisions:db.all('SELECT * FROM ops_standalone_fabrication_revisions WHERE order_id=?',[record.id])},null,access.user);
 db.run('DELETE FROM ops_fabrication_standalone WHERE id=?',[record.id]);
 core.record(db,access.user,record.project_id,'standalone_fabrication_deleted',record.id,{reference:record.reference});return {deleted:true};
 });}
module.exports={initialize,current,list,create,remove,metadata};
