'use strict';
// A review request can never become a calculated worksheet. The operator
// resolves each group independently against the project's active catalogue.
const {hash}=require('./transport.cjs');
const {fail}=require('../../certificate-access.cjs');
const mode='@engineering-review';
function context(db,o){
 const project=o.project_id;
 const saved=db.get('SELECT choices FROM hd_review_config WHERE project=? AND order_id=?',[project,o.id]);
 const choices=JSON.parse(saved?.choices||'{}'),groups=new Map(),materials=new Map(),cache=new Map();
 const materialNumbers=new Map(),rowGroups={};
 const systemKey=text=>String(text||'').split('·')[0].toLowerCase().replace(/[.\s]+/g,'');
 const systems=new Set(db.all("SELECT DISTINCT json_extract(data,'$.system') system FROM hd_catalogue WHERE project=? AND kind='profile' AND active=1",[project]).map(x=>systemKey(x.system)).filter(Boolean));
 function bind(r){
   if(!materials.has(r.id))materialNumbers.set(r.id,materials.size+1);
   materials.set(r.id,r);
   return materialNumbers.get(r.id);
 }
 function read(id){
   if(typeof id!=='string'||!id)return;
   if(!cache.has(id)){
     const r=db.get('SELECT data FROM hd_catalogue WHERE project=? AND active=1 AND id=?',[project,id]);
     cache.set(id,r&&JSON.parse(r.data));
   }
   return cache.get(id);
 }
 function assign(row,display,problems){
   const s=row.specification,t=s.technical||{},q=row.quantities;
   const slots=['frame'];
   if(q.sliding||q.hinged||Number(t.leaves))slots.push('leaf');
   if(q.fixed||Number(t.fixed_panels))slots.push('fixed');
   if(q.screens||Number(t.screen_leaves))slots.push('screen');
   slots.push('glass');
   const binding=t.hd_selection;
   if(binding||require('./products.cjs').hd(t.product_kind)){
     try{require('./products.cjs').validate(db,project,s.category,{id:s.system},{...t},true);}
     catch{problems.push('mapping');}
   }
   const key=hash(JSON.stringify([...(binding?[binding]:[]),s.system,display.profile,display.glass,display.locks,t.leaves,!!q.sliding,!!q.hinged,t.screen,t.glass_type,t.color,t.tracks,t.screen_material,t.hinge,t.tilt_mode,t.lock,t.fixed_position,t.trim_type,t.rubber_bar,slots]));
   const spec=binding?.materials||choices[key]||{};
   if(!groups.has(key)){
     const selected={};
     const family=binding?.family||(q.sliding?'sliding':q.hinged?'hinged':'');
     const group={key,family,worksheet:binding?.worksheet,pinned:!!binding,profile:display.profile,glass:display.glass,locks:display.locks,slots,selected,count:0,valid:true};
     const references=[];
     const named=String(display.profile||'').split('+').map(systemKey).filter(Boolean);
     for(const k of [...slots,...Object.keys(spec).filter(k=>/^accessory[0-9]$/.test(k))]){
       const r=read(spec[k]?.id);
       if(!r||r.revision!==spec[k]?.revision){group.valid=false;continue;}
       const ok=k==='glass'?['recipe','glass'].includes(r.kind):k.startsWith('accessory')?r.kind==='accessory':
         r.kind==='profile'&&(k==='fixed'?['frame','divider','fixed'].includes(r.role):r.role===k);
       if(!ok){group.valid=false;continue;}
       const frame=selected.frame;
       if(frame&&k==='leaf'&&(frame.system!==r.system||frame.spec?.family!==r.spec?.family))group.valid=false;
       // Only enforce explicit names. Aliases and same-code variants need the operator's choice.
       if(['frame','fixed'].includes(k)&&named.length&&named.every(n=>systems.has(n))&&!named.includes(systemKey(r.system)))group.valid=false;
       if(k==='frame'&&((q.sliding&&r.spec?.family!=='sliding')||(q.hinged&&r.spec?.family!=='hinged')))group.valid=false;
       selected[k]=r;
       const position=bind(r);
       references.push(k+'[#'+position+']='+[r.code,r.name].filter(Boolean).join(' ').slice(0,100));
       if(r.kind==='recipe')for(const pane of r.spec.layers){
         const glass=read(pane.glass);
         if(!glass||glass.kind!=='glass'||r.dependencyVersions&&r.dependencyVersions[glass.id]!==glass.revision)group.valid=false;
         else bind(glass);
       }
     }
     groups.set(key,{...group,references});
   }
   const group=groups.get(key);group.count+=row.quantity;rowGroups[row.id]=key;
   if(!group.valid)problems.push('mapping');
   const notes=[...group.references];
   if(binding)notes.push('hd.worksheet='+binding.worksheet,'hd.catalogRevision='+binding.revision);

   if(t.subframe){
     notes.push('subframe='+t.subframe.status);
     for(const [side,f] of Object.entries(t.subframe.sides||{})){
       if(['top','right','left','bottom'].includes(side))notes.push('subframe.'+side+' mm: width='+f?.width+' depth='+f?.depth+' deduction='+f?.deduction);
     }
   }
   for(const k of ['profile','leaves','viewing','frames_per_opening','glass_type','screen_material','fixed_position','tracks','tilt_mode','tilt_arm','tilt_hinges','lock','hinge','rubber_bar','opening_angle','active_leaf','perimeter','slide_direction','hinge_side','opening_direction','color','infill','fixed_panels','fixed_height_mm','fixed_width_mm','panel_measurement_basis','screen','screen_leaves','trim_type','trim_size_cm','lock_left','lock_right']){
     if(t[k]==null||t[k]==='')continue;
     const line=k+'='+String(t[k]);
     if(line.length>120)problems.push('technical_length');
     else notes.push(line);
   }
   if(notes.length>80||notes.some(v=>v.length>120))problems.push('technical_length');
   return {subframe:t.subframe?.status||'none',caseId:'ec-review-v1',sourceSystem:s.system,screen:String(t.screen||q.screens||'none').slice(0,180),
     fixedPanels:String(t.fixed_panels||q.fixed||'none'),unreviewedFields:notes};
 }
 return {assign,groups,materials,rowGroups};
}
function save(db,o,body,build){
 const snapshot=build(db,o,mode);
 if(snapshot.digest!==body.digest)fail(409,'Engineering data changed. Reopen the review.');
 if(!Array.isArray(body.groups)||body.groups.length!==snapshot.groups.length)fail(400,'Review all groups');
 const choices={};
 for(const g of snapshot.groups){
   const selection=body.groups.find(x=>x.key===g.key)?.selected;
   if(!selection||typeof selection!=='object')fail(400,'Missing material group');
   if(g.pinned){
     if(Object.keys(selection).length!==Object.keys(g.selected).length||Object.entries(g.selected).some(([k,r])=>selection[k]?.id!==r.id||selection[k]?.revision!==r.revision))fail(409,'Change HD materials in the work order specifications and renew approvals');
     continue;
   }
   choices[g.key]={};
   for(const [k,r] of Object.entries(selection)){
     if(!g.slots.includes(k)&&!/^accessory[0-9]$/.test(k))fail(400,'Invalid slot');
     if(!r||typeof r.id!=='string'||r.id.length>500||!Number.isSafeInteger(r.revision))fail(400,'Invalid material');
     choices[g.key][k]={id:r.id,revision:r.revision};
   }
 }
 db.run('INSERT OR REPLACE INTO hd_review_config(order_id,project,choices) VALUES(?,?,?)',[o.id,o.project_id,JSON.stringify(choices)]);
 const result=build(db,o,mode);
 if(result.groups.some(g=>!g.valid))fail(409,'Resolve each role with the current HD materials and matching frame and leaf systems');
 return result.digest;
}
module.exports={context,save,mode};
