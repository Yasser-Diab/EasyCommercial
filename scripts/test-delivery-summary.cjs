'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {summarize,snapshotRows,report}=require('../server/project-operations/delivery-summary.cjs');
const notes=require('../server/project-operations/delivery-notes.cjs');

module.exports=async({api,db,origin,activeToken,customer,compactProject,compactItems,groupDoc,seedBoq,manager})=>{
  const root='/project-operations',scope=root+'/projects/'+compactProject.id;
  const access={all_projects:true,user:manager};
  const filters={customer_id:customer.id,project_id:compactProject.id,card_filter:'linked',from:'2026-01-01',to:'2026-03-01'};
  const list=notes.list(db,access,filters,true);
  assert(list.length>=3);
  assert.equal(notes.list(db,access,{...filters,q:'ض'.repeat(70)},true).length,0);
  assert.equal(notes.list(db,access,{...filters,q:list[0].reference},true).length,1);
  const actual=snapshotRows(db,list,'ar');
  assert.equal(actual.reduce((n,row)=>n+row.quantity,0),2,'Do not count a frame and its leaves twice');
  assert(actual.every(row=>/^\d+$/.test(row.loading)));
  const original=db.get("SELECT json_extract(shipment_data,'$.loading_reference') AS ref FROM ops_loads WHERE id=?",[list[0].id]);
  assert.equal(actual[0].loading,original.ref.replace(/\D/g,''));
  assert.notEqual(actual[0].loading,list[0].reference.replace(/\D/g,''));
  const unit={...actual[0],building:'B-45',room:'Flat 1',unit:'Pcs',width:500,height:600,quantity:3,opening:true};
  let summary=summarize([unit,unit],{area:'minimum',minimum_area:1});
  assert.equal(summary.title,'حصر تحميل Compact project - B-45 - Flat 1');
  assert.equal(summary.totalArea,6);
  assert.equal(summary.items.length,1);
  assert.equal(summary.items[0].quantity,6);
  assert(!summary.columns.building&&!summary.columns.room);
  summary=summarize([unit,{...unit,room:'Flat 2'}]);
  assert.equal(summary.title,'حصر تحميل Compact project - B-45');
  assert(summary.columns.room&&!summary.columns.building);
  assert(Math.abs(summary.totalArea-1.8)<1e-6);
  summary=summarize([unit,{...unit,building:'A'}],{area:'none'});
  assert.equal(summary.title,'حصر تحميل Compact project');
  assert(summary.columns.room&&summary.columns.building&&!summary.columns.area);
  assert(summarize([unit,{...unit,projectId:999,project:'Other'}]).columns.project);
  assert.throws(()=>summarize([unit],{area:'minimum',minimum_area:0}));
  const render=async(format,body)=>{
    const response=await fetch(origin+root+'/delivery-summary/'+format,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+activeToken},body:JSON.stringify(body)});
    if(!response.ok)throw Error(await response.text());
    const context=JSON.parse(decodeURIComponent(response.headers.get('X-Project-Export')));
    assert.equal(context.folder,'Delivery notes');
    assert(context.key.endsWith('|project:'+body.project_id));
    return Buffer.from(await response.arrayBuffer());
  };
  const book=new (require('exceljs').Workbook)();
  await book.xlsx.load(await render('xlsx',{...filters,locale:'ar',area:'minimum',minimum_area:2}));
  const sheet=book.worksheets[0],cells=sheet.getSheetValues().flat();
  assert(cells.includes('امر التحميل'));
  for(const item of actual)assert(cells.some(cell=>String(cell).split(' / ').includes(item.loading)),'Keep all contributing loading orders');
  assert(cells.includes('إجمالي الفتحات المكتملة'));
  const byOrder=summarize(actual,{grouping:'order'});
  assert.equal(byOrder.totals.get('Pcs'),2);
  assert(byOrder.items.some(r=>r.loading===actual[0].loading));
  assert(cells.includes('المساحة (م²)')&&cells.includes(4));
  assert(sheet.views[0].rightToLeft);
  if(process.env.EC_DELIVERY_PDF){
    const pdf=await render('pdf',{...filters,locale:'ar',area:'actual'});
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');
    require('fs').writeFileSync(process.env.EC_DELIVERY_PDF,pdf);
  }
  await api(root+'/delivery-summary/xlsx','POST',{...filters,q:'no-match-xyz'},404);
  assert.throws(()=>report(db,{user:{id:-1},all_projects:false},{...filters,locale:'en'},{}),/No matching/);

  // A project with no operational BOQ but with confirmed manual cargo.
  const project=await api('/certificates/projects','POST',{customer_id:customer.id,name:'Manual project'},201);
  const plan=await api(root+'/loading-orders','POST',{project_id:project.id,customer_id:customer.id,command_key:crypto.randomUUID(),
    loading_date:'2026-02-10',status:'issued',items:[{label:'Boxes',quantity:60,unit:'Pcs'},{label:'Sealant',quantity:10,unit:'kg'}]});
  const ship=async(day,items)=>api(root+'/loading-orders/'+plan.id+'/shipments','POST',{order_version:plan.version,command_key:crypto.randomUUID(),
    loading_date:day,loading_lead:'Dispatch',items});
  const first=await ship('2026-02-10',[{row_id:plan.items[0].id,quantity:2}]);
  await ship('2026-02-11',[{row_id:plan.items[1].id,quantity:1.25}]);
  const manual={...filters,card_filter:'manual',project_id:project.id,from:'2026-02-10',to:'2026-02-10',q:'Manual project'};
  const single=report(db,access,manual,{});
  assert(single.html.includes('Boxes')&&!single.html.includes('Sealant'));
  assert(single.html.includes(plan.reference.replace(/\D/g,'')));
  assert((await api(root+'/report-options')).projects.some(row=>row.id===project.id));
  const takeoff=(mode,extra='')=>api(root+'/reports/quantities?mode='+mode+'&project_id='+project.id+extra);
  const all=await takeoff('project');
  assert.equal(all.total,2);
  assert.equal(all.totals.count,2);
  assert.equal(all.totals.quantities.find(q=>q.unit==='kg').quantity,1.25);
  assert.equal((await takeoff('loading','&from=2026-02-10&to=2026-02-10')).total,1);
  assert.equal((await api(root+'/reports/quantities?mode=customer&customer_id='+customer.id+'&limit=200')).items.filter(r=>r.project_id===project.id).length,2);
  const entry=db.get('SELECT data FROM ops_manual_shipments WHERE id=?',[first.manual_shipment_id]);
  for(let i=0;i<50;i++)db.run('INSERT INTO ops_manual_shipments(loading_order_id,reference,command_key,loading_date,data) VALUES(?,?,?,?,?)',
    [plan.id,'TEST-'+i,crypto.randomUUID(),'2026-02-10',entry.data]);
  assert.equal(notes.list(db,access,manual).items.length,50);
  assert.equal(notes.list(db,access,{...manual,page:2}).items.length,1);
  const combined=report(db,access,manual,{});
  assert(combined.html.includes('>102<')&&!combined.html.includes('Sealant'));
  console.log('Filtered delivery PDF/XLSX, location headings, parts, permissions, manual-only takeoff and 51 receipts passed');

  const other=seedBoq(customer.id,'Compact project',976122,'976122','invoice',['Unrelated opening']);
  await api('/documents/'+other,'PUT',{status:'approved'});
  await api(scope+'/boqs','POST',{boq_id:other});
  const old=await api(scope);
  const change=async(id,mode,expected=200)=>{
    const state=(await api(scope)).operations;
    return api(scope,'PATCH',{version:state.version,details:{invoice_modes:{[id]:mode}}},expected);
  };
  const quantities=()=>api(root+'/reports/quantities?mode=project&project_id='+compactProject.id);
  const count=(await quantities()).total;
  await change(9999999,'closed',400);
  await change(groupDoc,'reference');
  assert.equal((await quantities()).total,count-2);
  assert.equal((await api(root+'/reports/quantities?mode=loading&project_id='+compactProject.id+'&to=2099-01-01')).total,0);
  await api(scope,'PATCH',{version:old.operations.version,details:{}},409);
  await change(groupDoc,'closed');
  const state=(await api(scope)).operations;
  assert.equal(state.details.status,old.operations.details.status);
  assert.equal(state.details.invoice_modes[groupDoc],'closed');
  assert.equal(db.get('SELECT status FROM documents WHERE id=?',[groupDoc]).status,'approved');
  assert.equal(notes.list(db,access,filters,true).length,list.length);
  assert.equal((await quantities()).items[0].description,'Unrelated opening');
  await api(scope+'/orders','POST',{source_document_id:groupDoc,items:[{item_id:compactItems[0].id,quantity:1}]},409);
  await change(groupDoc,'active');
  assert.equal((await quantities()).total,count);
  console.log('Scoped invoice reference, close and reopen without changes to account or delivery history passed');
};
