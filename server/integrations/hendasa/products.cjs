'use strict';
const {fail,scopeSql}=require('../../certificate-access.cjs');
const products={aluminum_window:'windows',aluminum_door:'doors',shutter:'roller_shutters',flyscreen:'flyscreens',handrail:'railings'};
const screens=['Fixed','Sliding','Inset hinged leaf'];
const hd=k=>k==='aluminum_window'||k==='aluminum_door';
const required=(yes,message)=>{if(!yes)fail(400,message);};
const label=m=>[m.code,m.name].filter(Boolean).join(' · ');
function registers(db,access){
 const scope=scopeSql(access,'p.id');
 return db.all('SELECT p.id,p.code,p.name,s.revision FROM cert_projects p JOIN hd_projects h ON p.id=h.project AND h.enabled=1 JOIN hd_systems s ON s.project=p.id AND s.complete=1 WHERE '+scope.clause+' ORDER BY p.name,p.id',scope.params);
}
function localOptions(db){
 // Return only technical labels. Prices, suppliers and customer data stay out of the worksheet.
 return db.all("SELECT DISTINCT i.category_id category,i.label,i.code FROM company_library_items i JOIN company_library_categories c ON c.id=i.category_id WHERE c.archived=0 AND i.archived=0 AND i.category_id IN ('flyscreens','handrails','shutters','accessories','rail_bases','top_rails') ORDER BY i.category_id,i.label");
}
function catalogue(db,p,includeProfiles=false){
 const header=db.get('SELECT s.revision,s.data FROM hd_systems s JOIN hd_projects h ON h.project=s.project WHERE s.project=? AND h.enabled=1 AND s.complete=1',[p]);
 if(!header)return {systems:[]};
 if(!includeProfiles)return {revision:header.revision,systems:JSON.parse(header.data).map(({id,name,family,complete,descriptions})=>({id,name,family,complete,descriptions}))};
 const profiles=db.all("SELECT DISTINCT json_extract(data,'$.system') name,json_extract(data,'$.spec.family') family FROM hd_catalogue WHERE project=? AND active=1 AND kind='profile' AND json_extract(data,'$.role')='frame' ORDER BY family,name",[p]).filter(x=>x.name);
 return {revision:header.revision,profiles,systems:JSON.parse(header.data).map(({id,name,family,complete,descriptions})=>({id,name,family,complete,descriptions}))};
}
function resolve(db,project,selection){
 const {worksheet,revision,materials}=selection||{};
 const header=db.get('SELECT s.revision,s.data FROM hd_systems s JOIN hd_projects h ON h.project=s.project WHERE s.project=? AND h.enabled=1 AND s.complete=1',[project]);
 if(!header||header.revision!==revision||selection.project!==Number(project))fail(409,'Refresh the HD catalogue for this project and confirm the selection');
 const sheet=JSON.parse(header.data).find(s=>s.id===worksheet&&s.complete!==false);
 required(sheet&&['hinged','sliding'].includes(sheet.family),'Choose an active HD worksheet');
 required(materials?.frame&&materials.glass,'Select an HD frame and glass');
 const selected={};
 for(const [key,m] of Object.entries(materials)){
   required(['frame','leaf','fixed','glass','screen'].includes(key)||/^accessory[0-9]$/.test(key),'Invalid HD role');
   required(typeof m?.id==='string'&&m.id.length<=500,'Choose a material from HD');
   const record=db.get('SELECT data FROM hd_catalogue WHERE project=? AND active=1 AND id=?',[project,m.id]);
   const r=record&&JSON.parse(record.data);
   if(!r||r.revision!==m.revision)fail(409,'Refresh the HD material selection for '+key);
   const family=r.spec?.family;
   required(!family||family==='shared'||family===sheet.family,'Incompatible HD material family');
   required(key==='glass'?['glass','recipe'].includes(r.kind):key.startsWith('accessory')?r.kind==='accessory':
     r.kind==='profile'&&family===sheet.family&&(key==='fixed'?['frame','fixed','divider'].includes(r.role):key===r.role),'Wrong HD material role');
   selected[key]={id:r.id,revision:r.revision,code:r.code||'',name:r.name,system:r.system||''};
 }
 const system=selected.frame.system;
 required(system&&['leaf','screen','fixed'].every(k=>!selected[k]||selected[k].system===system),'Choose matching HD profile systems');
 const locks={};
 for(const key of ['lock_left','lock_right','central_lock_handle']){
   const slot=selection.locks?.[key];
   if(slot){required(/^accessory[0-9]$/.test(slot)&&selected[slot],'Select an HD accessory for each lock');locks[key]=slot;}
 }
 return {project:Number(project),revision,worksheet,name:sheet.name,family:sheet.family,materials:selected,locks};
}
function validate(db,p,category,system,t,final=false){
 const kind=t.product_kind,internal=String(system?.id||'').startsWith('hd-route-');
 if(!kind){
   required(!internal&&!t.hd_selection&&category!=='flyscreens','Choose a product for this row');
   return t;
 }
 required(Object.hasOwn(products,kind)&&products[kind]===category,'Product and work category do not match');
 if(!hd(kind)){
   required(!t.hd_selection&&!internal,'Remove the HD binding before changing product');
   if(kind==='handrail'){
     if(t.has_top_rail===false){delete t.handrail_profile;delete t.handrail_shape;}
     if(final)required(t.mounting&&typeof t.has_top_rail==='boolean'&&(!t.has_top_rail||t.handrail_profile)&&t.accessories,'Set base fixation, top rail and accessories (or None)');
   }
   if(kind==='flyscreen'){
     const i=['screen-fixed','screen-sliding','screen-inset'].indexOf(system?.id);
     if(final||system)required(i>=0,'Choose a flyscreen type');
     if(i>=0)t.screen=screens[i];
   }
   return t;
 }
 required(!t.panel_counts,'HD panel counts are calculated from the selected configuration');
 if(!t.hd_selection){
   required(!final&&!system,'Configure this aluminum opening from HD');
   delete t.profile;delete t.infill;delete t.accessories;
   return t;
 }
 const chosen=resolve(db,p,t.hd_selection),m=chosen.materials;
 if(!final&&t.screen_leaves!=null&&t.screen_leaves>0&&!m.screen)fail(400,'Select an HD screen profile');
 const fixedOnly=!m.leaf&&m.fixed;
 required(system?.id==='hd-route-'+category+'-'+(fixedOnly?'fixed':chosen.family),'Select the matching HD opening configuration');
 required(fixedOnly||m.leaf,'Choose an HD leaf or fixed panel');
 required(!fixedOnly||!Number(t.leaves),'A fixed opening cannot have moving leaves');
 if(final)required(!!m.fixed===!!Number(t.fixed_panels)&&!!m.leaf===!!Number(t.leaves),'Check HD leaf and fixed panel quantities');
 const screen=!!t.screen&&!['None','لا','بدون'].includes(t.screen);
 required(!screen||screens.includes(t.screen),'Select a supported flyscreen');
 required(t.screen!=='Inset hinged leaf'||chosen.family==='hinged'&&m.leaf,'An inset screen requires a hinged leaf');
 required(screen===!!m.screen&&(!screen||t.screen_leaves==null||t.screen_leaves>0),'Choose a matching HD screen profile and a positive quantity');
 if(!screen){delete t.screen_leaves;delete t.screen_material;delete t.screen_configuration;}
 // Regenerate material descriptions from the selected revision, never from pasted text or EC defaults.
 t.hd_selection=chosen;
 for(const k of ['profile_brand','glass_type','glass_color','glass_thickness','glazing','layers','outside_glass','outside_thickness','spacer_thickness','cavity','inside_glass','inside_thickness','interlayer','handle','hinge','roller','lock','lock_left','lock_right','lock_brand','cylinder','closer','threshold','frame','screen_type','accessories'])delete t[k];
 t.profile=m.frame.system;t.infill=label(m.glass);
 const extras=Object.keys(m).filter(k=>k.startsWith('accessory')).map(k=>label(m[k]));
 if(extras.length)t.accessories=extras.join(' / ');
 delete t.central_lock_handle;
 for(const [key,slot] of Object.entries(chosen.locks))t[key]=label(m[slot]);
 if(m.screen)t.screen_type=label(m.screen);
 return t;
}
module.exports={registers,localOptions,catalogue,resolve,validate,hd,screens};
