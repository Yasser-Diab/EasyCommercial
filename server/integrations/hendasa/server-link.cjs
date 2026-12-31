'use strict';
const fs=require('node:fs'),path=require('node:path');
const transport=require('./transport.cjs');
const location=()=>path.join(process.env.LOCALAPPDATA||'.','EasyCommercial','Hendasa','projects.json');
const pathKey=p=>path.resolve(p).toLowerCase();

// First run on the enrolled Windows server only. A restored copy, test server
// or second company must not inherit enrolment merely by sharing a project ID.
function matches(db,row){
 const project=db.get('SELECT name,code,customer_id FROM cert_projects WHERE id=?',[row.id]);
 return !!project&&project.code===row.code&&project.name===row.name&&project.customer_id===row.customerId;
}
function authorized(db,p,origin){
 if(db.cloudRuntime)return db.hd?.matches(p,origin)===true;
 if(!db.dbPath||!fs.existsSync(location()))return false;
 try{
   const cfg=JSON.parse(fs.readFileSync(location(),'utf8'));
   const row=cfg.projects.find(r=>r.id===Number(p));
   return !!row&&cfg.target===transport.target&&cfg.origin===origin&&
     pathKey(cfg.database)===pathKey(db.dbPath)&&matches(db,row);
 }catch{return false;}
}
async function enroll(db){
 if(!transport.available()||!fs.existsSync(location())||!db.dbPath)return;
 const cfg=JSON.parse(fs.readFileSync(location(),'utf8'));
 if(cfg.target!==transport.target||pathKey(cfg.database)!==pathKey(db.dbPath))return;
 for(const row of cfg.projects){
   if(db.get('SELECT 1 FROM hd_projects WHERE project=?',[row.id]))continue;
   const identity=await transport.identity();
   if(identity.id!==cfg.origin)continue;
   db.transaction(()=>{
     if(matches(db,row))
       db.run('INSERT OR IGNORE INTO hd_projects(project,origin,enabled) VALUES(?,?,1)',[row.id,identity.id]);
   });
 }
}
module.exports={enroll,location,authorized};
