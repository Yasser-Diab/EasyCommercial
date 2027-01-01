'use strict';
const {parse}=require('../certificate-access.cjs');
const {unitKey}=require('./order-quantities.cjs');
const {configuration}=require('./manual-opening-parts.cjs');

// One confirmed manual receipt can contain both mapped work and loose cargo.
// The mapped portion already has a matching physical load in ops_loads.
function manualTakeoff(db,projects,from,to,includeBalances=false){
  const scoped=new Map(projects.map(p=>[p.id,p]));
  const receipts=db.all(`SELECT s.id,s.loading_order_id,s.loading_date,s.linked_load_id,
      COALESCE((SELECT reference FROM document_edit_history WHERE kind='manual_delivery' AND document_id=s.id AND is_correction=1 ORDER BY id DESC LIMIT 1),s.reference) note,
      json_extract(s.data,'$.items') items,m.project_id,m.reference,o.source_document_id
    FROM ops_manual_shipments s JOIN ops_manual_loading_orders m ON m.id=s.loading_order_id
    LEFT JOIN ops_orders o ON o.id=m.work_order_id
    WHERE m.project_id IN (SELECT value FROM json_each(?)) AND (? IS NULL OR s.loading_date<=?)
    ORDER BY s.loading_date,s.id`,[JSON.stringify([...scoped.keys()]),to,to]);
  const totals=new Map(),rows=[];
  for(const receipt of receipts){
    const project=scoped.get(receipt.project_id);
    if(project.details.invoice_modes?.[receipt.source_document_id])continue;
    for(const item of parse(receipt.items,[])){
      if(item.part_id&&receipt.linked_load_id)continue;
      const key=receipt.loading_order_id+':'+item.id;
      const shipped=Number(item.quantity);
      let quantity=shipped;
      const components={};
      if(item.shipment_parts?.length){
        const required=configuration(item)||{};
        const done=totals.get(key)||{};
        const complete=()=>Math.min(...Object.keys(required).filter(k=>required[k]>0).map(k=>Math.floor((done[k]||0)/required[k])));
        const previous=complete();
        for(const part of item.shipment_parts){
          const k=part.component_kind;
          done[k]=(done[k]||0)+part.quantity;
          components[part.kind]=(components[part.kind]||0)+part.quantity;
        }
        totals.set(key,done);
        if(Number.isFinite(previous))quantity=Math.max(0,complete()-previous);
      }else if(configuration(item)){
        const done=totals.get(key)||{};
        for(const [k,value] of Object.entries(configuration(item)))done[k]=(done[k]||0)+value*quantity;
        totals.set(key,done);
      }
      if(from&&receipt.loading_date<from)continue;
      const unit=unitKey(item.unit),count=unit==='Pcs'?quantity:null;
      const width=item.width_mm||null,height=item.height_mm||null;
      rows.push({key:'manual-'+receipt.id+':'+item.id,project_id:project.id,project:project.name,project_code:project.code,customer:project.customer,
        description:[item.label,item.location].filter(Boolean).join(' · '),tag:item.tag||'',category:item.category_id,unit,quantity,count,
        ...(includeBalances?{loadedByKind:{...totals.get(key)}}:{}),
        order:receipt.reference,loading_references:[receipt.note],manual:true,components,width_mm:width,height_mm:height,
        estimated_area:width&&height&&count!=null?count*width*height/1e6:unit==='m²'?quantity:null});
    }
  }
  return rows;
}
module.exports={manualTakeoff};
