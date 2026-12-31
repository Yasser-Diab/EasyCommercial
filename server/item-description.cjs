// Isolate each dimension so mixed Arabic/Latin descriptions keep width first.
function dimensionalDescription(item,locale='en',unit='mm'){
  const {size,label:unitName}=require('./project-operations/lengths.cjs').lengths(unit,locale);
  const label=String(item.label||item.description||''),width=item.width_mm,height=item.height_mm;
  if(!(Number(width)>0&&Number(height)>0))return label;
  const fmt=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:6,useGrouping:false}).format(size(value));
  return label+' ('+(locale==='ar'?'\u2067':'\u2066')+'\u2066'+fmt(width)+'\u2069 × \u2066'+fmt(height)+'\u2069 '+unitName+'\u2069)';
}
function itemDescription(item,locale='en',unit='mm'){
  const {size,label:unitName}=require('./project-operations/lengths.cjs').lengths(unit,locale);
  const text=dimensionalDescription(item,locale,unit);
  const details=(item.category_snapshot?.fields||[]).filter(field=>!['tag','code','width_mm','height_mm','count'].includes(field.key)&&item[field.key]!==''&&item[field.key]!=null).map(field=>{
    const value=item[field.key],label=locale==='ar'?field.ar:field.label;
    return label+': '+(field.type==='length'?size(value)+' '+unitName:value);
  });
  return text+(item.code?'\n'+String(item.code):'')+(details.length?'\n'+details.join(' · '):'');
}
function dimensionalTotals(items){
  const totals=new Map(),{unitKey}=require('./project-operations/order-quantities.cjs');
  for(const item of items){if(unitKey(item.unit)!=='Pcs')continue;const quantity=Number(item.quantity)||0;
    if(Number(item.width_mm)>0&&Number(item.height_mm)>0)totals.set('m²',(totals.get('m²')||0)+quantity*item.width_mm*item.height_mm/1e6);
    if(Number(item.length_mm)>0)totals.set('l.m',(totals.get('l.m')||0)+quantity*item.length_mm/1000);
  }
  return totals;
}
module.exports={dimensionalDescription,itemDescription,dimensionalTotals};
