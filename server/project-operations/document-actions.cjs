// Use registered route templates, never a caller-supplied document type or
// version. Read, preview and release-only endpoints keep their workflow checks.
function documentAction(method,route,body={}) {
  if(!['post','patch'].includes(method)||typeof route!=='string')return;
  const path=route.replace(/^\/projects\/:projectId/,'');
  switch(path){
    case '/orders':return ['work','create'];
    case '/loading-orders':return ['loading','create'];
    case '/loading-orders/:loadingId':return ['loading','edit'];
    case '/delivery-notes/:noteId':return ['delivery','edit'];
    case '/loading-orders/:loadingId/shipment-preparation':
    case '/loading-orders/:loadingId/shipments':
    case '/orders/:orderId/shipment-preparation':
    case '/orders/:orderId/shipment':
    case '/orders/:orderId/loading':return ['delivery','create'];
    case '/orders/:orderId/loading-settings':
    case '/orders/:orderId/loading-transport':
    case '/orders/:orderId/fabrication/loading-components':return ['loading','edit'];
    case '/orders/:orderId/report-edits':return [body?.kind==='loading'?'loading':'work','edit'];
    case '/fabrication/standalone':return ['fabrication','create'];
    case '/fabrication/standalone/:fabricationId':
    case '/orders/:orderId/fabrication':return ['fabrication','save'];
    case '/orders/:orderId/inspections':
    case '/requests':return ['inspections','create'];
    case '/requests/:id/action':
      if(['revision','reinspect'].includes(body?.action))return ['inspections','create'];
      return;
    case '/requests/:id':
    case '/requests/:id/attachments':
    case '/requests/:id/attachments/remove':return ['inspections','edit'];
  }
  if(/^\/orders\/:orderId(?:\/(?:accessory-links|batches|complete|refresh|include-remaining|installation|responsibilities|confirm-stage|reopen|review-changes|approvals|output-settings))?$/.test(path))return ['work','edit'];
}

function permits(access,capability,action){
  const has=cap=>access.capabilities.includes(cap);
  if(!has('ops_view'))return false;
  if(!action)return has(capability);
  const [type,operation]=action;
  const row=access.document_permissions?.[type];
  // The fabrication service selects the exact action again inside the write
  // transaction using the persisted job, including for standalone orders.
  if(!row?.view || !(operation==='save'?row.create||row.edit:row[operation]))return false;
  return capability==='ops_edit'||has(capability);
}
module.exports={documentAction,permits};
