import {drawingDocument} from './drawings.mjs';
import {applyFrameCuts,cuttingDefault,saveCuttingDefault,freezeCuttingDefault} from './cutting-allowances.mjs';
import {orderReview,reviewRows,reviewFingerprint} from './review.mjs';
import {dimensionalRecipe} from './domain/dimensional-rules.mjs';
import {presentSystemNames,systemCollection,catalogueSystemName} from './profile-names.mjs';
import {cleanLeafOperation} from './domain/leaf-operation.mjs';
import {chooseWorkshopDetail} from './domain/workshop-flow.mjs';
import fs from 'node:fs';
import {validateDesign,evaluateDesign,designConfigurationSignature,designFromRow} from './domain/composition.mjs';
import {applyMaterials} from './materials.mjs';
import {configureProfiles,configurationSignature,featuresFor,profileFor,connectionAllows,componentRoles} from './domain/profile-links.mjs';
import {extraDocument,documentCss,ticketBatches} from './documents.mjs';
import {labelDocument} from './labels.mjs';
import {assemblySummary,accessoryAppendix} from './assembly-summary.mjs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {normalizeOpening} from './domain/openings.mjs';
import {guidedParts,resolveSelection,selectFamilies} from './domain/configuration.mjs';
import {dependentSelection} from './domain/selection-defaults.mjs';
import {evaluateOpening,recipeHeader,validateRecipe} from './domain/orders.mjs';
import {familyName,partGroup,unitName} from './domain/locale.mjs';
import {volcanoAccessories} from './domain/volcano-config.mjs';
import {jumboAccessories} from './domain/jumbo-accessories.mjs';
import {tangoAccessories} from './domain/tango-accessories.mjs';
import {approvedCatalogue,canonicalSystem,workshopSystems,workshopProfiles,systemKind,publicComponent,englishBrief,roleNames} from './profile-library.mjs';
import {presetHeader,workshopDefaults,workshopRecipe,profileDeductionRecipes} from './workshop-presets.mjs';
const require=createRequire(import.meta.url);
const {parse,encode,fail,str,isAdmin}=require('../certificate-access.cjs');
const profileDeletion=require('./profile-deletion.cjs');
const core=require('../project-operations/core.cjs'),production=require('../project-operations/production.cjs');
const window=require('../document-edit-window.cjs');
export const getCuttingDefault=(db,q)=>{const p=profileFor(activeProfiles(db),canonicalSystem(q.system),q.frame);return p?cuttingDefault(db,p.system,p.code,q.method):null;};
export const rememberCuttingDefault=(db,body,user)=>saveCuttingDefault(db,{...body,system:canonicalSystem(body.system)},user,activeProfiles(db));
const jobsTable=current=>current.standalone?'ops_standalone_fabrication_jobs':'ops_fabrication_jobs';
const revisionsTable=current=>current.standalone?'ops_standalone_fabrication_revisions':'ops_fabrication_revisions';
const lockKind=current=>current.standalone?'standalone_fabrication':'fabrication';
const orderSnapshot=(db,current)=>current.standalone?{reference:current.reference,items:[],standalone:true}:production.orderDetails(db,current);
const baseline=JSON.parse(fs.readFileSync(new URL('./data/catalogue.json',import.meta.url),'utf8'));
const approvedSystems=new Set(workshopSystems.map(s=>s.name));
const basename=s=>String(s||'').split(/[\\/]/).at(-1).split('?')[0].toLowerCase();
const approvedFiles=new Map(approvedCatalogue.sources.flatMap(s=>[s.file,...(s.duplicates||[]),...(s.calculation_aliases||[])].map(file=>[basename(file),s])));
const calculationSystem=r=>{const name=canonicalSystem(r.system);if(approvedSystems.has(name))return name;const source=approvedFiles.get(basename(r.src));return source?.systems.length===1?source.systems[0]:name;};
const recipes=baseline.recipes.map(r=>({...r,system:calculationSystem(r)})).filter(r=>approvedSystems.has(r.system)&&
  (r.st==='Workshop formula'&&/\.xls[mx]?$/i.test(r.src)||approvedFiles.has(basename(r.src))))
 .map(recipe=>({...recipe,system:canonicalSystem(recipe.system),version:1}));
