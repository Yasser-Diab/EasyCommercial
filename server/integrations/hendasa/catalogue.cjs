'use strict';
const {fail}=require('../../certificate-access.cjs');
const kinds=['profile','recipe','set','accessory','glass'];
const validId=id=>typeof id==='string'&&/^[\w.-]{1,500}$/.test(id);
function validate(r){
 if(!r||!kinds.includes(r.kind)||!validId(r.id)||typeof r.active!=='boolean'||!Number.isSafeInteger(r.revision)||r.revision<1)
   throw Error('Invalid HD material');
 if(!r.active)return;
 if(typeof r.name!=='string'||['code','system','role'].some(k=>r[k]!=null&&typeof r[k]!=='string')||
   r.aliases!=null&&(!Array.isArray(r.aliases)||r.aliases.some(a=>typeof a!=='string')))throw Error('Invalid HD label');
 const s=r.spec;
 if(r.kind==='recipe'&&(!Array.isArray(s?.layers)||!s.layers.length||s.layers.some(layer=>!validId(layer?.glass))))throw Error('Invalid glass recipe');
 if(r.kind==='set'&&(!s||!Array.isArray(s.accessories)||!Array.isArray(s.ecSystems)||
   ![s.frame,s.leaf,s.recipe,...s.accessories,...Object.values(s.slotBindings||{}).map(v=>v?.id)].every(validId)))
   throw Error('Invalid HD set');
}
function merge(db,project,delta){
 const prior=db.get('SELECT library_cursor FROM hd_projects WHERE project=? AND enabled=1',[project]);
 if(!prior||!Array.isArray(delta?.items)||delta.items.length>500||!Number.isSafeInteger(delta.cursor)||
   delta.cursor<prior.library_cursor||delta.items.length&&delta.cursor===prior.library_cursor)throw Error('Invalid HD catalogue cursor');
 if(!delta.items.length&&delta.cursor===prior.library_cursor)return;
 const incoming=new Map();
 for(const item of delta.items){
   validate(item);
   const old=incoming.get(item.id);
   if(old&&(old.kind!==item.kind||item.revision<=old.revision))throw Error('Conflicting HD revisions');
   incoming.set(item.id,item);
 }
 // Use a single JSON insert per page. Avoid 15,000 separate SQL.js saves.
 const page=JSON.stringify([...incoming.values()]);
 const conflict=db.get("SELECT 1 FROM json_each(?) j CROSS JOIN hd_catalogue c ON c.project=? AND c.id=json_extract(j.value,'$.id') "+
   "WHERE c.kind<>json_extract(j.value,'$.kind') OR c.revision>json_extract(j.value,'$.revision') OR "+
   "(c.revision=json_extract(j.value,'$.revision') AND c.data<>j.value) LIMIT 1",[page,project]);
 if(conflict)throw Error('Conflicting HD material revision');
 db.run("INSERT OR REPLACE INTO hd_catalogue(project,id,kind,revision,active,data) "+
   "SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.kind'),json_extract(value,'$.revision'),json_extract(value,'$.active'),value FROM json_each(?)",[project,page]);
 db.run('UPDATE hd_projects SET library_cursor=? WHERE project=?',[delta.cursor,project]);
}
async function systems(call,p){
 const result=await call('catalog/systems?project='+p);
 if(!Number.isSafeInteger(result?.catalogRevision)||!Array.isArray(result.systems)||result.systems.some(s=>!validId(s.id)||typeof s.name!=='string'||typeof s.family!=='string'||!Array.isArray(s.descriptions)||s.descriptions.some(d=>typeof d!=='string')))
   throw Error('Invalid HD worksheet list');
 return result;
}
async function pull(db,c,call){
 const p=c.project;
 const data=await systems(call,p);
 const previous=db.get('SELECT revision,data,complete FROM hd_systems WHERE project=?',[p]);
 const pages=[];
 let after=c.library_cursor,done=false;
 for(let i=0;i<48;i++){
   const d=await call('library?project='+p+'&after='+after);
   if(!Array.isArray(d?.items)||!Number.isSafeInteger(d.cursor)||d.cursor<after||d.items.length&&d.cursor===after)throw Error('Invalid HD page');
   if(d.cursor!==after)pages.push(d);
   after=d.cursor;
   if(d.items.length<500){done=true;break;}
 }
 const serialized=JSON.stringify(data.systems);
 if(pages.length||previous?.revision!==data.catalogRevision||previous?.data!==serialized||!previous?.complete)
   db.transaction(()=>{
     if(db.get('SELECT library_cursor FROM hd_projects WHERE project=?',[p])?.library_cursor!==c.library_cursor)throw Error('HD cursor changed');
     for(const d of pages)merge(db,p,d);
     db.run('INSERT OR REPLACE INTO hd_systems VALUES(?,?,?,?)',[p,data.catalogRevision,serialized,Number(done)]);
   });
 return done;
}
function index(db,p,selected){
 const items=new Map(),system=db.get('SELECT * FROM hd_systems WHERE project=?',[p]);
 const counts=Object.fromEntries(db.all('SELECT kind,count(*) n FROM hd_catalogue WHERE project=? AND active=1 GROUP BY kind',[p]).map(r=>[r.kind,r.n]));
 for(const row of db.all("SELECT data FROM hd_catalogue WHERE project=? AND active=1 AND kind='set' ORDER BY id",[p])){
   const material=JSON.parse(row.data);items.set(material.id,material);
 }
 const add=id=>{
   if(!id||items.has(id))return items.get(id);
   const r=db.get('SELECT data FROM hd_catalogue WHERE project=? AND id=? AND active=1',[p,id]);
   if(r)items.set(id,JSON.parse(r.data));
   return items.get(id);
 };
 const s=items.get(selected)?.spec;
 if(s){
   for(const id of [s.frame,s.leaf,...s.accessories,...Object.values(s.slotBindings||{}).map(x=>x.id)])add(id);
   for(const layer of add(s.recipe)?.spec?.layers||[])add(layer.glass);
 }
 return {items:[...items.values()],counts,systems:JSON.parse(system?.data||'[]'),catalogRevision:system?.revision,complete:!!system?.complete};
}
function search(db,p,query){
 const q=String(query.q||'').trim().slice(0,150),kind=query.kind,role=query.role;
 const params=[p],filters=['project=?','active=1'];
 if(kind){
   if(!kinds.includes(kind))fail(400,'Unknown material kind');
   if(kind==='glass')filters.push("kind IN ('glass','recipe')");else {filters.push('kind=?');params.push(kind);}
 }
 if(query.family){
   if(!['hinged','sliding'].includes(query.family))fail(400,'Unknown profile family');
   filters.push(query.shared==='1'?"COALESCE(json_extract(data,'$.spec.family'),'shared') IN (?,'shared')":"json_extract(data,'$.spec.family')=?");params.push(query.family);
 }
 if(query.system){filters.push("json_extract(data,'$.system')=?");params.push(String(query.system));}
 if(role==='fixed')filters.push("json_extract(data,'$.role') IN ('frame','fixed','divider')");
 else if(role){filters.push("json_extract(data,'$.role')=?");params.push(String(role));}
 const code="lower(coalesce(json_extract(data,'$.code'),''))";
 if(q){
   filters.push("instr(lower(coalesce(json_extract(data,'$.code'),'')||' '||json_extract(data,'$.name')||' '||coalesce(json_extract(data,'$.system'),'')||' '||coalesce(json_extract(data,'$.aliases'),'')),lower(?))>0");
   params.push(q);
 }
 return db.all('SELECT data FROM hd_catalogue WHERE '+filters.join(' AND ')+' ORDER BY ('+code+'=lower(?)) DESC, (instr('+code+',lower(?))=1) DESC, kind,id LIMIT 80',[...params,q,q]).map(r=>JSON.parse(r.data));
}
module.exports={pull,index,search,systems,merge,kinds};
