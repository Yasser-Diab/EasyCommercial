const {fail}=require('../certificate-access.cjs');
const kinds=['frames','leaves','blades','screens','fixed'];
const labels={frames:['حلق','Frame'],leaves:['ضلفة','Leaf'],blades:['سكينة','Blade'],screens:['ضلفة سلك','Flyscreen'],fixed:['جزء ثابت','Fixed panel']};
function configuration(item){
 if(item.category_id!=='opening'||item.part_id||item.detached_work_component)return null;
 // Existing area/length-based manual lines retain their original quantity
 // semantics; only physical opening counts use the component matrix.
 if(item.unit&&require('./order-quantities.cjs').unitKey(item.unit)!=='Pcs')return null;
 const defaults={frames:1,leaves:1,blades:0,screens:0,fixed:0},result={};
 for(const kind of kinds){const n=Number(item.opening_parts?.[kind]??defaults[kind]);if(!Number.isInteger(n)||n<0||n>100)fail(400,'Opening component counts must be whole numbers from 0 to 100');result[kind]=n;}
 if(!Object.values(result).some(n=>n>0))fail(400,'Define at least one component for this opening');
 return result;
}
const id=(row,kind)=>'manual-opening:'+row+':'+kind;
function totals(db,planId,exclude=null,through=null){
 const parameters=[planId,exclude,exclude,through,through];
 const legacy=new Map(db.all(`SELECT l.row_id,SUM(l.quantity) quantity FROM ops_manual_shipment_lines l JOIN ops_manual_shipments s ON s.id=l.shipment_id WHERE s.loading_order_id=? AND (? IS NULL OR s.id<>?) AND (? IS NULL OR s.id<=?) AND NOT EXISTS(SELECT 1 FROM ops_manual_shipment_parts p WHERE p.shipment_id=l.shipment_id AND p.row_id=l.row_id) GROUP BY l.row_id`,parameters).map(r=>[r.row_id,Number(r.quantity)]));
 const parts=new Map(db.all(`SELECT p.row_id,p.kind,SUM(p.quantity) quantity FROM ops_manual_shipment_parts p JOIN ops_manual_shipments s ON s.id=p.shipment_id WHERE s.loading_order_id=? AND (? IS NULL OR s.id<>?) AND (? IS NULL OR s.id<=?) GROUP BY p.row_id,p.kind`,parameters).map(r=>[id(r.row_id,r.kind),Number(r.quantity)]));
 return {legacy,parts};
}
function balances(item,done){
 const config=configuration(item);if(!config)return null;
 return kinds.filter(kind=>config[kind]>0).map(kind=>{const loaded=(done.legacy.get(item.id)||0)*config[kind]+(done.parts.get(id(item.id,kind))||0),required=Number(item.quantity)*config[kind];return {part_id:id(item.id,kind),row_id:item.id,order_item_id:'manual-opening:'+item.id,kind:kind==='leaves'?'other':kind==='blades'?'sliding_blades':kind,component_kind:kind,component_label:labels[kind],label:labels[kind][1],description:item.label,tag:item.tag,location:item.location||'',notes:item.notes||'',width_mm:item.width_mm,height_mm:item.height_mm,unit:'Pcs',integer:true,custom:false,required,loaded,remaining:Math.max(0,required-loaded),per_opening:config[kind]};});
}
function completed(item,done){const parts=balances(item,done);return parts?Math.min(Number(item.quantity),...parts.map(p=>Math.floor((p.loaded+1e-8)/p.per_opening))):done.legacy.get(item.id)||0;}
module.exports={kinds,labels,configuration,id,totals,balances,completed};
