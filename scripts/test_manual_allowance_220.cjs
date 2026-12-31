const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');

module.exports=async function testManualAllowance({api,db,origin,user}){
 const orders='/project-operations/loading-orders',notes='/project-operations/delivery-notes';
 const customer=await api('/certificates/customers','POST',{name:'Manual dispatch customer'},201);
 const project=await api('/certificates/projects','POST',{name:'Standalone dispatch',customer_id:customer.id},201);
 const ops=()=>db.get('SELECT 1 FROM ops_projects WHERE project_id=?',[project.id]);
 assert.equal(ops(),null);
 const password=randomUUID(),username='dispatch-'+randomUUID().slice(0,8);
 const author=db.run("INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,'user',?)",
  [username,'Loading author',createHash('sha256').update(password).digest('hex')]).lastInsertRowid;
 db.run('INSERT INTO cert_access(user_id,grants_json,all_projects,allow_project_creation) VALUES(?,?,0,0)',
  [author,JSON.stringify(['ops_view','ops_edit','ops_load','ops_release'])]);
 db.run('INSERT INTO cert_project_grants(user_id,project_id) VALUES(?,?)',[author,project.id]);
 const session=(await api('/auth/login','POST',{username,password})).user.certificate_session;
 const byAuthor=(url,method,body,status=200)=>api(url,method,body,status,session);
 const create=()=>byAuthor(orders,'POST',{project_id:project.id,customer_id:customer.id,status:'issued',
  command_key:randomUUID(),items:[[200,6000],[200,6000],[168,330]].map(([count,length_mm],index)=>({
   category_id:'aluminum',label:'Aluminum '+index,code:'AL-'+index,unit:'lm',count,length_mm,notes:'Original'
  }))});
 const dispatch=(plan,items)=>byAuthor(orders+'/'+plan.id+'/shipments','POST',{command_key:randomUUID(),
  order_version:plan.version,loading_lead:'Warehouse lead',vehicle_plate:'ABC 123',vehicle_plate_en:'ABC-123',driver_name:'Driver One',items});
 const plan=await create(),url=orders+'/'+plan.id,items=plan.items.map(({id,quantity})=>({row_id:id,quantity}));
 assert.deepEqual(items.map(i=>i.quantity),[1200,1200,55.44]);
 const first=await dispatch(plan,[{...items[0],quantity:300}]);
 const second=await dispatch(plan,[{...items[0],quantity:900},...items.slice(1)]);
 assert.equal((await api(url)).loading_state,'complete');
 const noteUrl=notes+'/'+second.id;
 assert.equal(plan.created_by,author);
 assert.equal(second.recorded_by,author);
 assert.notEqual(author,user.id);
 const frozen=()=>db.get('SELECT * FROM ops_manual_shipments WHERE id=?',[first.manual_shipment_id]);
 const previous=frozen();
 const listed=(await api(orders+'?q='+plan.reference)).items.find(i=>i.id===plan.id);
 assert.equal(listed.version,plan.version);
 assert.deepEqual(listed.shipments.map(s=>s.id),[second.id,first.id]);
 const saved=await api(url,'PATCH',{...plan,notes:'Reviewed by manager'});
 assert.equal(saved.notes,'Reviewed by manager');
 assert.equal(saved.created_by,author);
 assert.equal(saved.document_history[0].actor_id,user.id);
 await api(url,'DELETE',{kind:'manual',version:listed.version},409);
 const revised=await api(noteUrl,'PATCH',{version:second.version,items:[{...items[0],quantity:840},...items.slice(1)],notes:'Correction'});
 assert.equal(revised.notes,'Correction');
 assert.deepEqual(revised.signatures,second.signatures);
 assert.equal(revised.reference,second.reference);
 assert.equal(revised.recorded_by,author);
 assert.equal(revised.history[0].actor_id,user.id);
 assert.equal((await api(url)).rows[0].remaining,60);
 await api(url,'DELETE',{kind:'manual',version:saved.version,shipments:listed.shipments},409);
 assert.deepEqual(frozen(),previous);
 await api(noteUrl,'DELETE',{version:second.version},409);
 db.run('DELETE FROM cert_project_grants WHERE user_id=?',[author]);
 await byAuthor(url,'PATCH',{...saved},404);
 await byAuthor(noteUrl,'DELETE',{version:revised.version},404);
 db.run('INSERT INTO cert_project_grants(user_id,project_id) VALUES(?,?)',[author,project.id]);
 db.run('UPDATE cert_access SET grants_json=? WHERE user_id=?',[JSON.stringify(['ops_view','ops_edit','ops_load']),author]);
 await byAuthor(noteUrl,'DELETE',{version:revised.version},403);
 await byAuthor(noteUrl,'PATCH',{version:revised.version},403);
 db.run('UPDATE cert_access SET grants_json=? WHERE user_id=?',[JSON.stringify(['ops_view','ops_edit','ops_load','ops_release']),author]);
 const archive=reference=>db.get('SELECT * FROM ops_deleted_documents WHERE reference=?',[reference]);
 const checkArchive=(reference,kind)=>{
  const row=archive(reference);
  assert.equal(row.actor_id,user.id);assert.equal(row.project_id,project.id);assert.equal(row.kind,kind);
  assert.equal(JSON.parse(row.snapshot).reference,reference);
  const log=db.get("SELECT * FROM cert_audit WHERE project_id=? AND actor_id=? AND action='operations_document_deleted' AND json_extract(details_json,'$.reference')=?",[project.id,user.id,reference]);
  assert.equal(JSON.parse(log.details_json).kind,kind);
 };
 await api(noteUrl,'DELETE',{version:revised.version});
 await api(noteUrl,'GET',undefined,404);
 assert.equal((await api(url)).rows[0].remaining,900);
 assert.deepEqual(frozen(),previous);
 checkArchive(second.reference,'manual_delivery');
 const next=await dispatch(saved,[{...items[0],quantity:900}]);
 assert.notEqual(next.reference,second.reference);
 // A locked earlier car must roll back the entire delete, even after a newer car was processed.
 const lock="UPDATE document_edit_locks SET first_locked_at=? WHERE kind='manual_delivery' AND document_id=?";
 db.run(lock,['2020-01-01T00:00:00Z',first.manual_shipment_id]);
 await byAuthor(notes+'/'+first.id,'PATCH',{version:first.version,notes:'Too late',role:'manager'},409);
 await byAuthor(url,'DELETE',{version:saved.version},409);
 assert.equal(archive(next.reference),null);
 assert.equal((await api(url)).shipments.length,2);
 assert.equal((await api(url)).rows[0].remaining,0);
 const late=await api(notes+'/'+first.id,'PATCH',{version:first.version,notes:'Reviewed after deadline'});assert.ok(late.edit_window.time_exempt);
 db.run("UPDATE document_edit_locks SET first_locked_at='2020-01-01T00:00:00Z' WHERE kind='manual_loading' AND document_id=?",[saved.id]);
 await api(url,'DELETE',{version:saved.version});
 await api(url,'GET',undefined,404);
 for(const child of [first,next]){
  checkArchive(child.reference,'manual_delivery');
  assert.equal(db.get('SELECT 1 FROM ops_manual_shipment_lines WHERE shipment_id=?',[child.manual_shipment_id]),null);
  assert.equal(db.get('SELECT 1 FROM company_transport_usage WHERE source_key=?',['manual:'+child.manual_shipment_id]),null);
 }
 checkArchive(plan.reference,'manual_loading');
 // Reverse the roles. A scoped dispatcher may also correct a manager's general cargo.
 const cargo=await api(orders,'POST',{project_id:project.id,customer_id:customer.id,status:'issued',
  command_key:randomUUID(),items:[{category_id:'general',label:'Other materials',unit:'Pcs',quantity:7}]});
 const car=await api(orders+'/'+cargo.id+'/shipments','POST',{command_key:randomUUID(),order_version:cargo.version,
  loading_lead:'Lead',items:[{row_id:cargo.items[0].id,quantity:7}]});
 const changedCar=await byAuthor(notes+'/'+car.id,'PATCH',{version:car.version,notes:'Scoped adjustment'});
 const changedOrder=await byAuthor(orders+'/'+cargo.id,'PATCH',{...cargo,notes:'Scoped edit'});
 assert.equal(changedCar.history[0].actor_id,author);
 assert.equal(changedOrder.document_history[0].actor_id,author);
 await byAuthor(notes+'/'+car.id,'DELETE',{version:changedCar.version});
 await byAuthor(orders+'/'+cargo.id,'DELETE',{version:changedOrder.version});
 assert.equal(archive(cargo.reference).actor_id,author);
 assert.equal(archive(car.reference).actor_id,author);
 if(process.env.AM_MANUAL_UI==='1'){
  const uiOrder=await create();
  const uiNote=await dispatch(uiOrder,uiOrder.items.map(({id,quantity})=>({row_id:id,quantity})));
  await testScreens({api,origin,user,plan:uiOrder,note:uiNote,orders,notes});
 }
 assert.equal(ops(),null);
 assert.equal(db.get('PRAGMA foreign_keys').foreign_keys,1);
 assert.deepEqual(db.all('PRAGMA foreign_key_check'),[]);
 console.log('Manual loading orders and car notes passed cross-user edits, deletion, audit, quantities, versions, restricted access and expiry rollback.');
};


