const {parse,fail}=require('../certificate-access.cjs');

const modes={
  building_display:['auto','column','hidden'],
  variation_display:['column','description'],
  shipped_items:['omit','append'],
};
function settings(order,options={}){
  const saved=parse(order.output_settings,{})||{};
  const result={};
  for(const [key,allowed] of Object.entries(modes)){
    if(options[key]!=null&&!allowed.includes(options[key]))fail(400,'Invalid order report option '+key);
    result[key]=options[key]??(allowed.includes(saved[key])?saved[key]:allowed[0]);
  }
  return result;
}

const clean=v=>String(v??'').trim();
const buildingOf=spec=>clean(spec.technical.building)||clean(spec.technical.building_unit);
function layout(items,projectBuilding,options){
  const buildings=items.filter(r=>r.specification.category!=='accessories').map(r=>buildingOf(r.specification));
  const any=buildings.some(Boolean);
  const fallback=any?'':clean(projectBuilding);
  const shared=any&&buildings.every(v=>v===buildings[0])?buildings[0]:fallback;
  const column=options.building_display==='column'||(options.building_display==='auto'&&!shared);
  return {
    header:options.building_display==='auto'?shared:'',
    building:spec=>column?buildingOf(spec)||fallback:'',
    location:spec=>{
      const t=spec.technical;
      const values=[clean(t.floor),clean(t.room)||clean(t.floor_apartment)];
      return [...new Set(values.filter(v=>v&&v!==buildingOf(spec)))].join(' / ');
    },
    inline:options.variation_display==='description',
  };
}

// Bucket identical sets first. For each potential varying field, compare ALL
// other values to form candidates. A-B and B-C matching on different fields
// must never imply that A, B and C can share one set of specifications.
function openingGroups(items,describe){
  const families=new Map(),groups=[];
  items.forEach((item,index)=>{
    const spec=item.specification,integrated=spec.technical.integrated;
    const family=JSON.stringify([spec.category,spec.system,integrated?.category,integrated?.system]);
    if(!families.has(family))families.set(family,[]);
    families.get(family).push({...item,index,fields:describe(spec)});
  });
  for(const family of families.values()){
    const keys=[...new Set(family.flatMap(r=>[...r.fields.keys()]))];
    const values=new Map(),exact=new Map();
    const token=field=>{
      if(!field)return 0;
      if(!values.has(field.identity))values.set(field.identity,values.size+1);
      return values.get(field.identity);
    };
    for(const row of family){
      const ids=keys.map(k=>token(row.fields.get(k))),signature=ids.join(',');
      if(!exact.has(signature))exact.set(signature,{ids,rows:[]});
      exact.get(signature).rows.push(row);
    }
    const variants=[...exact.values()],candidates=[];
    for(let i=0;i<keys.length;i++){
      if(variants.every(v=>v.ids[i]===variants[0].ids[i]))continue;
      const partitions=new Map();
      for(const variant of variants){
        const ids=variant.ids.slice();
        ids[i]=-1;
        const signature=ids.join(',');
        if(!partitions.has(signature))partitions.set(signature,[]);
        partitions.get(signature).push(variant);
      }
      for(const bucket of partitions.values())if(bucket.length>1)candidates.push({key:keys[i],bucket});
    }
    const used=new Set();
    function add(bucket,key){
      const rows=bucket.flatMap(v=>v.rows).sort((a,b)=>a.index-b.index);
      const variable=key&&rows.find(r=>r.fields.has(key)).fields.get(key);
      const common=[...rows[0].fields].filter(([k])=>k!==key).map(([,v])=>[v.label,v.value]);
      groups.push({index:rows[0].index,spec:rows[0].specification,items:rows,common,variable});
      bucket.forEach(v=>used.add(v));
    }
    for(const {key,bucket} of candidates.sort((a,b)=>b.bucket.length-a.bucket.length)){
      const available=bucket.filter(v=>!used.has(v));
      if(available.length>1)add(available,key);
    }
    for(const variant of variants)if(!used.has(variant))add([variant],null);
  }
  return groups.sort((a,b)=>a.index-b.index);
}

module.exports={settings,layout,openingGroups};
