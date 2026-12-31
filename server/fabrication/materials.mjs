import {componentAssemblies} from './summary-components.mjs';
import {applyLeafOperation,operationFields,leafOperation} from './domain/leaf-operation.mjs';
import {createRequire} from 'node:module';
import {profileFor} from './domain/profile-links.mjs';
import {partGroup} from './domain/locale.mjs';
const require=createRequire(import.meta.url),materials=require('../material-library.cjs');
const round=n=>Number(n.toFixed(6));
export function applyMaterials(db,result,row,profiles){
 const groups=new Map(),issues=[];
 const thicknessCache=new Map(),thicknessOf=line=>{if(thicknessCache.has(line.key))return thicknessCache.get(line.key);let value=Number(row.glazingThickness)||null;const composition=line.glass_composition||row.glass_composition;if(composition?.layers?.length){try{value=materials.calculate(db,{...composition,width_mm:line.first,height_mm:line.second,count:1}).thickness_mm;}catch{value=null;}}thicknessCache.set(line.key,value);return value;};
 for(const line of result.lines.filter(l=>l.type==='Profile'&&!l.excluded)){
  const profile=profileFor(profiles,row.system,line.code)||profiles.find(p=>p.code===line.code&&row.design&&result.layout?.parts.some(r=>r.node.system===p.system));
  const key=[profile?.system||row.system,line.code,partGroup(line),line.assembly||'opening'].concat(JSON.stringify(operationFields(line.operating||row))).join('|'),g=groups.get(key)||{profile,quantity:0,length:0,width:0,height:0,role:partGroup(line),assembly:line.assembly,operation:operationFields(line.operating||row),assemblies:new Set()};
  g.assemblies.add(line.assembly||'');
  g.quantity+=line.quantity||0;g.length+=(line.first||0)*(line.quantity||0);if(/horizontal|width/i.test(line.name))g.width+=(line.first||0)*(line.quantity||0);else g.height+=(line.first||0)*(line.quantity||0);groups.set(key,g);
 }
 const seenRules=new Map(),overridden=new Set((row.accessory_choices||[]).map(r=>Number(r.material_id)));
 const matchesCondition=(operation,condition)=>{const m=leafOperation(operation||row);return condition==='tilt-arm'?m.arm:condition==='tilt-45'?m.tilt&&m.tilt_mechanism==='45':condition==='tilt-90'?m.tilt&&m.tilt_mechanism==='90':true;};
 const countFor=(role,condition,assembly)=>{const lines=result.lines.filter(l=>(!assembly||l.assembly===assembly)&&matchesCondition(l.operating||row,condition));return componentAssemblies({...result,lines,opening:{...result.opening,composition:{...result.opening.composition,leaves:undefined}}},role).reduce((n,a)=>n+(Number(a.count)||0),0);};
 const addAccessory=(rule,scope,index)=>{
  try{
   const item=materials.item(db,rule.material_id);if(item.category_id!=='accessories'||!item.code)throw new Error('Choose an accessory with a supplier code');
   if(rule.condition&&!['always','tilt-arm','tilt-45','tilt-90'].includes(rule.condition)&&rule.condition!==row.mechanism&&rule.condition!==scope.role)return;
   const mode=leafOperation(scope.operation||row);if(rule.condition==='tilt-arm'&&!mode.arm||rule.condition==='tilt-45'&&(!mode.tilt||mode.tilt_mechanism!=='45')||rule.condition==='tilt-90'&&(!mode.tilt||mode.tilt_mechanism!=='90'))return;
   let glass=result.lines.filter(l=>!l.excluded&&l.type==='Glazing'&&(scope.role==='frame'?partGroup(l)==='fixedGlass':scope.assemblies?.has(l.assembly)||scope.role==='opening'));
   const bounded=rule.minimum_glazing_mm!=null||rule.maximum_glazing_mm!=null;
   if(bounded){if(glass.some(l=>thicknessOf(l)==null)){issues.push('Set glazing thickness for accessory '+item.code);return;}glass=glass.filter(l=>(rule.minimum_glazing_mm==null||thicknessOf(l)>=rule.minimum_glazing_mm)&&(rule.maximum_glazing_mm==null||thicknessOf(l)<=rule.maximum_glazing_mm));if(!glass.length)return;}
   const glassPerimeter=glass.reduce((sum,l)=>sum+2*((l.first||0)+(l.second||0))*(l.quantity||0)/1000,0);
   const profileScope=!rule.scope||rule.scope==='profile_assembly',scopeRole=profileScope?scope.role:rule.scope,whole=scopeRole==='opening',assembly=profileScope?scope.assembly:undefined,assemblyCount=whole?1:countFor(scopeRole,rule.condition,assembly),ruleKey=JSON.stringify([rule.material_id,rule.basis,rule.condition||'always',rule.minimum_glazing_mm,rule.maximum_glazing_mm,scopeRole,assembly||scopeRole]);if(seenRules.has(ruleKey)){if(seenRules.get(ruleKey)!==Number(rule.quantity??1))issues.push('Conflicting accessory defaults: '+item.code);return;}seenRules.set(ruleKey,Number(rule.quantity??1));
   const scopedLines=result.lines.filter(l=>l.type==='Profile'&&!l.excluded&&(profileScope?partGroup(l)===scopeRole&&(!assembly||l.assembly===assembly):partGroup(l)===scopeRole)&&matchesCondition(l.operating||row,rule.condition)),length=whole?2*(Number(row.width)+Number(row.height)):scopedLines.reduce((n,l)=>n+(l.assembly_first??l.first)*(l.quantity||0),0),horizontal=whole?2*Number(row.width):scopedLines.filter(l=>/horizontal|width|rail|head/i.test(l.keyName||l.name)).reduce((n,l)=>n+(l.assembly_first??l.first)*(l.quantity||0),0);
   const basis=rule.basis||'opening',linear=['perimeter','glass_perimeter','horizontal','vertical'].includes(basis),value=({opening:1,leaf:countFor('leaf',rule.condition,assembly),corner:(whole?countFor('frame',rule.condition)+countFor('leaf',rule.condition)+countFor('screen',rule.condition):assemblyCount)*4,joint:assemblyCount*8,perimeter:length/1000,glass_perimeter:glassPerimeter,horizontal:horizontal/1000,vertical:(length-horizontal)/1000})[basis]||0;
   const quantity=value*Number(rule.quantity??1),key='library-accessory-'+index;if(!quantity)return;
   result.lines.push({key,type:'Accessory',group:'other',name:item.label,nameEn:item.label,nameAr:item.label,code:item.code,quantity:linear?1:quantity,total:linear?Number(row.quantity):quantity*Number(row.quantity),first:linear?quantity*1000:null,totalLength:linear?quantity*1000*Number(row.quantity):undefined,assembly:scope.assembly||'opening',unit:linear?'lm':item.unit||'pcs',source:item.source_url||item.source||'Company accessories library',issues:[],material_id:item.id,operating:scope.operation,price:item.price??item.unit_price??null,currency:item.currency||'EGP'});
  }catch(error){if(rule.required!==false)issues.push(error.message);}
 };
 let ruleIndex=0;
 for(const group of groups.values())for(const rule of group.profile?.accessory_rules||[])if(!overridden.has(Number(rule.material_id)))addAccessory(rule,group,ruleIndex++);
 for(const choice of row.accessory_choices||[])addAccessory({...choice,scope:'opening'},{role:'opening',quantity:1,length:2*(Number(row.width)+Number(row.height)),width:2*Number(row.width),height:2*Number(row.height),assembly:'opening'},ruleIndex++);
 result.issues.push(...issues);
 applyLeafOperation(result,row);
 const costLines=[];let complete=true;const currencies=new Set(),notices=[];
 for(const l of result.lines.filter(l=>!l.excluded)){
  if(l.type==='Profile'){
   const p=profileFor(profiles,row.system,l.code)||profiles.find(p=>p.code===l.code&&row.design&&result.layout?.parts.some(r=>r.node.system===p.system)),length=(l.first||0)*(l.total||0)/1000;
   const weight=p?.property_sources?.weight_per_meter?.kind==='catalogue'?Number(p.properties.weight_per_meter):null,kg=weight==null?null:length*weight,price=p?.properties?.price_per_kilo==null||p?.properties?.price_per_kilo===''?null:Number(p.properties.price_per_kilo),perMeter=p?.properties?.price_per_meter==null||p?.properties?.price_per_meter===''?null:Number(p.properties.price_per_meter);
   const cost=perMeter!=null?length*perMeter:kg!=null&&price!=null?kg*price:null;
   if(cost==null){complete=false;notices.push(weight==null?'Catalogue weight missing: '+l.code:'Material price missing: '+l.code);}
   const currency=row.currency||'EGP';if(cost!=null)currencies.add(currency);
   costLines.push({kind:'profile',code:l.code,label:l.name,length_m:round(length),weight_per_meter:weight,weight_kg:kg==null?null:round(kg),price:perMeter??price,unit:perMeter!=null?'lm':'kg',cost:cost==null?null:round(cost),currency,weight_source:p?.property_sources?.weight_per_meter||null});
  }else if(l.type==='Glazing'){
   const composition=l.glass_composition||row.glass_composition;
   if(composition?.layers?.length){try{
    const p=profileFor(profiles,row.system,row.bead||row.leaf||row.frame),glass=materials.calculate(db,{...composition,width_mm:l.first,height_mm:l.second,count:l.total,minimum_glazing_mm:l.glazing_limits?.minimum_glazing_mm??p?.calculation?.minimum_glazing_mm,maximum_glazing_mm:l.glazing_limits?.maximum_glazing_mm??p?.calculation?.maximum_glazing_mm});
    l.glass_composition=glass;l.glass_spec=glass.description;result.issues.push(...glass.issues.filter(s=>!s.startsWith('Missing price:')));notices.push(...glass.issues.filter(s=>s.startsWith('Missing price:')));
    costLines.push({kind:'glass',label:glass.description,area_m2:glass.area_m2,cost:glass.total,currency:glass.currency,details:glass.lines});if(!glass.priced)complete=false;else currencies.add(glass.currency);
   }catch(error){result.issues.push(error.message);complete=false;}}
   else {complete=false;notices.push('Choose a structured glass composition for '+l.name);}
  }else if(l.type==='Accessory'){
   let item=l.material_id?materials.item(db,l.material_id):null;
   if(!item){const hits=db.all("SELECT id FROM company_library_items WHERE category_id='accessories' AND code=? AND archived=0 ORDER BY id LIMIT 10",[l.code]);if(hits.length===1)item=materials.item(db,hits[0].id);else if(hits.length>1){const candidates=hits.map(h=>materials.item(db,h.id)).filter(p=>p.system===row.system);if(candidates.length===1)item=candidates[0];else notices.push('Choose the accessory supplier for code '+l.code);}}
   const price=item?.price??item?.unit_price??null,qty=l.totalLength!=null?l.totalLength/1000:l.total,currency=item?.currency||row.currency||'EGP';
   costLines.push({kind:'accessory',label:l.name,code:l.code,quantity:qty,unit:l.totalLength!=null?'lm':l.unit,price,cost:price==null?null:round(qty*Number(price)),currency});if(price==null)complete=false;else currencies.add(currency);
  }
 }
 if(currencies.size>1){complete=false;notices.push('Convert material prices to one currency before adding totals');}
 const specs=[...new Set(result.lines.filter(l=>l.type==='Glazing'&&l.glass_spec).map(l=>l.glass_spec))];if(specs.length)result.opening.glass=specs.join(' | ');
 result.costing={complete,currency:[...currencies][0]||row.currency||'EGP',total:complete?round(costLines.reduce((n,l)=>n+(l.cost||0),0)):null,known_total:currencies.size<=1?round(costLines.reduce((n,l)=>n+(l.cost||0),0)):null,lines:costLines,notices:[...new Set(notices)],weight_kg:round(costLines.reduce((n,l)=>n+(l.weight_kg||0),0)),weight_complete:costLines.filter(l=>l.kind==='profile').every(l=>l.weight_kg!=null)};
 return result;
}
