const {randomUUID}=require('node:crypto');
const {str,parse,encode,fail,setting,setSetting}=require('./certificate-access.cjs');

const fieldTypes=new Set(['text','number','length']);
const standardFields={
  tag:{key:'tag',label:'Tag',ar:'رقم الفتحة / Tag',type:'text'},
  code:{key:'code',label:'Supplier code',ar:'كود المورد',type:'text'},
  width_mm:{key:'width_mm',label:'Width',ar:'العرض',type:'length'},
  height_mm:{key:'height_mm',label:'Height',ar:'الارتفاع',type:'length'},
  length_mm:{key:'length_mm',label:'Length',ar:'الطول',type:'length'},
  count:{key:'count',label:'Count',ar:'العدد',type:'number'},
  finish:{key:'finish',label:'Finish / color',ar:'التشطيب / اللون',type:'text'},
  composition:{key:'composition',label:'Composition',ar:'التكوين',type:'text'},
};
const categorySeeds=[
  ['shutters','Rolling shutter parts','مكونات الشيش الحصيرة',['code'],'manual','Pcs'],
  ['flyscreens','Flyscreen materials','خامات السلك',['code'],'manual','Pcs'],
  ['handrails','Handrail components','مكونات الدرابزين',['code'],'manual','Pcs'],
  ['rail_bases','Base fixations','تثبيت القواعد',['code'],'manual','Pcs'],
  ['top_rails','Top rails','المسكات العلوية',['code'],'manual','Pcs'],
  ['opening','Openings','الفتحات',['tag','width_mm','height_mm','count'],'count','Pcs'],
  ['accessories','Accessories','الإكسسوارات',['code'],'manual','Pcs'],
  ['glass','Glass','الزجاج',['tag','code','composition','width_mm','height_mm','count'],'count','Pcs'],
  ['aluminum','Aluminum profiles','قطاعات ألومنيوم',['code','finish','length_mm','count'],'length','lm'],
  ['steel','Steel profiles','قطاعات حديد',['code','finish','length_mm','count'],'length','lm'],
  ['general','General items','بنود عامة',[],'manual','Pcs'],
];
function initialize(db){
  if(!db.all('PRAGMA table_info(ops_loading_orders)').some(row=>row.name==='transport_data'))db.run("ALTER TABLE ops_loading_orders ADD COLUMN transport_data TEXT NOT NULL DEFAULT '{}'");
  if(!db.all('PRAGMA table_info(ops_manual_loading_orders)').some(row=>row.name==='transport_data'))db.run("ALTER TABLE ops_manual_loading_orders ADD COLUMN transport_data TEXT NOT NULL DEFAULT '{}'");
  db.exec(`CREATE TABLE IF NOT EXISTS company_library_categories(id TEXT PRIMARY KEY,name TEXT NOT NULL,ar TEXT NOT NULL,fields TEXT NOT NULL,calculation TEXT NOT NULL,unit TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS company_library_items(id INTEGER PRIMARY KEY AUTOINCREMENT,category_id TEXT NOT NULL REFERENCES company_library_categories(id),identity_key TEXT NOT NULL,label TEXT NOT NULL,code TEXT NOT NULL DEFAULT '',data TEXT NOT NULL DEFAULT '{}',version INTEGER NOT NULL DEFAULT 1,archived INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(category_id,identity_key));
    CREATE INDEX IF NOT EXISTS company_library_lookup ON company_library_items(category_id,archived,code,label);
    CREATE TABLE IF NOT EXISTS company_vehicle_models(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS company_vehicles(id INTEGER PRIMARY KEY AUTOINCREMENT,plate_key TEXT NOT NULL UNIQUE,plate TEXT NOT NULL,model TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1,archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS company_drivers(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,phone TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1,archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS company_transport_usage(source_key TEXT PRIMARY KEY,vehicle_id INTEGER REFERENCES company_vehicles(id),driver_id INTEGER REFERENCES company_drivers(id),used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS company_transport_rank ON company_transport_usage(vehicle_id,driver_id,used_at);`);
  if(!db.all('PRAGMA table_info(company_vehicles)').some(row=>row.name==='plate_en'))db.run("ALTER TABLE company_vehicles ADD COLUMN plate_en TEXT NOT NULL DEFAULT ''");
  for(const [id,name,ar,keys,calculation,unit] of categorySeeds)db.run('INSERT OR IGNORE INTO company_library_categories(id,name,ar,fields,calculation,unit) VALUES(?,?,?,?,?,?)',[id,name,ar,encode(keys.map(key=>({...standardFields[key],required:id==='accessories'&&key==='code'}))),calculation,unit]);
  for(const model of ['Chevrolet Dabbabah / شيفروليه دبابة','Chevrolet Jumbo 5000','Chevrolet Jumbo 7000','Chevrolet Jumbo 7500','Chevrolet Jumbo 8000','Great Wall Wingle 5','Great Wall Wingle 7'])db.run('INSERT OR IGNORE INTO company_vehicle_models(name) VALUES(?)',[model]);
  if(!setting(db,'company_library_seeded_v1')){
    for(const order of db.all('SELECT id,items,vehicle_plate,driver_name FROM ops_manual_loading_orders')){
      learnItems(db,parse(order.items,[]));rememberTransport(db,order);
    }
    for(const order of db.all('SELECT vehicle_plate,driver_name FROM ops_loading_orders'))rememberTransport(db,order);
    for(const shipment of db.all('SELECT id,data FROM ops_manual_shipments'))rememberTransport(db,parse(shipment.data,{}),'manual:'+shipment.id);
    for(const shipment of db.all('SELECT id,shipment_data FROM ops_loads l WHERE NOT EXISTS(SELECT 1 FROM ops_manual_shipments s WHERE s.linked_load_id=l.id)'))rememberTransport(db,parse(shipment.shipment_data,{}).transport||{},'work:'+shipment.id);
    setSetting(db,'company_library_seeded_v1','1');
  }
}
const normalize=value=>str(value,3000).normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
function categories(db){return db.all('SELECT * FROM company_library_categories ORDER BY rowid').map(row=>({...row,fields:parse(row.fields,[])}));}
function entries(db,query={}){
  const q='%'+str(query.q,200)+'%',category=str(query.category_id,100),limit=Math.max(1,Math.min(200,Number(query.limit)||100));
  return db.all(`SELECT * FROM company_library_items WHERE (?='' OR category_id=?) AND (?=1 OR archived=0) AND (label LIKE ? OR code LIKE ? OR data LIKE ?) ORDER BY CASE WHEN lower(code)=lower(?) THEN 0 WHEN code LIKE ? THEN 1 WHEN label LIKE ? THEN 2 ELSE 3 END,updated_at DESC,id DESC LIMIT ?`,[category,category,query.archived==='1'?1:0,q,q,q,str(query.q,200),str(query.q,200)+'%',str(query.q,200)+'%',limit]).map(row=>({...row,...parse(row.data,{})}));
}
function cleanItem(db,item,{legacy=false,catalogue,snapshot}={}){
  const category_id=str(item.category_id,100)||'general',category=snapshot?.id===category_id?snapshot:(catalogue||categories(db)).find(row=>row.id===category_id);
  if(!category||category.archived&&!legacy)fail(400,'Choose an active item category');
  const label=str(item.label||item.description,3000),code=str(item.code,200),fields={};
  if(!label)fail(400,'Enter an item description');
  if(category_id==='accessories'&&!code&&!legacy)fail(400,'Enter the supplier accessory code');
  for(const field of category.fields){let value=item[field.key]??'';
    if(field.required&&!legacy&&String(value).trim()==='')fail(400,'Required field: '+field.label+' / '+field.ar);
    if(field.type==='number'||field.type==='length'){
      if(value!==''&&(!Number.isFinite(Number(value))||Number(value)<0))fail(400,'Enter a valid non-negative '+field.label);
      value=value===''?'':Number(value);
    }else value=str(value,2000);
    fields[field.key]=value;
  }
  const extras={};for(const key of ['price','unit_price'])if(Object.hasOwn(item,key)){if(item[key]==null||item[key]==='')extras[key]=null;else{const value=Number(item[key]);if(!Number.isFinite(value)||value<0||value>1e8)fail(400,'Enter a valid unit price');extras[key]=value;}}
  for(const key of ['currency','company','brand','supplier'])if(item[key]!=null)extras[key]=str(item[key],300);
  return {category_id,category_snapshot:category,label,code,...fields,...extras};
}
function calculatedQuantity(item){
  const {unitKey}=require('./project-operations/order-quantities.cjs');
  if(item.unit&&unitKey(item.unit)!==unitKey(item.category_snapshot?.unit))return null;
  const mode=item.category_snapshot?.calculation,n=Number(item.count);
  if(mode==='count'&&n>0)return n;
  if(mode==='area'&&n>0&&Number(item.width_mm)>0&&Number(item.height_mm)>0)return n*Number(item.width_mm)*Number(item.height_mm)/1e6;
  if(mode==='length'&&n>0&&Number(item.length_mm)>0)return n*Number(item.length_mm)/1000;
  return null;
}
function saveCategory(db,body){
  const id=str(body.id,100)||randomUUID(),old=db.get('SELECT * FROM company_library_categories WHERE id=?',[id]);
  if(old&&Number(body.version)!==old.version)fail(409,'The category changed. Reload before saving');
  const name=str(body.name,150),ar=str(body.ar,150),unit=str(body.unit,60),calculation=str(body.calculation)||'manual',keys=new Set();
  if(!name||!ar||!unit||!['manual','count','area','length'].includes(calculation))fail(400,'Enter category names, unit and calculation');
  const fields=(body.fields||[]).map(field=>{const key=str(field.key,60);if(!/^[a-z][a-z0-9_]*$/.test(key)||['id','label','unit','quantity','category_id','part_id','category_snapshot','library_id','identity_key','version','archived','updated_at','data','part_caption','quantity_manual','refresh_category','__proto__','constructor'].includes(key)||keys.has(key)||!fieldTypes.has(field.type))fail(400,'Use distinct field keys and valid field types');keys.add(key);return {key,label:str(field.label,150)||key,ar:str(field.ar,150)||field.label||key,type:field.type,required:Boolean(field.required)};});
  if(fields.length>30)fail(400,'Use up to 30 category fields');
  if(calculation!=='manual'&&!(calculation==='count'?['count']:calculation==='area'?['count','width_mm','height_mm']:['count','length_mm']).every(key=>keys.has(key)))fail(400,'Add the fields used by the quantity calculation');
  db.run(`INSERT INTO company_library_categories(id,name,ar,fields,calculation,unit,archived) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,ar=excluded.ar,fields=excluded.fields,calculation=excluded.calculation,unit=excluded.unit,archived=excluded.archived,version=version+1`,[id,name,ar,encode(fields),calculation,unit,body.archived?1:0]);
  return categories(db).find(row=>row.id===id);
}
function saveItem(db,body,{learn=false,catalogue}={}){
  const clean=cleanItem(db,body,{legacy:learn,catalogue}),identity=clean.code?(clean.category_id==='accessories'&&clean.company?'supplier:'+normalize(clean.company)+'|'+normalize(clean.code):'code:'+normalize(clean.code)):'label:'+normalize(clean.label),old=body.library_id||body.id?db.get('SELECT * FROM company_library_items WHERE id=?',[Number(body.library_id||body.id)]):db.get('SELECT * FROM company_library_items WHERE category_id=? AND identity_key=?',[clean.category_id,identity]);
  if(old&&!learn&&Number(body.version)!==old.version)fail(409,'The library item changed. Reload before saving');
  const collision=db.get('SELECT id FROM company_library_items WHERE category_id=? AND identity_key=?',[clean.category_id,identity]);if(collision&&old&&collision.id!==old.id)fail(409,'Another library item already uses this supplier code or description');
  const data={...parse(old?.data,{}),...clean};delete data.category_snapshot;
  if(learn&&old&&old.data===encode(data))return {...clean,id:old.id};
  if(old)db.run('UPDATE company_library_items SET category_id=?,identity_key=?,label=?,code=?,data=?,archived=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[clean.category_id,identity,clean.label,clean.code,encode(data),learn?old.archived:body.archived?1:0,old.id]);
  else db.run('INSERT INTO company_library_items(category_id,identity_key,label,code,data) VALUES(?,?,?,?,?)',[clean.category_id,identity,clean.label,clean.code,encode(data)]);
  if(learn)return {...clean,id:old?.id};
  return entries(db,{category_id:clean.category_id,archived:'1',q:clean.code||clean.label}).find(row=>row.identity_key===identity);
}
function learnItems(db,items){const catalogue=categories(db);for(const item of items)if(str(item.label)){
  // Order row IDs belong to the shipment ledger, never to the library.
  const data={...item};delete data.id;delete data.library_id;
  saveItem(db,data,{learn:true,catalogue});
}}
const driverCode=id=>'DR'+String(id).padStart(3,'0');
function transportDirectory(db){
  return {vehicles:db.all('SELECT * FROM company_vehicles WHERE archived=0 ORDER BY plate'),drivers:db.all('SELECT * FROM company_drivers WHERE archived=0 ORDER BY name,id').map(row=>({...row,code:driverCode(row.id)})),models:db.all('SELECT name FROM company_vehicle_models ORDER BY name').map(row=>row.name),usage:db.all('SELECT vehicle_id,driver_id,COUNT(*) uses,MAX(used_at) last_used FROM company_transport_usage GROUP BY vehicle_id,driver_id')};
}
function rememberTransport(db,body,source){
  const plate=str(body.vehicle_plate,100),name=str(body.driver_name,200),model=str(body.vehicle_model,200),plateKey=normalize(plate).replace(/\s|-/g,'');
  let vehicle=body.vehicle_id?db.get('SELECT * FROM company_vehicles WHERE id=? AND archived=0',[Number(body.vehicle_id)]):null;
  if(vehicle&&normalize(vehicle.plate)!==normalize(plate))vehicle=null;
  if(!vehicle&&plate){vehicle=db.get('SELECT * FROM company_vehicles WHERE plate_key=?',[plateKey]);if(!vehicle){const id=db.run('INSERT INTO company_vehicles(plate_key,plate,model) VALUES(?,?,?)',[plateKey,plate,model]).lastInsertRowid;vehicle={id};}else if(model)db.run('UPDATE company_vehicles SET model=? WHERE id=?',[model,vehicle.id]);}
  if(vehicle&&model&&model!==vehicle.model)db.run('UPDATE company_vehicles SET model=?,version=version+1 WHERE id=?',[model,vehicle.id]);
  if(model)db.run('INSERT OR IGNORE INTO company_vehicle_models(name) VALUES(?)',[model]);
  let driver=body.driver_id?db.get('SELECT * FROM company_drivers WHERE id=? AND archived=0',[Number(body.driver_id)]):null;
  if(driver&&normalize(driver.name)!==normalize(name))driver=null;
  if(!driver&&name){const same=db.all('SELECT * FROM company_drivers WHERE name=? AND archived=0',[name]);if(!body.driver_new&&same.length===1)driver=same[0];else if(!body.driver_new&&same.length>1)fail(400,'Choose the driver by DR code, or explicitly add a new driver');else driver={id:db.run('INSERT INTO company_drivers(name) VALUES(?)',[name]).lastInsertRowid};}
  if(source&&(vehicle||driver))db.run(`INSERT INTO company_transport_usage(source_key,vehicle_id,driver_id) VALUES(?,?,?) ON CONFLICT(source_key) DO UPDATE SET vehicle_id=excluded.vehicle_id,driver_id=excluded.driver_id,used_at=CURRENT_TIMESTAMP`,[source,vehicle?.id||null,driver?.id||null]);
  const english=body.vehicle_plate_en!==undefined?str(body.vehicle_plate_en,100):vehicle?.plate_en||'';
  if(vehicle&&body.vehicle_plate_en!==undefined&&english!==(vehicle.plate_en||''))db.run('UPDATE company_vehicles SET plate_en=?,version=version+1 WHERE id=?',[english,vehicle.id]);
  return {vehicle_plate:plate,vehicle_plate_en:english,driver_name:name,vehicle_id:vehicle?.id||null,driver_id:driver?.id||null,driver_code:driver?driverCode(driver.id):'',vehicle_model:model||vehicle?.model||''};
}
function saveTransport(db,kind,body){
  const table=kind==='vehicle'?'company_vehicles':'company_drivers',old=body.id?db.get('SELECT * FROM '+table+' WHERE id=?',[Number(body.id)]):null;
  if(old&&Number(body.version)!==old.version)fail(409,'This record changed. Reload before saving');
  if(kind==='vehicle'){
    const plate=str(body.plate,100),model=str(body.model,200);if(!plate)fail(400,'Enter a license plate');
    if(old)db.run('UPDATE company_vehicles SET plate=?,plate_key=?,model=?,archived=?,version=version+1 WHERE id=?',[plate,normalize(plate).replace(/\s|-/g,''),model,body.archived?1:0,old.id]);else rememberTransport(db,{vehicle_plate:plate,vehicle_model:model});
    if(old&&Object.hasOwn(body,'plate_en'))db.run('UPDATE company_vehicles SET plate_en=? WHERE id=?',[str(body.plate_en,100),old.id]);else if(Object.hasOwn(body,'plate_en')){const vehicle=db.get('SELECT id FROM company_vehicles WHERE plate_key=?',[normalize(plate).replace(/\s|-/g,'')]);if(vehicle)db.run('UPDATE company_vehicles SET plate_en=? WHERE id=?',[str(body.plate_en,100),vehicle.id]);}
    if(model)db.run('INSERT OR IGNORE INTO company_vehicle_models(name) VALUES(?)',[model]);
  }else{
    const name=str(body.name,200),phone=str(body.phone,100);if(!name)fail(400,'Enter a driver name');
    if(old)db.run('UPDATE company_drivers SET name=?,phone=?,archived=?,version=version+1 WHERE id=?',[name,phone,body.archived?1:0,old.id]);else db.run('INSERT INTO company_drivers(name,phone) VALUES(?,?)',[name,phone]);
  }
  return transportDirectory(db);
}
module.exports={initialize,categories,entries,cleanItem,calculatedQuantity,saveCategory,saveItem,learnItems,transportDirectory,rememberTransport,saveTransport};
