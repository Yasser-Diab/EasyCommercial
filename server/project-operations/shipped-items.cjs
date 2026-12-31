// Only complete delivered openings leave the active fabrication list. A missing site
// accessory keeps its opening active; shared parts apply to every linked opening.
function partition(order){
  const {applies,deliveredAccessory}=require('./shutter-accessories.cjs');
  const active=[],shipped=[],byItem=new Map();
  for(const part of order.parts)for(const id of new Set([part.order_item_id,...(part.related_order_item_ids||[])])){
    if(!id||!(part.required>0))continue;const parts=byItem.get(id)||[];parts.push(part);byItem.set(id,parts);
  }
  for(const item of order.items){
    const parts=byItem.get(item.id)||[];
    const amount=item.specification.category==='accessories'?deliveredAccessory(item,order.parts,order.items):parts.length?
      Math.min(item.quantity,...parts.map(part=>Math.floor((part.loaded+1e-8)/(part.required/item.quantity)))):0;
    if(amount>0)shipped.push({...item,quantity:amount});
    if(item.quantity>amount+1e-8)active.push({...item,quantity:item.quantity-amount});
  }
  return {active,shipped};
}
module.exports={partition};
