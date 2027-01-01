const assert=require('node:assert/strict');
module.exports=async mf=>{
  async function call(path,status=200,uid=11,body,method=body?'POST':'GET'){
    const r=await mf.dispatchFetch('http://localhost/api/'+path,{method,headers:{'x-test-user':String(uid),'x-test-company-admin':uid===11&&path.startsWith('users/')?'yes':'no','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    console.log(path,r.status);
    if(r.status!==status){console.error((await r.text()).slice(0,650));throw Error('Unexpected status '+r.status+' for '+path);}
    if(r.headers.get('Content-Type')==='application/pdf')return Buffer.from(await r.arrayBuffer());
    if(path.endsWith('/xlsx')||path.includes('/xlsx?'))return Buffer.from(await r.arrayBuffer());
    if(path.includes('/html?'))return r.text();
    if(r.headers.get('Content-Type')==='application/vnd.easycommercial.print+json')return {job:await r.json()};
    return r.json();
  }
  const db=await mf.getD1Database('PLATFORM');
  await db.prepare(require('node:fs').readFileSync('cloud/files.sql','utf8').trim()).run();
  await call('bootstrap',403,0);
  await call('manager/settings',403);
  await call('admin/server-config',403);
  const session=await call('cloud/session');
  assert.equal(session.user.id,11);
  assert(!session.user.pin_hash);
  const a=await call('bootstrap');
  assert(a.summary.rows>0);
  const newParty='!QA '+crypto.randomUUID();
  const old=await call('lookups');
  assert.deepEqual(old,await call('lookups'));
  const made=await call('parties',201,11,{base_name:newParty,display_name:newParty});
  assert((await call('lookups')).customers.some(c=>c.id===made.id));
  await call('project-operations/loading-orders');
  const clock=(await call('users/11/presence',200,11,{})).user.work_clock;
  assert(clock&&clock.today>=0&&clock.today<=clock.total);
  const directory='certificates/customers';
  const disposable=await call(directory,201,11,{name:'QA empty customer '+crypto.randomUUID()});
  const customerPath=directory+'/'+disposable.id;
  const workspace=await call(customerPath+'/workspace');
  assert(workspace.can_edit&&workspace.can_delete);
  const updatedOwner=await call(customerPath,200,11,{stamp:workspace.customer.stamp,name:'QA renamed '+crypto.randomUUID(),phone:'01234'},'PUT');
  assert.equal(updatedOwner.phone,'01234');
  const fresh=await call(customerPath+'/projects',200,11,{changes:{name:'QA sample project'}});
  const renamed=await call(customerPath+'/projects',200,11,{id:fresh.id,stamp:fresh.stamp,changes:{name:'QA renamed project'}});
  assert.equal(renamed.name,'QA renamed project');
  assert.equal((await call(customerPath+'/logos')).version,0);
  await call(customerPath+'/logos',200,11,{version:0,data:{enabled:true,logos:{}}},'PUT');
  assert((await call(customerPath+'/logos')).data.enabled);
  assert(!(await call(customerPath+'/settings')).configured);
  const plan=await call(customerPath+'/removal');
  assert(!plan.blocked&&plan.projects.length===1);
  await call(customerPath,409,11,{stamp:plan.stamp},'DELETE');
  await call(customerPath,200,11,{stamp:plan.stamp,confirm_customer:true},'DELETE');
  assert(!(await call('lookups')).customers.some(c=>c.id===disposable.id));
  for(const lang of ['ar','en']){
    const customer=await call(directory,201,11,{name:'QA customer '+lang,category:'corporate'});
    await call(directory+'/'+customer.id+'/projects',200,11,{changes:{name:'River Centre',address:'Cairo',contract_ref:'PO 022'}});
  }
  const overview=await call('certificates/customer-report?locale=en');
  assert(overview.rows.length>24);
  assert.equal(overview.rows.length,overview.totals[1]);
  const subsets=await call('certificates/customer-report?locale=en&approved=yes&card_filter=code');
  assert(subsets.rows.length&&subsets.rows.every(r=>r[0]&&r[5]>0));
  const summarySheet=new (require('exceljs').Workbook)();
  await summarySheet.xlsx.load(await call('certificates/customer-report/xlsx?locale=en&approved=yes&card_filter=code'));
  assert(summarySheet.worksheets[0].rowCount>subsets.rows.length);
  const notes=await call('project-operations/delivery-notes');
  if(notes.items.length){
    const first=notes.items[0];
    const filters={project_id:first.project_id,customer_id:first.customer_id,locale:'ar',area:'minimum',minimum_area:1};
    const job=JSON.parse((await call('project-operations/delivery-summary/pdf',200,11,filters)).toString());
    assert(job.flags.legacy&&job.flags.footer);
    assert(job.html.includes('حصر تحميل')&&job.html.includes('امر التحميل'));
    const bytes=await call('project-operations/delivery-summary/xlsx',200,11,filters);
    const book=new (require('exceljs').Workbook)();
    await book.xlsx.load(bytes);
    const sheet=book.worksheets[0],values=sheet.getSheetValues(),header=values.findIndex(row=>row?.includes('امر التحميل'));
    assert(header>0&&sheet.views[0].rightToLeft);
    assert(values.slice(header+1).some(row=>/^\d+$/.test(row?.[1])));
    if(process.argv.includes('--print')){
      const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
      const browser=await chromium.launch({headless:true,channel:process.env.EC_TEST_BROWSER||'chrome'});
      try{
        const page=await browser.newPage();
        await page.route('**/*',r=>r.abort());
        const customerPrint=JSON.parse((await call('certificates/customer-report/pdf?locale=ar&approved=yes&card_filter=code')).toString());
        assert(customerPrint.html.includes('تقرير العملاء')&&customerPrint.html.includes('الإجمالي')&&customerPrint.flags.landscape);
        await page.setContent(customerPrint.html);
        assert.equal(await page.locator('.ec-customers tbody tr').count(),subsets.rows.length);
        const customerBytes=await page.pdf({format:'A4',landscape:true,printBackground:true});
        assert((await require('pdf-lib').PDFDocument.load(customerBytes)).getPageCount()>0);
        await page.setContent(job.html);
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        const buffer=await page.pdf({format:'A4',landscape:job.flags.landscape,printBackground:true,displayHeaderFooter:true,
          headerTemplate:'<div></div>',footerTemplate:job.flags.footer,margin:{top:'0.35in',bottom:'1.35in',left:'0.35in',right:'0.35in'}});
        assert((await require('pdf-lib').PDFDocument.load(buffer)).getPageCount()>0);
      }finally{await browser.close()}
      console.log('Filtered customer and delivery summary PDF and Excel passed in the cloud runtime');
    }
  }
  await call('users');
  await call('documents');
  await call('parties');
  await call('project-operations/projects');
  await call('project-operations/hendasa/catalogues');
  const hd=await call('project-operations/fabrication/hd/sessions',200,11,{op:'context'});
  assert.equal(hd.error,'session_storage'); // direct fixture has no account link
  const projects=await call('certificates/projects');
  // Keep full names local and out of logs. Arabic company names often exceed
  // the cloud SQLite LIKE limit even when they look short in the combobox.
  const longName=projects.find(p=>Buffer.byteLength(p.customer_name||'')>50);
  if(longName){
    const selected=String(longName.customer_id);
    const endpoint='project-operations/loading-options?customer_id='+selected;
    async function options(suffix){
      const res=await mf.dispatchFetch('http://localhost/api/'+endpoint+suffix,{headers:{'x-test-user':'11'}});
      assert.equal(res.status,200);
      return res.json();
    }
    const filtered=await options('&q='+encodeURIComponent(longName.customer_name));
    const linked=await options('&projects_only=1');
    assert(filtered.customers.some(c=>String(c.id)===selected));
    assert(linked.projects.some(p=>p.id===longName.id));
    assert(linked.projects.every(p=>String(p.customer_id)===selected));
    assert.deepEqual(linked.customers,[]);
    assert.deepEqual(filtered.projects,linked.projects);
    console.log('Long name and ID-scoped loading projects passed');
  }
  const list=(await call('certificates')).items;
  const issued=list.find(row=>row.status==='issued'&&row.pdf_status==='ready');
  assert(issued);
  const issuedDetail=await call('certificates/'+issued.id);
  assert(issuedDetail.edit_window.time_exempt&&issuedDetail.edit_window.editable);
  assert.equal(issuedDetail.edit_window.editable_until,null);
  const oldPdf=await call('certificates/'+issued.id+'/pdf');
  assert.equal(oldPdf.toString('ascii',0,5),'%PDF-');
  const draft=list.find(row=>row.status==='draft');
  if(draft){
    const {job}=await call('certificates/'+draft.id+'/preview?fresh=1',200,11,{saved:true});
    assert(job.html.length>1000);
    const page={paper:'A4',orientation:'landscape'};
    const preview=await mf.dispatchFetch('http://localhost/api/certificates/'+draft.id+'/preview?fresh=1&language=ar&page_setup='+encodeURIComponent(JSON.stringify(page)),{
      method:'POST',headers:{'x-test-user':'11','Content-Type':'application/json','x-report-native':'1'},body:'{}'
    });
    assert.equal(preview.status,200);
    assert.equal(JSON.parse(preview.headers.get('X-Report-Page-Setup')).orientation,'landscape');
    assert.match((await preview.json()).html,/<html[^>]*dir="rtl"/);
    if(process.argv.includes('--print')){
      const {buffer}=await require('../electron/cloud-print.cjs').render(job);
      assert((await require('pdf-lib').PDFDocument.load(buffer)).getPageCount()>0);
      console.log('Desktop PDF passed certificate');
    }
  }
  const staff=(await call('users')).find(u=>u.role==='user'&&u.is_active);
  assert(staff?.id);
  const request={attachment_type:'file',total_size:6,entries:[{client_id:'01',relative_path:'order.pdf',display_name:'order.pdf',size_bytes:6,mime_type:'application/pdf'}]};
  await call('chat/attachments/sessions',400,11,{...request,attachment_type:'folder'});
  const upload=await call('chat/attachments/sessions',200,11,request);
  const idFile=upload.attachment.id,root='chat/attachments/'+idFile;
  const chunk={offset:0,data:Buffer.from('sample').toString('base64')};
  const part=root+'/entries/'+upload.entries[0].id+'/chunk';
  await call(part,403,staff.id,chunk);
  await call(part,200,11,chunk);
  await call(root+'/complete',200,11,{});
  await call('chat/messages',403,staff.id,{attachment_ids:[idFile]});
  const msg=await call('chat/messages',200,11,{attachment_ids:[idFile],message:'File'});
  const url='http://localhost/api/attachments/'+idFile+'/download';
  const download=()=>mf.dispatchFetch(url,{headers:{'x-test-user':String(staff.id)}});
  assert.equal(await (await download()).text(),'sample');
  await call('chat/messages/'+msg.id,403,staff.id,{},'DELETE');
  await call('chat/messages/'+msg.id,200,11,{},'DELETE');
  assert.equal((await download()).status,404);
  const full=Buffer.alloc(5242880,79);
  const big=await call('chat/attachments/sessions',200,11,{...request,total_size:full.length+6,entries:[{...request.entries[0],size_bytes:full.length+6}]});
  const loc='chat/attachments/'+big.attachment.id;
  const filePart=loc+'/entries/'+big.entries[0].id+'/chunk';
  await call(filePart,200,11,{offset:0,data:full.toString('base64')});
  await call(filePart,200,11,{...chunk,offset:full.length});
  await call(loc+'/complete',200,11,{});
  await call(loc+'/cancel',200,11,{});
  console.log('Cloud R2 file lifecycle and multipart passed');
  await call('update/fleet',403,staff.id);
  await call('users/11/presence',403,staff.id,{});
  await call('parties',403,staff.id,{requester_user_id:11});
  await call('update/device',200,11,{id:crypto.randomUUID(),platform:'win32',installed:'3.0.1'});
  await call('update/fleet');
  await call('settings/terms');
  await call('settings/report-branding');
  await call('admin/start-hosting',403,11,{});
  await call('parties',403,11,{requester_user_id:1});
  const customer=await call('parties',201,11,{base_name:'Local QA '+crypto.randomUUID()});
  assert(customer.id>0);
  for(const [type,report] of [['price_offer','offer'],['invoice','invoice']]){
    const cards=await call('documents?cards=1&type='+type);
    const id=cards.items[0].id;
    await call('report-signers?document_id='+id);
    await call('report-logos?document_id='+id);
    const source={type:report,document_id:id};
    const {defaults:config}=await call('report-studio/settings',200,11,source);
    const {stamp,revision}=await call('report-studio/preview',200,11,{...source,config,check_only:true});
    const {job}=await call('report-studio/pdf',200,11,{...source,config,stamp,revision});
    assert(job.html.length>1000);
    if(process.argv.includes('--print')){
      const {buffer}=await require('../electron/cloud-print.cjs').render(job);
      assert((await require('pdf-lib').PDFDocument.load(buffer)).getPageCount()>0);
      console.log('Desktop PDF passed',report);
    }
    const get=fmt=>call('documents/'+report+'/'+fmt+'?exact_id=1&document_id='+id);
    assert((await get('html')).includes('<table'));
    const bytes=await get('xlsx');
    assert.equal(bytes.toString('ascii',0,2),'PK');
    const book=new (require('exceljs').Workbook)();
    await book.xlsx.load(bytes);
    assert(book.worksheets[0].rowCount>0);
  }
  const rows=[1,2].map(n=>({client_row_id:'draft:'+n,data:{document_type:'price_offer',document_status:'draft',party_role:'customer',party_category:'unselected',customer_name:'QA Trial',base_party_name:'QA Trial',entry_date:'2026-12-28',description:'Test',unit_code:'count',total_quantity:n,rate:10}}));
  const batch=await call('entries/batch',200,11,{rows});
  assert.equal(batch.rows.length,2);
  assert.equal(batch.rows[0].document_id,batch.rows[1].document_id);
  const denyInvoice=(await call('users')).find(u=>u.role==='user'&&u.is_active&&!u.can_create_invoices);
  const employee=denyInvoice||staff;
  const staffRows=rows.map(r=>({...r,data:{...r.data,created_by:'Fake',updated_by:'Fake'}}));
  const grant=(policy,status=200)=>call('users/'+employee.id,status,11,{document_permissions:policy},'PUT');
  const view={view:true},fullRights={...view,create:true,edit:true,delete:true};
  if(denyInvoice)await call('entries/batch',403,employee.id,{rows:staffRows});
  await grant({payments:{view:true,delete:"false"}},400);
  await grant({offer:{...fullRights,delete:false},payments:view});
  await call('users/'+employee.id,403,employee.id,{document_permissions:{payments:fullRights}},'PUT');
  await call('documents/'+batch.document_id,403,employee.id,{document_type:'invoice'},'DELETE');
  await call('documents?type=invoice',403,employee.id);
  await call('documents/invoice/pdf?document_id='+batch.document_id,403,employee.id);
  await call('dashboard/analytics',403,employee.id);
  assert((await call('documents',200,employee.id)).every(x=>['price_offer','payment'].includes(x.document_type)));
  await call('lookups',200,employee.id);
  const mine=await call('entries/batch',200,employee.id,{rows:staffRows});
  assert.equal(mine.rows[0].created_by,employee.display_name||employee.username);
  assert(!(await call('users',200,employee.id)).find(row=>row.id===11).document_permissions);
  await call('documents/'+mine.document_id,403,employee.id,{status:' approved '},'PUT');
  await call('entries/batch',403,employee.id,{rows:[],document_id:mine.document_id,delete_ids:mine.rows.map(row=>row.id)});
  await call('project-operations/projects/1/orders/1/report',403,employee.id,{kind:'loading'});
  assert.equal(mine.rows[0].updated_by,employee.display_name||employee.username);
  const edit={document_type:'price_offer',project:'QA',status:'draft'};
  await call('documents/'+mine.document_id,200,employee.id,edit,'PUT');
  await call('documents/'+batch.document_id,403,employee.id,edit,'PUT');
  await call('entries/batch',403,employee.id,{rows,document_id:batch.document_id});
  await call('entries/batch',403,employee.id,{rows:[{...rows[0],existing_id:batch.rows[0].id}],document_id:mine.document_id});
  await call('entries/batch',403,employee.id,{rows,document_id:mine.document_id,delete_ids:[batch.rows[0].id]});
  await call('entries/batch',403,employee.id,{rows:[{data:{...rows[0].data,collection_amount:123}}]});
  if(denyInvoice){
    await call('entries/batch',403,employee.id,{rows:[{data:{...rows[0].data,document_type:'invoice',document_status:'approved'}}]});
    await call('documents/'+mine.document_id,403,employee.id,{...edit,status:'approved'},'PUT');
  }
  const payment=await call('payments',201,11,{amount:100,customer_name:'QA Trial',base_party_name:'QA Trial',project:'QA'});
  const paymentPath='entries/'+payment.id;
  await call(paymentPath,403,employee.id,{collection_amount:20},'PUT');
  await call(paymentPath,403,employee.id,{},'DELETE');
  await grant({payments:{...view,edit:true}});
  await call('payments',403,employee.id,{amount:50});
  await call(paymentPath,403,employee.id,{document_id:mine.document_id,collection_amount:50},'PUT');
  const edited=await call(paymentPath,200,employee.id,{collection_amount:55},'PUT');
  assert.equal(edited.collection_amount,55);
  await call(paymentPath,403,employee.id,{},'DELETE');
  await grant({payments:{...view,delete:true}});
  await call('entries/'+batch.rows[0].id,403,employee.id,{document_type:'payment'},'DELETE');
  await call(paymentPath,200,employee.id,{},'DELETE');
  await grant({offer:{...view,delete:true}});
  await call('payments',403,employee.id);
  await call('documents/'+batch.document_id,200,employee.id,{},'DELETE');
  const projectId=issued.project_id||projects[0].id;
  const sourcePath='certificates/projects/'+projectId+'/';
  await call('users/'+employee.id,200,11,{
    document_permissions:{'progress-certificates':{...view,create:true}},
    certificate_grant:{capabilities:['view','create'],project_ids:[projectId],all_projects:false}
  },'PUT');
  const visibleSources=await call(sourcePath+'sources',200,employee.id);
  assert.deepEqual(visibleSources.quotations,[]);
  assert.deepEqual(visibleSources.invoices,[]);
  assert.deepEqual(await call(sourcePath+'entry-suggestions',200,employee.id),[]);
  await grant({'progress-certificates':{...view,edit:true},work:{...view,create:true},loading:view,
    statement:view,invoice:view,offer:view,contractor:view,payments:view,quantities:view,analytics:view});
  const effective=await call('certificates/access',200,employee.id);
  assert(effective.capabilities.includes('edit_draft')&&!effective.capabilities.includes('create'));
  await call('project-operations/loading-orders',403,employee.id,{});
  await call('project-operations/projects/'+projectId+'/orders/1/refresh',403,employee.id,{});
  await call('documents/statement/pdf?party_id=1',403,employee.id);
  await call('productive-quantities/xlsx',403,employee.id);
  await call('dashboard/analytics?range=custom',403,employee.id);
  await call('certificates/customer-report',403,employee.id);
  const loadingPath='project-operations/loading-orders';
  const loadDraft={project_id:projectId,command_key:crypto.randomUUID(),status:'draft',items:[{label:'Sample',unit:'Pcs',quantity:1}]};
  await grant({loading:{...view,create:true}});
  const createdOrder=await call(loadingPath,200,employee.id,loadDraft);
  const orderChanges={...loadDraft,version:createdOrder.version,items:createdOrder.items,notes:'Updated'};
  await call(loadingPath+'/'+createdOrder.id,403,employee.id,orderChanges,'PATCH');
  const otherProject=projects.find(p=>p.id!==projectId);
  if(otherProject)await call(loadingPath,404,employee.id,{...loadDraft,project_id:otherProject.id});
  await grant({loading:{...view,edit:true}});
  await call(loadingPath,403,employee.id,loadDraft);
  const editedOrder=await call(loadingPath+'/'+createdOrder.id,200,employee.id,orderChanges,'PATCH');
  assert.equal(editedOrder.notes,'Updated');
  await call(loadingPath+'/'+createdOrder.id,403,employee.id,{},'DELETE');
  await grant({});
  await call(sourcePath+'sources',403,employee.id);
  await call('documents?type=price_offer',403,employee.id);
  assert.equal((await call('documents',200,employee.id)).length,0);
  assert.equal((await call('entries',200,employee.id)).total,0);
  assert.equal((await call('cloud/session',200,employee.id)).user.document_permissions.offer.view,false);
  console.log('Staff document controls passed');
  const before=await call('bootstrap');
  await call('entries/batch',400,11,{rows:[rows[0],{data:{}}]});
  const after=await call('bootstrap');
  assert.deepEqual(before.summary,after.summary);
  console.log('Cloud API verified');
}