async function testScreens({api,origin,user,plan,note,orders,notes}){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({headless:true,channel:'chrome'}),page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[],orderUrl=orders+'/'+plan.id,noteUrl=notes+'/'+note.id;
 const button=(root,name)=>root.getByRole('button',{name,exact:true});
 const submit=async(root,label,path,method)=>{
  if(method==='DELETE')page.once('dialog',d=>d.accept());
  const [response]=await Promise.all([
   page.waitForResponse(r=>r.url().endsWith('/api'+path)&&r.request().method()===method),
   button(root,label).click()
  ]);
  const value=await response.json();
  assert.equal(response.status(),200,JSON.stringify(value).slice(0,150));return value;
 };
 try{
  page.setDefaultTimeout(10000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(({origin,user})=>{
   if(location.origin!==origin||window.top!==window)return;
   localStorage.setItem('priceOfferUser',JSON.stringify(user));
   localStorage.setItem('priceOfferApiBase',origin);
   localStorage.setItem('easyCommercialUiLanguage',window.name==='manual-ar'?'ar':'en');
  },{origin,user});
  await page.goto(origin+'/project-operations');
  await page.locator('.terms-gate,.ops-workspace').first().waitFor();
  const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});
  if(await terms.isVisible()){await terms.check();await button(page,'Continue').click();}
  await button(page,'Delivery Notes').waitFor();
  await page.evaluate(()=>{window.name='manual-ar';localStorage.setItem('easyCommercialUiLanguage','ar');});
  await page.reload();
  await button(page,'أوامر التحميل').click();
  const card=ref=>page.locator('.ec-record:visible').filter({hasText:ref}).first()
  await page.evaluate(()=>{window.saved=[];window.priceOfferDesktop={...window.priceOfferDesktop,saveReportFile:({fileName,bytes,batch,documentFolder,projectExportKey})=>{
    window.saved.push([fileName,bytes[0],bytes[1],batch,documentFolder,projectExportKey])
    return {savedPath:fileName}
  }}})
  const checkExports=async (ref,folder)=>{
    await button(page,ref).click()
    await page.locator('.ec-card-preview canvas').first().waitFor({timeout:30000})
    await page.keyboard.press('Escape')
    const n=await page.evaluate(()=>window.saved.length)
    await card(ref).locator('.ec-xlsx').click()
    await page.waitForFunction(n=>window.saved.length>n,n)
    const file=await page.evaluate(()=>window.saved.at(-1))
    assert.ok(file[0].includes(ref)&&file[0].endsWith('.xlsx'),file[0])
    assert.deepEqual(file.slice(1,5),[80,75,false,folder])
    assert.ok(file[5].includes('|project:'))
  }
  await checkExports(plan.reference,'Loading orders')
  await button(card(plan.reference),'إعدادات الإخراج').click()
  await page.getByRole('dialog').getByText('لغة التقرير',{exact:true}).first().waitFor()
  await page.keyboard.press('Escape')
  await card(plan.reference).locator('.ec-open').click();
  const firstOrder=page.getByRole('dialog',{name:plan.reference});
  const warning=page.waitForEvent('dialog').then(async d=>{await d.dismiss();return d.message();});
  await button(firstOrder,'حذف المستند').click();
  assert.match(await warning,/أذون التسليم المرتبطة به \(1\)/);
  await firstOrder.getByRole('button',{name:/تعديل الإذن/}).click();
  const quick=page.getByRole('dialog',{name:'تعديل إذن التسليم'});
  await quick.locator('td[data-key="extras"]').last().waitFor();
  await button(quick,'إغلاق').first().click();
  await button(firstOrder,'إغلاق').first().click();
  await button(page,'أذون التسليم').click();
  await checkExports(note.reference,'Delivery notes')
  const controls=page.locator('.ec-output:visible').filter({has:page.locator('.ec-save-all')}).first()
  await controls.locator('select').first().selectOption({label:'Manual dispatch customer'})
  await controls.locator('.ec-save-all').click()
  await page.waitForFunction(()=>window.saved.some(f=>f[3]&&f[4]==='Delivery notes'&&f[1]===37),null,{timeout:30000})
  await controls.locator('button.ec-save-all:enabled').waitFor({timeout:30000})
  await card(note.reference).locator('.ec-open').click();
  await button(page,'تعديل').click();
  const editor=page.getByRole('dialog',{name:'تعديل إذن التسليم'});
  assert.equal(await editor.getByRole('textbox',{name:'رقم السيارة بالإنجليزية (اختياري)',exact:true}).inputValue(),'ABC-123');
  const cell=editor.locator('td[data-key="extras"]').last();
  await cell.dblclick();
  await cell.getByRole('textbox').fill('54.78');
  const updated=await submit(editor,'حفظ إذن التسليم',noteUrl,'PATCH');
  assert.equal(updated.items[2].quantity,54.78);
  await button(editor,'إغلاق').first().click();
  const dialog=page.getByRole('dialog',{name:note.reference});
  await dialog.getByText(note.reference+' · ',{exact:false}).first().waitFor();
  await submit(dialog,'حذف المستند',noteUrl,'DELETE');
  await dialog.waitFor({state:'hidden'});
  assert.equal((await api(orderUrl)).rows[2].remaining,55.44);
  await button(page,'أوامر التحميل').click();
  await card(plan.reference).locator('.ec-open').click();
  const order=page.getByRole('dialog',{name:plan.reference});
  const count=order.locator('.data-entry-grid [data-cell="2:5"]');
  assert.equal((await count.innerText()).trim(),'168');
  await count.click();await page.keyboard.type('166');
  const changed=await submit(order,'حفظ أمر التحميل',orderUrl,'PATCH');
  assert.equal(changed.items[2].quantity,54.78);
  await order.locator('.data-entry-grid [data-cell="2:5"]').getByText('166',{exact:true}).waitFor();
  const quantity=order.locator('.data-entry-grid [data-cell="2:7"]');
  await quantity.click();await page.keyboard.type('50.5');
  const override=await submit(order,'حفظ أمر التحميل',orderUrl,'PATCH');
  assert.equal(override.items[2].quantity,50.5);
  assert.equal(override.items[2].quantity_manual,true);
  await quantity.getByText('50.5',{exact:true}).waitFor();
  await submit(order,'حذف المستند',orderUrl,'DELETE');
  await api(orderUrl,'GET',undefined,404);
  assert.deepEqual(errors,[]);
  console.log('Arabic cross-user manual loading order and Delivery Note editing and deletion passed.');
 }catch(e){
  console.error(errors,await page.locator('[role="alert"]').allTextContents());
  throw e;
 }finally{await browser.close();}
}