const headers=recipes.map(recipeHeader),byId=new Map(recipes.map(recipe=>[recipe.id,recipe]));
const profiles=workshopProfiles;
const accessories=[...baseline.accessories.map((p,index)=>({id:'accessory-'+index,type:'Accessory',system:familyName(p[1]),code:p[2],label:p[3],ar:p[13],compatible:p[4],source:p[9],locator:p[10],unit:p[8]})),...[...volcanoAccessories,...jumboAccessories,...tangoAccessories].map((p,index)=>({id:'hardware-'+index,type:'Accessory',system:familyName(p.system),code:p.code,label:p.en||p.name,ar:p.ar||p.nameAr,source:p.source,locator:p.locator,unit:p.unit||'pcs'}))];
const presets=recipes.filter(r=>/^Workshop (formula|profile deduction)$/.test(r.st)).map(r=>({...presetHeader(r),defaults:workshopDefaults(r,{})}));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const input=fn=>{try{return fn();}catch(error){if(!error.status)error.status=400;throw error;}};
const number=value=>value==null||value===''?null:Number(value);
const rules=db=>db.all('SELECT * FROM ops_fabrication_rules ORDER BY id DESC').map(row=>({...parse(row.data,{}),id:row.id,version:row.version}));
const catalogueFingerprint=p=>p?hash({system:p.system,code:p.code,sources:[...new Set(p.evidence.map(e=>e.sha256))].sort()}):'';
const customComponents=db=>db.all('SELECT * FROM ops_fabrication_components ORDER BY id DESC').map(row=>({...parse(row.data,{}),id:'custom-'+row.id,record_id:row.id,version:row.version})).filter(p=>p.type!=='Profile'||p.user_entered===true||p.catalogue_revision===2&&[catalogueProfile(p.system,p.code),approvedCatalogue.profiles.find(a=>a.system===canonicalSystem(p.system)&&profileDeletion.codeKey(a.code)===profileDeletion.codeKey(p.code))].some(a=>p.catalogue_fingerprint===catalogueFingerprint(a)));
const catalogueProfile=(system,code)=>profileFor(profiles,canonicalSystem(system),code);
function activeProfiles(db,includePending=false){
 const deleted=profileDeletion.deletedKeys(db),overrides=customComponents(db).filter(p=>p.type==='Profile');
 return [...profiles,...overrides.filter(p=>p.user_entered&&!catalogueProfile(p.system,p.code))].filter(p=>![p.code,...(p.aliases||[])].some(code=>deleted.has(profileDeletion.profileKey(p.system,code)))).map(p=>{
  const custom=overrides.find(c=>c.system===p.system&&[p.code,...(p.aliases||[])].some(code=>profileDeletion.codeKey(c.code)===profileDeletion.codeKey(code)));
  if(!custom)return p;
  const properties={...p.properties,...custom.properties};
  delete properties.weight_per_meter;
  if(p.property_sources?.weight_per_meter?.kind==='catalogue')properties.weight_per_meter=p.properties.weight_per_meter;
  else if(custom.property_sources?.weight_per_meter?.kind==='catalogue')properties.weight_per_meter=custom.properties.weight_per_meter;
  return {...p,...custom,label:p.label,ar:custom.ar||p.ar,catalogue_name:p.catalogue_name,catalogue_code:p.catalogue_code,brief_ar:custom.ar||p.brief_ar,brief_en:p.brief_en,properties,property_sources:{...custom.property_sources,...p.property_sources},code:p.code,system:p.system,evidence:p.evidence,source:p.source,locator:p.locator,image:p.image,catalogue_only:true};
 }).filter(p=>includePending||p.code_verified);
}
function activeGuidedParts(active){
 const present=new Set(active.flatMap(p=>[p.code,...(p.aliases||[])].map(code=>profileDeletion.profileKey(p.system,code)))),result={};
 for(const [system,family] of Object.entries(guidedParts))if(approvedSystems.has(canonicalSystem(system))&&approvedFiles.has(basename(family.source))){
  result[canonicalSystem(system)]=Object.fromEntries(Object.entries(family).map(([key,value])=>[key,Array.isArray(value)?value.filter(p=>!p.code||present.has(profileDeletion.profileKey(canonicalSystem(system),p.code))).map(p=>{const item=profileFor(active,canonicalSystem(system),p.code);return item?{...p,...(item.features?.integrated_bar!=null?{integrated:item.features.integrated_bar}:{}),features:item.features,compatible_roles:item.compatible_roles,compatible_codes:item.compatible_codes,code:item.code,...(p.frames?{frames:p.frames.map(code=>profileFor(active,canonicalSystem(system),code)?.code||code)}:{}),...(p.plain?{plain:profileFor(active,canonicalSystem(system),p.plain)?.code||p.plain}:{}),en:item.label,ar:item.ar,source:item.source,locator:item.locator}:p;}):value]));
 }
 return result;
}
function stockSnapshot(db){
 const settings=Object.fromEntries(db.all('SELECT * FROM ops_fabrication_systems').map(row=>[row.system,parse(row.data,{}).stock||{}]));
 for(const profile of activeProfiles(db)){const length=Number(profile.properties?.stock_length_mm);if(!(length>0))continue;const system=settings[profile.system]||={};system.profiles||={};system.profiles[profile.code]={stock:length,...system.profiles[profile.code]};}
 return settings;
}
function learnComponent(db,data){
  const category_id=({Accessory:'accessories',Glazing:'glass'})[data.type];
  if(!category_id||!data.code||!data.label)return;
  const identity='code:'+String(data.code).normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
  // Do not overwrite supplier descriptions or custom fields already managed in
  // the company library. New fabrication components are available there too.
  if(db.get('SELECT id FROM company_library_items WHERE category_id=? AND identity_key=?',[category_id,identity]))return;
  require('../company-library.cjs').saveItem(db,{category_id,label:data.label,code:data.code},{learn:true});
  db.run("UPDATE company_library_items SET data=json_set(data,'$.system',?,'$.role',?,'$.source',?) WHERE category_id=? AND identity_key=?",[data.system||'',data.role||'',data.source||'',category_id,identity]);
}
export function library(db,query={},user=null){
  const candidates=activeProfiles(db,true),active=candidates.filter(p=>p.code_verified);
  const custom=customComponents(db),storedRules=rules(db);
  const definitions=query.mode?db.all('SELECT * FROM ops_fabrication_systems').map(row=>({...parse(row.data,{}),system:row.system,version:row.version})):[];
  if(query.mode==='meta'){
  const families=selectFamilies([...candidates,...definitions.filter(d=>approvedSystems.has(canonicalSystem(d.system)))]).map(f=>({...f,name:canonicalSystem(f.name),kind:systemKind(f.name,f.categories[0]),manufacturer:workshopSystems.find(s=>s.name===canonicalSystem(f.name))?.manufacturer}));
  const unique=[...new Map(families.map(f=>[f.name,f])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  return {families:unique.map(f=>({...f,catalogue_name:catalogueSystemName(f.name),collection:systemCollection(f.name)})),profile_rules:active.filter(p=>p.role_verified||p.features&&Object.keys(p.features).length||p.compatible_roles?.length).map(({system,code,aliases,role,roles,features,compatible_roles,compatible_codes,compatible_links,role_verified,label,ar,catalogue_name,catalogue_code,brief_ar,brief_en,properties,property_sources,calculation,accessory_rules,fit_rules})=>({system,code,aliases,role,roles,features,compatible_roles,compatible_codes,compatible_links,role_verified,label,ar,catalogue_name,catalogue_code,brief_ar,brief_en,properties,property_sources,calculation,accessory_rules,fit_rules})),guidedParts:activeGuidedParts(active),workshop_presets:presets.map(p=>{const rule=storedRules.find(r=>r.scope==='system_preset'&&r.preset_id===p.id);return {...p,defaults:{...p.defaults,preset_version:rule?.version||0}};}),recipes:headers.map(({id,system,desc,configuration,st})=>({id,system,desc,configuration,source_kind:st})),rules:storedRules,profile_count:active.length,can_delete_profiles:isAdmin(user),catalogue_summary:{files:approvedCatalogue.sources.length,pages:approvedCatalogue.sources.reduce((n,s)=>n+s.pages,0),codes_pending:candidates.filter(p=>!p.code_verified).length,unassigned:active.filter(p=>!p.role_verified).length}};}
  const q=str(query.q,200).toLocaleLowerCase(),system=canonicalSystem(str(query.system,200)),role=str(query.role,40),type=str(query.type,40);
  if(query.mode==='system'){
    const source=workshopSystems.find(s=>s.name===system),saved=definitions.find(d=>d.system===system)||{};
    return {...saved,system,kind:source?.kind||systemKind(system),ar:saved.ar||source?.ar||system,stock:saved.stock||{stock:6000,kerf:3,endTrim:0,reuse:250},presets:presets.filter(p=>p.system===system).map(p=>{const rule=storedRules.find(r=>r.scope==='system_preset'&&r.preset_id===p.id);return {...p,version:rule?.version||0,lines:(rule?.recipe||byId.get(p.id)).items.map((item,index)=>({id:String(index),type:item[0],label:item[1],ar:item[16]||publicComponent({label:item[1],role:partGroup({type:item[0],name:item[1],group:item[15]})},'ar').label,code:item[2],first:item[3],second:item[4],quantity:item[5]}))};}),deductions:null};
  }
  const company=db.all("SELECT * FROM company_library_items WHERE archived=0 AND category_id IN ('accessories','glass','aluminum','steel')").map(p=>({id:'company-'+p.id,type:p.category_id==='accessories'?'Accessory':p.category_id==='glass'?'Glazing':'Profile',role:p.category_id==='accessories'?'accessory':'other',...parse(p.data,{}),label:p.label,code:p.code}));
  const linked=storedRules.flatMap(rule=>rule.recipe.items.filter(part=>part[2]).map((part,index)=>({id:'rule-'+rule.id+'-'+index,type:part[0],system:rule.system,role:partGroup({type:part[0],name:part[1],group:part[15]}),code:part[2],label:part[1],ar:part[16],source:part[7]||rule.recipe.src,locator:part[8]||rule.recipe.loc,compatible:part[14],unit:part[11]})));
  const deduped=new Map();
  for(const p of [...(query.pending==='1'?candidates.filter(p=>!p.code_verified):active),...custom.filter(p=>p.type!=='Profile'),...linked.filter(p=>p.type!=='Profile'),...accessories,...company.filter(p=>p.type!=='Profile')]){
    const item={...p,system:canonicalSystem(p.system)},key=[item.system,item.type,item.code].join('|').toUpperCase();
    if(!deduped.has(key))deduped.set(key,item);
  }
  const all=[...deduped.values()].filter(p=>(!system||p.system===system||query.include_compatible==='1'&&p.compatible_systems?.includes(system))&&(!role||p.role===role||p.roles?.includes(role))&&(!type||p.type===type)&&(query.references==='1'||!p.reference)&&(!q||[p.label,p.ar,p.code,...(p.aliases||[]),p.system,p.role].join(' ').toLocaleLowerCase().includes(q)||/^[a-z0-9 ._/-]+$/i.test(q)&&[p.code,...(p.aliases||[])].some(code=>code.toLocaleLowerCase().replace(/[. _-]/g,'').includes(q.replace(/[. _-]/g,''))))).sort((a,b)=>String(a.code).localeCompare(String(b.code),undefined,{numeric:true}));
  const offset=Math.max(0,Number(query.offset)||0),limit=Math.min(150,Math.max(1,Number(query.limit)||60));
  return {total:all.length,offset,pending_total:candidates.filter(p=>!p.code_verified&&(!system||p.system===system)).length,items:all.slice(offset,offset+limit).map(p=>publicComponent(p,query.locale))};
}
function deletionProfile(db,body,user){
 if(!isAdmin(user))fail(403,'Only active managers and admins may delete profiles');
 const profile=profileFor(activeProfiles(db,true),canonicalSystem(body.system),body.code);
 if(!profile)fail(404,'Profile not found in the active catalogue library');
 return profile;
}
export function reviewProfileDeletion(db,body,user){return profileDeletion.review(db,user,deletionProfile(db,body,user));}
export function deleteProfile(db,body,user){return profileDeletion.remove(db,user,deletionProfile(db,body,user),body);}
export function saveSystem(db,body,user){return db.transaction(()=>{
 const system=canonicalSystem(str(body.system,200));if(!system)fail(400,'Enter the profile system name');
 const catalogueSystem=workshopSystems.find(s=>s.name===system);
 if(catalogueSystem&&body.kind!==catalogueSystem.kind)fail(400,'The operating family is defined by the catalogue');
 const old=db.get('SELECT * FROM ops_fabrication_systems WHERE system=?',[system]);if(Number(body.version||0)!==(old?.version||0))fail(409,'The system changed. Reload it');
 const stock=body.stock||{};for(const [key,min,max] of [['stock',100,100000],['kerf',0,100],['endTrim',0,10000],['reuse',0,100000]])if(stock[key]!=null&&(!Number.isFinite(Number(stock[key]))||Number(stock[key])<min||Number(stock[key])>max))fail(400,'Enter valid stock and saw settings');
 const value={ar:str(body.ar,200),kind:['sliding','hinged','folding','facade','other'].includes(body.kind)?body.kind:'other',stock};
 const version=(old?.version||0)+1;db.run('INSERT INTO ops_fabrication_systems(system,version,data) VALUES(?,?,?) ON CONFLICT(system) DO UPDATE SET version=excluded.version,data=excluded.data',[system,version,encode(value)]);core.record(db,user,null,'fabrication_system_saved',null,{system,version});return {...value,system,version};
});}
export function savePreset(db,body,user){return db.transaction(()=>{
 const original=byId.get(str(body.preset_id,100));if(!original||!/^Workshop /.test(original.st))fail(404,'Workshop detail not found');
 const old=rules(db).find(r=>r.scope==='system_preset'&&r.preset_id===original.id);
 if(Number(body.version||0)!==(old?.version||0))fail(409,'The calculation defaults changed. Reload the system');
 if(!Array.isArray(body.lines)||body.lines.length!==original.items.length)fail(400,'Keep the workshop component rows; use advanced opening rules to add components');
 const recipe=input(()=>validateRecipe({...original,items:original.items.map((part,index)=>{const line=body.lines[index];return part.map((v,i)=>({2:str(line.code,120),3:str(line.first,500),4:str(line.second,500),5:str(line.quantity,100)})[i]??v);})}));
 const data={scope:'system_preset',system:canonicalSystem(original.system),preset_id:original.id,name:original.desc,recipe};
 if(old)db.run('UPDATE ops_fabrication_rules SET data=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[encode(data),old.id]);else db.run('INSERT INTO ops_fabrication_rules(data) VALUES(?)',[encode(data)]);
 core.record(db,user,null,'fabrication_preset_saved',old?.id||null,{preset_id:original.id});return {saved:true};
});}
export function saveComponent(db,body,user,inBatch=false){const write=()=>{
  const calculation={};for(const key of ['sash_width_deduction_mm','sash_height_deduction_mm','glass_width_deduction_mm','glass_height_deduction_mm','joint_allowance_mm','glass_bite_mm','glass_clearance_mm','minimum_glazing_mm','maximum_glazing_mm','screen_width_deduction_mm','screen_height_deduction_mm','sash_overlap_mm','meeting_overlap_mm','sliding_vertical_clearance_mm','glass_edge_deduction_mm','sash_width_adjustment_mm','sash_height_adjustment_mm','glass_width_adjustment_mm','glass_height_adjustment_mm','fixed_glass_edge_deduction_mm'])if(body.calculation?.[key]!=null&&body.calculation[key]!==''){const n=Number(body.calculation[key]);if(!Number.isFinite(n)||Math.abs(n)>10000)fail(400,'Enter valid calculation dimensions in mm');calculation[key]=n;}
  const data={type:['Profile','Accessory','Glazing'].includes(body.type)?body.type:'Profile',system:canonicalSystem(str(body.system,200)),code:str(body.code,120),label:str(body.label_en||body.label,300),ar:str(body.ar||body.label_ar,300),role:str(body.role,40),compatible:str(body.compatible,500),unit:str(body.unit,40)||'pcs',source:str(body.source,1000)||'Company library',locator:str(body.locator,500),image:/^[a-f0-9]{64}\.png$/.test(body.image||'')?body.image:'',properties:body.properties||{},compatible_roles:Array.isArray(body.compatible_roles)?[...new Set(body.compatible_roles)]:[],compatible_codes:Array.isArray(body.compatible_codes)?[...new Set(body.compatible_codes.map(c=>str(c,120)).filter(Boolean))]:str(body.compatible,500).split(/[,;\n]/).map(c=>c.trim()).filter(Boolean),features:Object.fromEntries(['integrated_bar','requires_bead','requires_blade','screen_track'].filter(k=>typeof body.features?.[k]==='boolean').map(k=>[k,body.features[k]]))};
  data.calculation=calculation;data.accessory_rules=require('../material-library.cjs').accessoryRules(db,body.accessory_rules);
  const connectionProfiles=data.type==='Profile'?activeProfiles(db):[];
  data.fit_rules=(Array.isArray(body.fit_rules)?body.fit_rules:[]).slice(0,100).map(rule=>{
   if(!profileFor(connectionProfiles,data.system,rule.frame)||!['hinged','sliding','tilt','pivot'].includes(rule.mechanism)||!Number.isInteger(Number(rule.leaves))||Number(rule.leaves)<1||Number(rule.leaves)>20)fail(400,'Choose a valid frame, operation and leaf count for each fit rule');
   const values={},fitKeys=['sash_width_deduction_mm','sash_height_deduction_mm','glass_width_deduction_mm','glass_height_deduction_mm'],adjustmentKeys=['sash_width_adjustment_mm','sash_height_adjustment_mm','glass_width_adjustment_mm','glass_height_adjustment_mm'];for(const k of (adjustmentKeys.some(k=>rule.calculation?.[k]!=null)?adjustmentKeys:fitKeys)){const n=Number(rule.calculation?.[k]);if(rule.calculation?.[k]==null||!Number.isFinite(n)||Math.abs(n)>10000)fail(400,'Enter all four dimensional fit deductions');values[k]=n;}
   return {frame:str(rule.frame,120),mechanism:rule.mechanism,leaf_operation:str(rule.leaf_operation,40),tilt_mechanism:str(rule.tilt_mechanism,40),leaves:Number(rule.leaves),bead:str(rule.bead,120),calculation:values};
  });
  for(const [key,v] of Object.entries(data.properties)){if(!['section_height_mm','effective_face_mm','depth_mm','wall_thickness_mm','price_per_kilo','price_per_meter','flange_mm','tracks','stock_length_mm','thickness_cm','flange_cm','weight_per_meter'].includes(key))delete data.properties[key];else if(v!==''&&v!=null&&(!Number.isFinite(Number(v))||Number(v)<0||Number(v)>1e8))fail(400,'Enter valid profile properties');}
  if(data.properties.stock_length_mm!=null&&data.properties.stock_length_mm!==''&&(Number(data.properties.stock_length_mm)<100||Number(data.properties.stock_length_mm)>100000))fail(400,'Stock length must be between 100 and 100,000 mm');
  if(data.compatible_roles.some(role=>!componentRoles.includes(role))||data.compatible_codes.length>200)fail(400,'Choose valid connected component types');
  if(data.type==='Profile'&&data.compatible_codes.some(code=>!profileFor(connectionProfiles,data.system,code)))fail(400,'Choose connected profiles from this system catalogue');
  
  data.compatible_links=Object.fromEntries(data.compatible_roles.map(role=>[role,Array.isArray(body.compatible_links?.[role])?body.compatible_links[role].map(code=>str(code,120)).filter(code=>data.compatible_codes.includes(code)):data.compatible_codes.filter(code=>{const p=profileFor(connectionProfiles,data.system,code);return p?.role===role||p?.roles?.includes(role);})]));
  data.compatible=data.compatible_codes.join(', ');
  if(data.role!=='frame'){delete data.features.integrated_bar;delete data.features.screen_track;}if(!['leaf','fixed','screen'].includes(data.role))delete data.features.requires_bead;if(data.role!=='leaf')delete data.features.requires_blade;
  if(data.type==='Profile'){
   const existing=profileFor(activeProfiles(db,true),data.system,data.code);
   let p=catalogueProfile(data.system,data.code);
   if(!p){
    if(existing?.user_entered)p=existing;
    else if(body.user_entered===true&&body.catalogue_code_confirmed===true)p={...data,user_entered:true,properties:{},property_sources:{},evidence:[],code_verified:true,role_verified:true,catalogue_code:data.code,catalogue_name:data.label};
    else fail(400,'Check the printed catalogue code and confirm the catalogue row before adding a profile');
   }
   const reviewed=existing;
   if(p.properties?.weight_per_meter==null&&reviewed?.property_sources?.weight_per_meter?.kind==='catalogue')p={...p,properties:{...p.properties,weight_per_meter:reviewed.properties.weight_per_meter},property_sources:{...p.property_sources,weight_per_meter:reviewed.property_sources.weight_per_meter}};
   if(body.properties?.weight_per_meter!=null&&body.properties.weight_per_meter!==''&&Number(body.properties.weight_per_meter)!==Number(p.properties?.weight_per_meter)){if(p.properties?.weight_per_meter!=null||body.catalogue_weight_confirmed!==true)fail(400,'Profile weights must follow the catalogue');p={...p,properties:{...p.properties,weight_per_meter:Number(body.properties.weight_per_meter)},property_sources:{...p.property_sources,weight_per_meter:{kind:'catalogue',method:'user-confirmed',source:body.source||p.source}}};}
   data.property_sources=p.property_sources||{};
   delete data.properties.weight_per_meter;if(p.property_sources?.weight_per_meter?.kind==='catalogue')data.properties.weight_per_meter=p.properties.weight_per_meter;
   if(!p.code_verified&&!reviewed?.code_verified&&body.catalogue_code_confirmed!==true)fail(400,'Check the exact printed code against the catalogue page before adding it to manufacturing choices');
   if(profileDeletion.deletedKeys(db).has(profileDeletion.profileKey(p.system,p.code)))fail(409,'This profile was deleted from the library');
   if(!['frame','leaf','screen','blade','trim','bead','middle','fixed','subframe','other'].includes(data.role))fail(400,'Choose a valid profile role');
   Object.assign(data,{user_entered:!!p.user_entered,aliases:p.aliases||[],code:p.code,code_verified:true,label:p.role_verified?p.label:englishBrief(roleNames[data.role]||'',data.role),ar:data.role!==p.role&&data.ar===p.ar?roleNames[data.role]:data.ar,catalogue_name:p.label,roles:p.role_use_note?[...new Set([...(p.roles||[]),data.role])]:[data.role],source:p.source,locator:p.locator,image:p.image,catalogue_revision:2,catalogue_fingerprint:catalogueFingerprint(p),evidence:p.evidence,role_verified:data.role!=='other'});
  }
  if(!data.code||!data.label||!data.system||!data.source)fail(400,'Enter the system, supplier code, description and source for this component');
  const old=body.record_id?db.get('SELECT * FROM ops_fabrication_components WHERE id=?',[body.record_id]):null;
  if(body.record_id&&(!old||old.version!==Number(body.version)))fail(409,'The component changed. Reload the library');
  const id=old?old.id:db.run('INSERT INTO ops_fabrication_components(data) VALUES(?)',[encode(data)]).lastInsertRowid;
  if(old)db.run('UPDATE ops_fabrication_components SET data=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[encode(data),id]);
  learnComponent(db,data);
  core.record(db,user,null,'fabrication_component_saved',id,data);return {...data,record_id:id,id:'custom-'+id,version:old?old.version+1:1};
};return inBatch?write():db.transaction(write);}
export function saveComponents(db,body,user){
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>500)fail(400,'Save between 1 and 500 profile rows');
 return db.transaction(()=>({items:body.items.map((item,index)=>{try{return saveComponent(db,item,user,true);}catch(error){error.message='Row '+(index+1)+': '+error.message;throw error;}})}));
}
export function saveRule(db,body,user){return db.transaction(()=>{
  const id=Number(body.id)||null,old=id?db.get('SELECT * FROM ops_fabrication_rules WHERE id=?',[id]):null;
  if(id&&(!old||old.version!==Number(body.version)))fail(409,'The compatibility rule changed. Reload the library');
  const selection={shape:JSON.stringify([Number(body.arch)>0,['top','bottom','right','left'].filter(side=>Number(body['fixed_'+side])>0),body.hinge||'left',body.swing||'inward',body.trim_sides||'',body.screenProfile||'']),system:familyName(str(body.system,200)),frame:str(body.frame,120),leaf:str(body.leaf,120),mechanism:str(body.mechanism,40),leaves:Number(body.leaves),screenCount:Number(body.screenCount)||0};
  const recipe=input(()=>validateRecipe({...body.recipe,id:'HOST-'+(id||Date.now()),configuration:{...body.recipe?.configuration,mechanism:selection.mechanism,leaves:selection.leaves}}));
  if(body.validate_only)return {valid:true,recipe};
  const data={...selection,preset_id:str(body.recipe_id,100),name:str(body.name,300)||recipe.desc,recipe},key=id||db.run('INSERT INTO ops_fabrication_rules(data) VALUES(?)',[encode(data)]).lastInsertRowid;
  if(id)db.run('UPDATE ops_fabrication_rules SET data=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[encode(data),id]);
  for(const part of recipe.items)learnComponent(db,{type:part[0],system:selection.system,code:part[2],label:part[1],role:partGroup({type:part[0],name:part[1],group:part[15]}),source:part[7]||recipe.src});
  core.record(db,user,null,'fabrication_rule_saved',key,{...selection,name:data.name});return {...data,id:key,version:old?old.version+1:1};
});}
function sourceRows(db,current){
  const details={items:production.orderItems(db,current.id),parts:production.loadingParts(db,current)},{active}=require('../project-operations/shipped-items.cjs').partition(details);
  return active.filter(item=>['windows','doors','curtain_walls','louvers','roller_shutters'].includes(item.specification.category)).map(item=>{
    const tech=item.specification.technical,config=require('../project-operations/specifications.cjs').configuration(db,item.specification.category,item.specification.system),tags=config?.tags||[];
    const mechanism=tags.includes('roller_shutter')?'shutter':tags.includes('sliding')?'sliding':tags.includes('fixed')?'fixed':tags.includes('pivot')?'pivot':'hinged';
    const net=require('../project-operations/specifications.cjs').dimensions(tech)||{width:tech.width_mm,height:tech.height_mm};
    const source={id:String(item.id),item_id:item.item_id,label:require('../project-operations/customer-defaults.cjs').openingDescription(item.specification),tag:tech.tag||'',width:net.width,height:net.height,quantity:item.quantity,color:tech.color||'',glass:tech.infill||'',mechanism,leaves:mechanism==='fixed'?0:Number(tech.leaves)||1,hinge:/right|يمين/i.test(tech.hinge_side)?'right':'left',swing:/outward|خارج/i.test(tech.opening_direction)?'outward':'inward',screenCount:require('../project-operations/specifications.cjs').screenQuantity(item.specification.category,tech,1),quoted_profile:tech.profile||'',fixed_top:tech.top_fixed_height||'',fixed_bottom:tech.bottom_fixed_height||''};
    return {...source,source_hash:hash(source)};
  });
}
export function job(db,current,refresh=false){
  const saved=db.get(`SELECT * FROM ${jobsTable(current)} WHERE order_id=?`,[current.id]),data=parse(saved?.data,{}),source=current.standalone?[]:sourceRows(db,current),stored=new Map((data.rows||[]).map(row=>[String(row.id),row]));
  const rows=current.standalone?(data.rows||[]).map(r=>({...r,...(r.frame_cut_extra_horizontal_mm==null&&r.frame_cut_extra_vertical_mm==null?{cut_allowance_legacy:true}:{})})):source.map(row=>{const before=stored.get(row.id);if(before&&before.frame_cut_extra_horizontal_mm==null&&before.frame_cut_extra_vertical_mm==null)before.cut_allowance_legacy=true;return before?refresh?{...before,...row,...(before.source_hash!==row.source_hash?{shopReview:'',verifiedBasis:false}:{})}: {...before,source_changed:before.source_hash!==row.source_hash}:row;});
  return {...data,review:orderReview(data.review,rows),standalone:!!current.standalone,metadata:current.metadata,order_id:current.id,reference:current.reference,version:saved?.version||0,rows,omitted_shipped:current.standalone?0:(data.rows||[]).filter(row=>!source.some(item=>item.id===String(row.id))).length,revisions:db.all(`SELECT id,revision,created_at FROM ${revisionsTable(current)} WHERE order_id=? ORDER BY revision DESC`,[current.id]),edit_window:window.info(db,lockKind(current),current.id,current.standalone?current.created_at:undefined)};
}
function automaticWorkshopRow(db,row,active){
 const match=chooseWorkshopDetail(presets,row,profileFor(active,row.system,row.frame));
 if(!match)return row.auto_recipe?{...row,recipe_id:'',auto_recipe:false,calculation_mode:'catalogue'}:row;
 const stored=rules(db).find(r=>r.scope==='system_preset'&&r.preset_id===match.id);
 return {...row,recipe_id:match.id,auto_recipe:true,calculation_mode:'workshop',inputs:match.inputs||row.inputs||{},preset_version:row.recipe_id===match.id?row.preset_version??0:stored?.version||0};
}
function cleanRows(db,current,body){
  if(!Array.isArray(body.rows)||body.rows.length>10000)fail(400,'Choose up to 10,000 source openings');
  const source=new Map((current.standalone?[]:sourceRows(db,current)).map(row=>[row.id,row])),seen=new Set(),profiles=activeProfiles(db),families=activeGuidedParts(profiles);
  return reviewRows(body.rows,body.review).map(row=>{
    const id=String(row.id||'');if(current.standalone&&(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||seen.has(id)))fail(400,'Each opening needs a unique identifier');const item=current.standalone?{quantity:100000}:source.get(id);if(!item||seen.has(id))fail(409,'The work order openings changed. Refresh the fabrication source');seen.add(id);
    if(!current.standalone&&row.source_hash!==item.source_hash)fail(409,'Source dimensions or quantities changed. Refresh from the work order');
    row=freezeCuttingDefault(db,automaticWorkshopRow(db,input(()=>cleanLeafOperation(configureProfiles(row,profiles,families[row.system]))),profiles),profiles);
    const signature=configurationSignature(row,profiles);if(signature!=='[]'&&row.profile_configuration!=null&&row.profile_configuration!==signature)row={...row,shopReview:'',verifiedBasis:false};
    const clean={...row,profile_configuration:configurationSignature(row,profiles),id,label:str(row.label,2000),tag:str(row.tag,200),location:str(row.location,1000),system:familyName(str(row.system,200)),frame:str(row.frame,120),leaf:str(row.leaf,120),bar:str(row.bar,120),blade:str(row.blade,120),screenProfile:str(row.screenProfile,120),subframe:str(row.subframe,120),middle:str(row.middle,120),bead:str(row.bead,120),shopReview:str(row.shopReview,2000),source_hash:item.source_hash,source_changed:false};
    if(!(Number(clean.quantity)>0)||Number(clean.quantity)>item.quantity)fail(400,'Fabrication quantity must be within the unshipped opening count');
    input(()=>normalizeOpening(toOpening(clean)));
    if(clean.recipe_override)input(()=>validateRecipe(clean.recipe_override));
    if(clean.design){clean.design=input(()=>validateDesign(clean.design));const signature=designConfigurationSignature(clean,profiles);if(clean.design_configuration&&signature!==clean.design_configuration){clean.shopReview='';clean.verifiedBasis=false;}clean.design_configuration=signature;}
    if(clean.glass_composition&&(!Array.isArray(clean.glass_composition.layers)||clean.glass_composition.layers.length>30))fail(400,'Use up to 30 glass layers');
    if(clean.accessory_choices)clean.accessory_choices=require('../material-library.cjs').accessoryRules(db,clean.accessory_choices);
    return clean;
  });
}
function toOpening(row,families=guidedParts){
  const selection=dependentSelection(families[row.system],{system:row.system,frame:row.frame||'',leaf:row.leaf||'',bar:row.bar||'',blade:row.blade||'',subframe:row.subframe||'',middle:row.middle||'',sides:row.trim_sides?String(row.trim_sides).split(',').map(s=>s.trim()).filter(Boolean):[],screen:Number(row.screenCount)>0,screenCount:Number(row.screenCount)||0,screenProfile:row.screenProfile||'',details:row.recipe_id||'',barRise:number(row.barRise),barAllowance:number(row.barAllowance),subframeAllowance:number(row.subframeAllowance),bladeCount:number(row.bladeCount),bladeLength:number(row.bladeLength),glazingThickness:number(row.glazingThickness)},{});
  return {id:row.id,tag:row.tag,legacyDescription:row.label,location:row.location,width:row.width,height:row.height,quantity:row.quantity,color:row.color,glass:row.glass,verifiedBasis:row.verifiedBasis===true||row.verifiedBasis==='true',shopReview:row.shopReview,composition:{mechanism:row.mechanism,leaf_operation:row.leaf_operation,tilt_direction:row.tilt_direction,tilt_mechanism:row.tilt_mechanism,leaves:Number(row.leaves),hinge:row.hinge||'left',swing:row.swing||'inward',active:row.active||'left',slide:row.slide||'left',arch:number(row.arch),fixed:Object.fromEntries(['top','bottom','right','left'].map(key=>[key,number(row['fixed_'+key])]).filter(([,value])=>value>0)),...(row.handing?{handing:row.handing}:{})},inputs:row.inputs||{},selection};
}
export function evaluate(db,rows,context){
  // One library snapshot per calculation request, also shared by child sections.
  // A later request builds a fresh snapshot, so saved profile edits take effect.
  if(!context){const shared=rules(db),active=activeProfiles(db);context={shared,active,allHeaders:[...headers,...shared.filter(rule=>rule.scope!=='system_preset').map(rule=>({...recipeHeader(rule.recipe),id:'HOST-'+rule.id,version:rule.version}))],families:activeGuidedParts(active),activeMap:new Map(active.flatMap(p=>[p.system,...(p.compatible_systems||[])].flatMap(s=>[p.code,...(p.aliases||[])].map(code=>[profileDeletion.profileKey(s,code),p]))))};}
  const {shared,active,allHeaders,families,activeMap}=context;
  return rows.map(row=>{
    try{
      const generated=designFromRow(row,active);if(generated){const designed={...row,design:generated};return applyMaterials(db,applyFrameCuts(evaluateDesign(designed,active,child=>evaluate(db,[child],context)[0]),designed),designed,active);}
      row=automaticWorkshopRow(db,cleanLeafOperation(configureProfiles(row,active,families[row.system])),active);
      const o=normalizeOpening(toOpening(row,families));
      const shape=JSON.stringify([Number(row.arch)>0,['top','bottom','right','left'].filter(side=>Number(row['fixed_'+side])>0),row.hinge||'left',row.swing||'inward',row.trim_sides||'',row.screenProfile||'']);
      const matching=shared.find(rule=>(!rule.preset_id||rule.preset_id===row.recipe_id)&&rule.shape===shape&&rule.system===row.system&&rule.frame===(row.frame||'')&&rule.leaf===(row.leaf||'')&&rule.mechanism===row.mechanism&&rule.leaves===Number(row.leaves)&&rule.screenCount===(Number(row.screenCount)||0));
      const workbook=byId.get(row.recipe_id),presetRule=shared.find(rule=>rule.scope==='system_preset'&&rule.preset_id===row.recipe_id),useWorkshop=row.calculation_mode==='workshop'&&/^Workshop (formula|profile deduction)$/.test(workbook?.st);
      const resolved=row.recipe_override?{recipe:validateRecipe(row.recipe_override),issues:[]}:matching&&(!row.recipe_id||matching.preset_id===row.recipe_id)?{recipe:matching.recipe,issues:[]}:useWorkshop?{recipe:workshopRecipe(presetRule?{...presetRule.recipe,st:workbook.st}:workbook,row),issues:canonicalSystem(workbook.system)!==canonicalSystem(row.system)?['The workshop detail belongs to another profile system']:[]}:resolveSelection(o,allHeaders,(id)=>byId.get(id)||shared.find(rule=>'HOST-'+rule.id===id)?.recipe,families);
      const dimensions=dimensionalRecipe(resolved.recipe,row,active);
      const result=evaluateOpening(o,dimensions.recipe,{extraIssues:[...(resolved.issues||[]),...dimensions.issues],lang:'en',workshopReviewed:useWorkshop&&!row.recipe_override});result.issues.push(...dimensions.issues);result.geometry=dimensions.geometry;
      const catalogueIssues=new Set();
      const frame=profileFor(active,row.system,row.frame),leaf=profileFor(active,row.system,row.leaf),frameFeatures=featuresFor(frame,families[row.system]?.frames?.find(p=>p.code===row.frame)),leafFeatures=featuresFor(leaf);
      if(configurationSignature(row,active)!=='[]'&&row.profile_configuration!==configurationSignature(row,active))catalogueIssues.add('Profile configuration changed. Save and review this opening again');
      const selectedParts=[['frame',row.frame],['leaf',row.leaf],['trim',row.bar],['screen',row.screenProfile],['blade',row.blade],['bead',row.bead],['middle',row.middle],['subframe',row.subframe]].filter(([,code])=>code).map(([role,code])=>({role,profile:profileFor(active,row.system,code)}));
      for(const a of selectedParts)for(const b of selectedParts)if(a!==b&&!connectionAllows(a.profile,b.profile,b.role))catalogueIssues.add('Profile '+a.profile.code+' is not connected to the selected '+b.role+' profile '+b.profile.code);
      const isLeafBead=line=>partGroup(line)==='bead'&&!/fixed|frame|ثابت|حلق/i.test(line.name||'');
      result.lines=result.lines.filter(line=>!(frameFeatures.integrated_bar&&partGroup(line)==='trim')&&!(leafFeatures.requires_bead===false&&isLeafBead(line))&&!(leafFeatures.requires_blade===false&&partGroup(line)==='blade'));
      if(leafFeatures.requires_blade===true){if(!row.blade)catalogueIssues.add('Choose the interlock blade profile for this leaf');if(!result.lines.some(line=>partGroup(line)==='blade'))catalogueIssues.add('Add the interlock blade dimensions and count in Advanced calculation settings');}
      if(leafFeatures.requires_bead===true){
        if(!row.bead)catalogueIssues.add('Choose the glazing bead profile for the selected leaf');
        const beads=result.lines.filter(isLeafBead);
        if(!beads.length)catalogueIssues.add('Add the glazing bead cutting dimensions in Advanced calculation settings');
        else for(const line of beads)if(row.bead)line.code=row.bead;
      }
      if(useWorkshop&&frame?.features?.integrated_bar!=null&&/-[IS]$/.test(row.recipe_id)&&frameFeatures.integrated_bar!==/-I$/.test(row.recipe_id))catalogueIssues.add('Choose the matching workshop detail for this frame bar configuration');
      if(resolved.recipe&&!useWorkshop&&!['Custom rule'].includes(resolved.recipe.st)&&!approvedFiles.has(basename(resolved.recipe.src)))catalogueIssues.add('This calculation is not sourced from the selected catalogues. Choose an Excel manual-order detail or review a company calculation rule');
      if(!approvedSystems.has(canonicalSystem(row.system)))catalogueIssues.add('Choose a system from the approved PDF catalogues');
      for(const [key,role] of [['frame','frame'],['leaf','leaf'],['bar','trim'],['blade','blade'],['screenProfile','screen'],['subframe','subframe'],['middle','middle'],['bead','bead']])if(row[key]){
       const p=activeMap.get(profileDeletion.profileKey(canonicalSystem(row.system),row[key]));
       if(!p)catalogueIssues.add('Profile '+row[key]+' is unavailable in the active catalogue library. Select a replacement');
       else if(!p.role_verified)catalogueIssues.add('Review the catalogue role for profile '+row[key]+' before issue');
       else if(!(p.roles||[p.role]).includes(role)&&!(role==='middle'&&p.role==='fixed'))catalogueIssues.add('Profile '+row[key]+' does not have the selected component role');
      }
      for(const line of result.lines.filter(p=>p.type==='Profile'&&!p.excluded)){
       if(!line.code)catalogueIssues.add('Choose the catalogue profile for '+line.name);
       if(line.code&&!activeMap.has(profileDeletion.profileKey(canonicalSystem(row.system),line.code)))catalogueIssues.add('Calculation profile '+line.code+' is unavailable in the active catalogue library');
      }
      result.issues.push(...catalogueIssues);
      if(useWorkshop)result.notices=['Workshop dimensions are used as recorded. Blank supplier codes or cut angles must be completed on the shop order when required.'];
      if(useWorkshop&&!row.recipe_override&&Number(row.preset_version||0)!==(presetRule?.version||0))result.issues.push('Calculation defaults changed. Re-select the workshop configuration and confirm its review');
      if(Number(row.screenCount)>0&&!result.lines.some(line=>!line.excluded&&partGroup(line)==='screen'))result.issues.push('Add the selected flyscreen members or complete screen assembly to the component rule');
      if(row.blade&&!result.lines.some(line=>!line.excluded&&partGroup(line)==='blade'))result.issues.push('Add the blade size and count to the cutting appendix rule');
      if(row.source_changed)result.issues.push('Source data changed. Refresh the work order before issue');
      return applyMaterials(db,applyFrameCuts({id:row.id,label:row.label,tag:row.tag,...result,resolved_recipe:resolved.recipe||null},row),row,active);
    }catch(error){return {id:row.id,label:row.label,tag:row.tag,lines:[],issues:[error.message],resolved_recipe:row.recipe_override||null};}
  });
}
export function preview(db,current,body){const rows=cleanRows(db,current,body);return {results:evaluate(db,rows)};}
export function save(db,current,body,user){return db.transaction(()=>{
  const previous=db.get(`SELECT * FROM ${jobsTable(current)} WHERE order_id=?`,[current.id]);
  if(user.document_permissions && !user.document_permissions.fabrication?.[previous?'edit':'create'])
    fail(403,'Fabrication permission is required');
  if(Number(body.version)!==(previous?.version||0))fail(409,'This fabrication draft changed in another window. Reload it');
  window.check(db,lockKind(current),current.id,current.standalone?current.created_at:null,body.correction===true,body.reason);
  if(!current.standalone){const details=production.orderDetails(db,current);window.check(db,'order',current.id,details.edit_window.first_locked_at,body.correction===true,body.reason);}
  if(current.standalone){current.metadata=require('./standalone.cjs').metadata(body.metadata||current.metadata);if(!current.metadata.title)fail(400,'Enter a manufacturing order title');db.run('UPDATE ops_fabrication_standalone SET metadata=? WHERE id=?',[encode(current.metadata),current.id]);}
  const rows=cleanRows(db,current,body);if(!current.standalone&&previous&&reviewFingerprint(parse(previous.data,{}).rows||[])!==reviewFingerprint(rows))require('../project-operations/order-batches.cjs').assertUnstarted(db,current);const data={rows,review:orderReview(body.review,rows,user),include_drawings:body.include_drawings===true,notes:str(body.notes,5000)},version=(previous?.version||0)+1;
  db.run(`INSERT INTO ${jobsTable(current)}(order_id,version,data) VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET version=excluded.version,data=excluded.data,updated_at=CURRENT_TIMESTAMP`,[current.id,version,encode(data)]);
  if(body.correction)window.revision(db,'fabrication',current.id,current.reference+'-FAB',parse(previous?.data,{}),data,user,{correction:true,reason:body.reason});
  core.record(db,user,current.project_id,'fabrication_saved',current.id,{version,rows:rows.length});return job(db,current);
});}
export function issue(db,current,body,user){return db.transaction(()=>{
  const draft=job(db,current);if(draft.review?.status!=='reviewed'||!draft.review.reviewed_by)fail(422,'Review the assembly order in the order header before issuing');if(Number(body.version)!==draft.version)fail(409,'Save and reload the current fabrication draft before issuing');
  if(draft.rows.some(row=>row.source_changed))fail(409,'Refresh changed source openings before issuing');
  window.check(db,lockKind(current),current.id,current.standalone?current.created_at:null,body.correction===true,body.reason);
  if(!current.standalone)window.check(db,'order',current.id,production.orderDetails(db,current).edit_window.first_locked_at,body.correction===true,body.reason);
  const approval=current.standalone?{approved:true}:production.orderDetails(db,current).stage_approvals.find(stage=>stage.stage==='manufacturing');
  if(!approval?.approved)fail(409,'Approve manufacturing before issuing fabrication documents');
  const results=evaluate(db,draft.rows);if(!results.length||results.some(result=>result.issues.length))fail(422,'Resolve the highlighted fabrication calculations and record the reviewer before issuing');
  const revision=(db.get(`SELECT MAX(revision) n FROM ${revisionsTable(current)} WHERE order_id=?`,[current.id])?.n||0)+1;
  const correction=body.correction?window.revision(db,'fabrication',current.id,current.reference+'-FAB',draft,{revision},user,{correction:true,reason:body.reason}):null;
  const stock=stockSnapshot(db);
  db.run(`INSERT INTO ${revisionsTable(current)}(order_id,revision,data,created_by) VALUES(?,?,?,?)`,[current.id,revision,encode({...draft,results,stock,order_snapshot:orderSnapshot(db,current),standalone_context:current.standalone?current.metadata:undefined,correction_reason:correction?body.reason:'',reference:correction?.reference||current.reference+'-FAB-'+String(revision).padStart(4,'0')}),user.id]);
  window.lock(db,lockKind(current),current.id);core.record(db,user,current.project_id,'fabrication_issued',current.id,{revision});return job(db,current);
});}
export function applyLoading(db,current,body,user){return db.transaction(()=>{
  const draft=job(db,current);if(draft.version!==Number(body.version))fail(409,'Save the fabrication draft first');
  window.check(db,lockKind(current),current.id,current.standalone?current.created_at:null,body.correction===true,body.reason);
  window.check(db,'order',current.id,production.orderDetails(db,current).edit_window.first_locked_at);
  const evaluated=evaluate(db,draft.rows);if(evaluated.some(row=>row.issues.length))fail(422,'Resolve fabrication calculations before applying loading components');
  for(const row of draft.rows){
    const item=core.getItem(db,current.project_id,Number(row.item_id));
    if(!item)continue;
    if(Number(item.technical.screen_leaves||0)!==Number(row.screenCount||0))core.updateItem(db,item,{...item,version:item.version,category:item.category,system:item.system,opening_description:item.opening_description,technical:{...item.technical,screen:row.screenCount>0?'Yes':item.technical.screen,screen_leaves:Number(row.screenCount)||0}},user);
  }
  if(!db.get('SELECT 1 FROM ops_loads WHERE order_id=?',[current.id]))production.refreshDraftOrder(db,current,user);
  if(body.correction)window.revision(db,'fabrication',current.id,current.reference+'-FAB',draft,{loading_components_applied:true},user,{correction:true,reason:body.reason});
  return {applied:true,approvals_may_require_review:true};
});}
export function outputSnapshot(db,current,options={}){
 let data;if(options.revision){const record=db.get(`SELECT data,created_by FROM ${revisionsTable(current)} WHERE order_id=? AND revision=?`,[current.id,Number(options.revision)]);if(!record)fail(404,'Fabrication revision not found');data=parse(record.data,{});data.review=orderReview(data.review,data.rows,db.get('SELECT display_name,username FROM users WHERE id=?',[record.created_by]));}else {const draft=job(db,current);data={...draft,results:evaluate(db,draft.rows)};}
 data.stock ||=options.revision?{}:stockSnapshot(db);return data;
}
export function outputTicketBatches(data,context){return ticketBatches(data,context);}
export function output(db,current,options,branding,snapshot){
  const locale=options.locale==='ar'?'ar':'en',t=(ar,en)=>locale==='ar'?ar:en;
  const data=snapshot||outputSnapshot(db,current,options);
  const {size:displayLength,title:measureTitle}=require('../project-operations/lengths.cjs').lengths(options.summary_unit,locale);
  const outputOrder=data.order_snapshot||orderSnapshot(db,current);
  const {wrap,escape,grid,row,dimensionPair,projectBlock,signatures}=require('../project-operations/reports.cjs');
  const context=data.standalone_context||current.metadata||{},project=current.standalone?{id:current.project_id,name:context.project||context.title,code:''}:require('../certificate-projects.cjs').getProject(db,current.project_id),customer=current.standalone?{name:context.customer||'',code:''}:require('../certificate-projects.cjs').getCustomer(db,project.customer_id),appendix=options.kind==='appendix',materials=options.kind==='materials';
  if(options.kind==='tickets')return labelDocument(db,data,{reference:current.reference,revision:options.revision,order_id:current.standalone?null:current.id,standalone_id:current.standalone?current.id:undefined,customer_id:customer.id,customer_code:customer.code,customer:customer.name||customer.display_name||'',project_id:project.id,project_code:project.code,project:project.name,source_document_id:current.source_document_id,order_snapshot:outputOrder},options,branding);
  const fmt=value=>value==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(value);
  const groupLabels={frame:'الحلق',leaf:'الضلفة',fixed:'الثابت',screen:'السلك',trim:'البرور',subframe:'العلب',blade:'السكاكين',middle:'الوسطي',bead:'باكتة الزجاج',leafGlass:'زجاج الضلف',fixedGlass:'زجاج الثوابت',other:'إضافات'};
  const groups=data.results.map(result=>{
    const original=data.rows.find(row=>String(row.id)===result.id),lines=result.lines.filter(line=>!line.excluded&&line.type!=='Accessory'&&(appendix||partGroup(line)!=='blade'));
    const body=lines.map(line=>row([t(line.nameAr||line.name,line.nameEn||line.name),line.code,locale==='ar'?(groupLabels[partGroup(line)]||partGroup(line)):partGroup(line),line.type==='Glazing'?dimensionPair([fmt(displayLength(line.first)),fmt(displayLength(line.second))],locale):fmt(displayLength(line.first)),fmt(line.total),line.unit==='mm'?measureTitle(locale==='ar'?'مم':'mm'):unitName(line.unit,locale),line.angle||''])).join('');
    const fixedSections=result.layout?.parts.filter(p=>p.node.kind==='fixed')||[];const sectionTable=fixedSections.length?'<h4>'+t('الأجزاء الثابتة — المقاس الإجمالي','Fixed sections — overall size')+'</h4><table><thead>'+row([t('الجزء','Section'),t('العدد لكل فتحة','Count per opening'),measureTitle(t('العرض مم','Width mm')),measureTitle(t('الارتفاع مم','Height mm'))],'th')+'</thead><tbody>'+fixedSections.map((p,i)=>row([p.node.label||t('ثابت ','Fixed ')+(i+1),1,fmt(displayLength(p.box.width)),fmt(displayLength(p.box.height))])).join('')+'</tbody></table>':'';
    const issues=result.issues.length?'<p class="fab-issues">'+escape(t('مسودة — تحتاج مراجعة: ','Draft — review required: ')+t('راجع المقاسات داخل التطبيق','Review measurements in the app'))+'</p>':'';
    return '<section class="fab-opening"><h3>'+escape([result.tag,result.label].filter(Boolean).join(' · '))+'</h3>'+grid([[measureTitle(t('المقاس مم','Size mm')),dimensionPair([displayLength(original.width),displayLength(original.height)],locale)],[t('العدد','Count'),original.quantity],[t('النظام','System'),original.system],[t('اللون','Finish'),original.color],[t('مراجعة','Reviewed by'),original.shopReview]])+issues+sectionTable+'<table><thead>'+row([t('المكون','Component'),t('الكود','Code'),t('المجموعة','Group'),measureTitle(t('المقاس مم','Size mm')),t('العدد الإجمالي','Total count'),t('الوحدة','Unit'),t('زاويتا القص','End angles')],'th')+'</thead><tbody>'+body+'</tbody></table></section>';
  }).join('');
  const totals=new Map();if(materials)for(const result of data.results)for(const line of result.lines.filter(line=>!line.excluded&&partGroup(line)!=='blade')){const key=JSON.stringify([result.opening.selection.system,line.code||line.name,line.type,line.unit]);const old=totals.get(key)||{...line,total:0,length:0};old.total+=line.total||0;old.length+=(line.first||0)*(line.total||0);totals.set(key,old);}
  const materialBody='<section><table><thead>'+row([t('المكون','Component'),t('الكود','Code'),t('العدد','Count'),measureTitle(t('إجمالي الطول مم','Total length mm'))],'th')+'</thead><tbody>'+[...totals.values()].map(line=>row([t(line.nameAr||line.name,line.nameEn||line.name),line.code,fmt(line.total),line.type==='Profile'||line.type==='Accessory'?fmt(displayLength(line.length)):''])).join('')+'</tbody></table></section>';
  const extra=options.kind==='drawings'?drawingDocument(data,options):['assembly-summary','assembly'].includes(options.kind)?assemblySummary(data,options,outputOrder):options.kind==='accessory-appendix'?accessoryAppendix(data,options):extraDocument(data,{reference:current.reference,revision:options.revision,customer:customer.name||customer.display_name||'',project:project.name,stock:data.stock},options);
  if(extra&&['assembly-summary','assembly'].includes(options.kind)&&(options.include_drawings??data.include_drawings)){const drawings=drawingDocument(data,options);extra.body+=drawings.body;extra.css=(extra.css||'')+drawings.css;}
  const title=extra?.title|| (appendix?t('ملحق القص والسكاكين','Cutting and blade appendix'):materials?t('حصر مكونات التصنيع','Fabrication material takeoff'):t('أمر التجميع والتصنيع','Assembly and fabrication order'));
  const count=data.rows.reduce((sum,row)=>sum+(Number(row.quantity)||0),0),area=data.rows.reduce((sum,row)=>sum+(Number(row.quantity)||0)*(Number(row.width)||0)*(Number(row.height)||0)/1e6,0);
  const body=(options.kind==='tickets'?'':(options.kind==='assembly-summary'||current.standalone)?'<div class="summary-context">'+[[t('العميل','Customer'),customer.name||customer.display_name],[t('المشروع','Project'),project.name],[current.standalone?t('أمر التصنيع','Manufacturing order'):t('أمر التشغيل','Work order'),current.reference]].map(([key,value])=>'<div><small>'+escape(key)+'</small><bdi>'+escape(value)+'</bdi></div>').join('')+'</div>':projectBlock(db,project,customer,core.operation(db,project.id),outputOrder,locale,branding))+'<div class="summary-context assembly-review">'+[[t('إعداد بواسطة','Prepared by'),data.review?.prepared_by],[t('مراجعة بواسطة','Reviewed by'),data.review?.reviewed_by],[t('حالة المراجعة','Review status'),data.review?.status==='reviewed'?t('تمت المراجعة','Reviewed'):t('بانتظار المراجعة','Pending review')]].map(([label,value])=>'<div><small>'+escape(label)+'</small><bdi>'+escape(value||'—')+'</bdi></div>').join('')+'</div><p>'+escape((data.reference||current.reference)+' · '+(options.revision?t('إصدار ','Revision ')+options.revision:t('مسودة','Draft')))+'</p>'+(extra?extra.body:materials?materialBody:groups)+(['tickets','cutting','appendix','optimization','drawings'].includes(options.kind)?'':'<section class="order-summary">'+grid([[t('إجمالي الفتحات','Total openings'),fmt(count)],[t('المساحة م²','Area m²'),fmt(area)]])+'</section>')+(data.notes?grid([[t('ملاحظات','Notes'),data.notes]]):'')+(options.kind==='tickets'||current.standalone?'':signatures(db,project.id,outputOrder,'manufacturing',locale));
  return {html:presentSystemNames(wrap({locale,branding,title,body:'<div class="fabrication-content"><style>'+documentCss+'@page{size:A4 landscape}.fabrication-content{font-size:11pt;line-height:1.45}.fab-opening{break-inside:avoid}.fab-opening dl{grid-template-columns:repeat(4,minmax(0,1fr));font-size:10pt}.fab-opening dt{font-size:10pt}.project-info dl{grid-template-columns:repeat(4,minmax(0,1fr));font-size:10pt}.project-info dt{font-size:10pt}.fab-opening h3{break-after:avoid}.fab-opening table{font-size:11pt}.fab-opening{break-inside:auto}.fab-opening thead{display:table-header-group}.fab-opening tr{break-inside:avoid}.fab-issues{color:#a12c2c;font-size:10pt}th{overflow-wrap:normal;word-break:normal}'+(extra?.css||'')+'</style>'+body+'</div>',color:'#7992a3'})),filename:(data.reference||current.reference)+' - '+(extra?options.kind:appendix?'Cutting appendix':materials?'Material takeoff':'Assembly')+'.pdf'};
}
