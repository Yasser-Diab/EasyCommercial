const fs=require('node:fs'),path=require('node:path');
const {str,parse,encode,fail}=require('./certificate-access.cjs');
const identity=value=>String(value||'').normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g,' ');
const amount=(v,label,{optional=false,min=0,max=1e9}={})=>{if(v==null||v===''){if(optional)return null;fail(400,'Enter '+label);}const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)fail(400,'Invalid '+label);return n;};
function initialize(db){
 db.exec(`CREATE TABLE IF NOT EXISTS company_material_preferences(scope_key TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
 if(db.get("SELECT value FROM app_settings WHERE key='company_material_seed_209'")?.value==='1')return;
 for(const [id,name,ar] of [['spacers','Double-glazing spacers','اسبيسر الدبل'],['interlayers','Lamination interlayers','طبقات التصفيح PVB']])db.run('INSERT OR IGNORE INTO company_library_categories(id,name,ar,fields,calculation,unit) VALUES(?,?,?,?,?,?)',[id,name,ar,'[]','manual',id==='spacers'?'lm':'m²']);
 const products=JSON.parse(fs.readFileSync(path.join(__dirname,'fabrication/data/glass-products.json'),'utf8'));
 for(const p of products.items){
  const key='material:'+p.key;
  if(db.get('SELECT id FROM company_library_items WHERE category_id=? AND identity_key=?',[p.category_id,key]))continue;
  const value={...p,unit:p.category_id==='spacers'?'lm':'m²',price:null,currency:'EGP',supplier:'',price_date:'',material_record:true};
  db.run('INSERT INTO company_library_items(category_id,identity_key,label,code,data) VALUES(?,?,?,?,?)',[p.category_id,key,p.label,p.reference||'',encode(value)]);
 }
 const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'fabrication/data/catalogue.json'),'utf8'));
 seedAccessories(db,baseline.accessories.map(p=>({system:p[1],code:p[2],label:p[3],ar:p[13],source:p[9],unit:/gasket|pile|rubber|seal/i.test(p[3])?'lm':p[8]||'pcs'})));
 db.run("INSERT OR REPLACE INTO app_settings(key,value) VALUES('company_material_seed_209','1')");
}
function entries(db,query={}){
 const category=['glass','spacers','interlayers'].includes(query.category_id)?query.category_id:'glass',q='%'+str(query.q,200)+'%';
 return db.all('SELECT * FROM company_library_items WHERE category_id=? AND archived=0 AND (label LIKE ? OR code LIKE ? OR data LIKE ?) ORDER BY label,id LIMIT 2000',[category,q,q,q]).map(row=>({...parse(row.data,{}),id:row.id,version:row.version,label:row.label,reference:parse(row.data,{}).reference||row.code,code:row.code,category_id:row.category_id}));
}
function item(db,id){const row=db.get('SELECT * FROM company_library_items WHERE id=? AND archived=0',[Number(id)]);if(!row)fail(400,'Choose an active library material');return {...parse(row.data,{}),id:row.id,label:row.label,code:row.code,category_id:row.category_id};}
function save(db,body){return db.transaction(()=>{
 const category_id=str(body.category_id),old=body.id?db.get('SELECT * FROM company_library_items WHERE id=?',[Number(body.id)]):null;
 if(!['glass','spacers','interlayers'].includes(category_id))fail(400,'Choose a material category');
 if(old&&old.version!==Number(body.version))fail(409,'The material changed. Reload before saving');
 const label=str(body.label,500);if(!label)fail(400,'Enter a material description');
 const allowed=['company','brand','reference','color','treatment','coating','coating_face','supplier','currency','price_date','material','gas','availability','source_url','source_region','processing_note','interlayer_type','reference_composition'];
 const value={...parse(old?.data,{}),material_record:true,category_id,label};
 if(old&&old.label!==label)delete value.label_ar;
 for(const k of allowed)if(Object.hasOwn(body,k))value[k]=str(body[k],k==='processing_note'?2000:500);
 for(const k of ['thickness_mm','width_mm','price','edge_inset_mm','waste_percent','stock_width_mm','stock_height_mm','light_transmission_percent','solar_factor','ug_value'])if(Object.hasOwn(body,k))value[k]=amount(body[k],k,{optional:true,max:k==='price'?1e8:k.startsWith('stock_')?100000:1000});
 for(const k of ['igu_only','requires_tempering'])if(Object.hasOwn(body,k))value[k]=body[k]===true;
 if(value.price!=null&&!value.currency)value.currency='EGP';
 if(value.price!=null&&!(Number(category_id==='spacers'?value.width_mm:value.thickness_mm)>0))fail(400,'Specify the material thickness / cavity width before saving its unit price');
 value.unit=category_id==='spacers'?'lm':'m²';
 const code=value.reference||'';
 if(old)db.run('UPDATE company_library_items SET label=?,code=?,data=?,archived=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[label,code,encode(value),body.archived?1:0,old.id]);
 else db.run('INSERT INTO company_library_items(category_id,identity_key,label,code,data) VALUES(?,?,?,?,?)',[category_id,'material:custom:'+require('node:crypto').randomUUID(),label,code,encode(value)]);
 return {saved:true};
});}
const rounded=n=>Number(n.toFixed(6));
function calculate(db,body){
 const width=amount(body.width_mm,'glass width',{min:.01,max:100000})/1000,height=amount(body.height_mm,'glass height',{min:.01,max:100000})/1000,count=amount(body.count??1,'glass count',{min:1,max:100000});
 if(!Number.isInteger(count))fail(400,'Glass count must be a whole number');
 if(!Array.isArray(body.layers)||body.layers.length<1||body.layers.length>30)fail(400,'Add 1–30 glass composition layers');
 const area=width*height*count,lines=[],issues=[],currencies=new Set();let thickness=0,previous='',panes=0,complete=true;
 for(const [i,layer] of body.layers.entries()){
  const material=item(db,layer.material_id),kind=({glass:'pane',spacers:'spacer',interlayers:'interlayer'})[material.category_id];
  if(!kind)fail(400,'Only glass, spacers and interlayers belong in a glass composition');
  if(i===0&&kind!=='pane'||i===body.layers.length-1&&kind!=='pane'||kind==='pane'&&previous==='pane'||kind!=='pane'&&previous!=='pane')fail(400,'Place a spacer or an interlayer between glass panes');
  const dimension=amount(layer.thickness_mm??(kind==='spacer'?material.width_mm:material.thickness_mm),kind+' thickness',{min:.01,max:200});
  if(material.thickness_mm!=null&&kind!=='spacer'&&Math.abs(dimension-Number(material.thickness_mm))>.00001)fail(400,'The thickness differs from the selected material variant');
  if(kind==='spacer'&&material.width_mm!=null&&dimension!==Number(material.width_mm))fail(400,'The cavity width differs from the selected spacer');
  thickness+=dimension;if(kind==='pane')panes++;
  const inset=kind==='spacer'?amount(layer.edge_inset_mm??material.edge_inset_mm??0,'spacer inset',{max:100})/1000:0;
  if(kind==='spacer'&&(width<=2*inset||height<=2*inset))fail(400,'Spacer inset exceeds the glass dimensions');
  const net=kind==='spacer'?2*(width+height-4*inset)*count:area;
  const waste=amount(layer.waste_percent??material.waste_percent??0,'material allowance',{max:1000});
  const quantity=net*(1+waste/100),price=amount(layer.price??material.price,'unit price',{optional:true}),currency=str(layer.currency||material.currency||'EGP',10);
  if(price==null){complete=false;issues.push('Missing price: '+material.label);}else currencies.add(currency);
  if(kind==='pane'&&material.igu_only&&!body.layers.some(x=>{try{return item(db,x.material_id).category_id==='spacers';}catch{return false;}}))issues.push(material.label+' requires an insulated glazing unit');
  if(kind==='pane'&&material.requires_tempering&&str(layer.treatment||material.treatment)!=='tempered')issues.push(material.label+' requires the specified tempered version');
  lines.push({kind,material_id:material.id,label:material.label,company:material.company,brand:material.brand,reference:material.reference,color:material.color,thickness_mm:dimension,treatment:layer.treatment||material.treatment||'annealed',coating_face:layer.coating_face||material.coating_face||'',source_url:material.source_url,unit:kind==='spacer'?'lm':'m²',net_quantity:rounded(net),quantity:rounded(quantity),price,currency,cost:price==null?null:rounded(quantity*price)});
  previous=kind;
 }
 if(!panes)fail(400,'Add at least one glass pane');
 if(currencies.size>1){complete=false;issues.push('Use one currency or enter converted prices before adding costs');}
 const min=amount(body.minimum_glazing_mm,'minimum glazing thickness',{optional:true}),max=amount(body.maximum_glazing_mm,'maximum glazing thickness',{optional:true});
 if(min!=null&&thickness<min||max!=null&&thickness>max)issues.push('The glass composition does not fit the selected profile / bead / gasket');
 return {width_mm:width*1000,height_mm:height*1000,count,area_m2:rounded(area),thickness_mm:rounded(thickness),lines,issues,priced:complete,currency:[...currencies][0]||'EGP',total:complete?rounded(lines.reduce((n,l)=>n+(l.cost||0),0)):null,description:lines.map(l=>l.kind==='spacer'?l.thickness_mm+' mm '+(item(db,l.material_id).gas||'air')+' gap':l.kind==='interlayer'?l.thickness_mm+' mm '+(l.brand||'PVB'):[l.thickness_mm+' mm',l.company,l.reference,l.color,l.treatment].filter(Boolean).join(' ')).join(' / ')};
}
function preferenceKey(body){return encode([identity(str(body.customer,200)),identity(str(body.project,200)),str(body.system,200),str(body.role,80)]);}
function preferences(db,body){const value=db.get('SELECT * FROM company_material_preferences WHERE scope_key=?',[preferenceKey(body)]);if(value)return {...parse(value.data,{}),version:value.version};if(body.project){const inherited=preferences(db,{...body,project:''});return {...inherited,version:0,inherited:!!inherited.choices.length};}return {choices:[],version:0};}
function remember(db,body){
 const key=preferenceKey(body);if(!body.customer&&!body.project)fail(400,'Choose a customer or project before remembering accessory choices');
 const choices=(body.choices||[]).map(c=>{const p=item(db,c.material_id);if(p.category_id!=='accessories')fail(400,'Choose an accessory from the global library');return {material_id:p.id,quantity:amount(c.quantity??1,'accessory quantity'),basis:['opening','leaf','perimeter'].includes(c.basis)?c.basis:'opening'};});
 if(choices.length>100)fail(400,'Choose up to 100 accessory alternatives');
 const old=db.get('SELECT version FROM company_material_preferences WHERE scope_key=?',[key]);if((old?.version||0)!==Number(body.version||0))fail(409,'Preferences changed. Reload before saving');
 db.run('INSERT INTO company_material_preferences(scope_key,data) VALUES(?,?) ON CONFLICT(scope_key) DO UPDATE SET data=excluded.data,version=version+1,updated_at=CURRENT_TIMESTAMP',[key,encode({choices})]);return preferences(db,body);
}
function accessoryRules(db,rules){
 if(rules==null)return [];
 if(!Array.isArray(rules)||rules.length>100)fail(400,'Add up to 100 profile accessory rules');
 return rules.map(rule=>{const accessory=item(db,rule.material_id);if(accessory.category_id!=='accessories'||!accessory.code)fail(400,'Choose an accessory with its supplier code');
  const basis=['opening','leaf','corner','joint','perimeter','glass_perimeter','horizontal','vertical'].includes(rule.basis)?rule.basis:'opening';
  return {scope:['opening','frame','leaf','fixed','screen','profile_assembly'].includes(rule.scope)?rule.scope:'profile_assembly',material_id:accessory.id,basis,quantity:amount(rule.quantity??1,'accessory multiplier'),required:rule.required!==false,condition:['always','hinged','sliding','fixed','screen','tilt-arm','tilt-45','tilt-90'].includes(rule.condition)?rule.condition:'always',minimum_glazing_mm:amount(rule.minimum_glazing_mm,'minimum glazing thickness',{optional:true,max:200}),maximum_glazing_mm:amount(rule.maximum_glazing_mm,'maximum glazing thickness',{optional:true,max:200})};
 });
}
function seedAccessories(db,items){
 for(const entry of items){if(!entry.code||!entry.label||!entry.system)continue;const company=entry.company||(/Alumil/i.test(entry.system)?'Alumil':/Volcano|Dawlia/i.test(entry.system)?'Dawlia 21':/P\.?S/i.test(entry.system)?'P.S Alsalam':/TANGO|JUMBO|Sonata|Tempo|Rock|Samba/i.test(entry.system)?'Sherif Ali Hassan':'');const key=company?'supplier:'+identity(company)+'|'+identity(entry.code):'code:'+identity(entry.code);const old=db.get("SELECT id FROM company_library_items WHERE category_id='accessories' AND identity_key=?",[key]);if(old)continue;
  db.run('INSERT INTO company_library_items(category_id,identity_key,label,code,data) VALUES(?,?,?,?,?)',['accessories',key,entry.ar||entry.label,entry.code,encode({category_id:'accessories',label:entry.ar||entry.label,code:entry.code,company,unit:entry.unit||'pcs',system:entry.system,source:entry.source,source_url:entry.source,material_record:false,price:null})]);
 }
}
module.exports={initialize,entries,save,item,calculate,preferences,remember,accessoryRules,seedAccessories};
