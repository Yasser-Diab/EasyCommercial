const {parse,encode,str,fail}=require('../certificate-access.cjs');
function clean(db,rows){
 if(!Array.isArray(rows)||rows.length>40)fail(400,'Choose up to 40 signatories');
 const titles=require('../signature-directory.cjs').directory(db).titles||[];
 return rows.map(p=>({name:str(p.name,200),title:(()=>{const v=str(p.title,200);return titles.find(t=>[t.code,t.description,t.ar].some(x=>x&&x.toLocaleLowerCase()===v.toLocaleLowerCase()))?.code||v;})(),side:p.side==='client'?'client':'company'})).filter(p=>p.name||p.title);
}
function initialize(db){db.exec('CREATE TABLE IF NOT EXISTS ops_project_shipment_signatures(project_id INTEGER PRIMARY KEY REFERENCES cert_projects(id) ON DELETE CASCADE,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');}
function current(db,projectId){const saved=db.get('SELECT data FROM ops_project_shipment_signatures WHERE project_id=?',[projectId]);if(saved)return clean(db,parse(saved.data,[]));const details=parse(db.get('SELECT details FROM ops_projects WHERE project_id=?',[projectId])?.details,{});return clean(db,details.report_signatures?.delivery??details.report_signatures?.loading??require('../signature-directory.cjs').defaults(db,'loading'));}
function remember(db,projectId,rows){const list=clean(db,rows);db.run('INSERT INTO ops_project_shipment_signatures(project_id,data) VALUES(?,?) ON CONFLICT(project_id) DO UPDATE SET data=excluded.data,updated_at=CURRENT_TIMESTAMP',[projectId,encode(list)]);const project=db.get('SELECT details FROM ops_projects WHERE project_id=?',[projectId]);if(project){const details=parse(project.details,{});details.report_signatures={...details.report_signatures,loading:list,delivery:list};db.run('UPDATE ops_projects SET details=?,version=version+1 WHERE project_id=?',[encode(details),projectId]);}return list;}
module.exports={initialize,clean,current,remember};
