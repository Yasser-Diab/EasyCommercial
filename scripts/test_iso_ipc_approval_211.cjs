const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('I:/codingTools/playwright-cli/node_modules/playwright');
module.exports=async({api,db,origin,user})=>{
 const out=path.resolve('tmp/iso-ipc-approval-211-review');await fs.mkdir(out,{recursive:true});
 const customer=await api('/certificates/customers','POST',{name:'Approval client'},201),project=await api('/certificates/projects','POST',{name:'Approval document project',customer_id:customer.id},201),other=await api('/certificates/projects','POST',{name:'Other approval project',customer_id:customer.id},201),scope='/certificates/projects/'+project.id;
 await api(scope+'/settings','PUT',{expected_version:0,effective_at:'2026-01-01',settings:{iso_ipc:{delivery_percent:'70'}},rules:[{category:'vat',rate:14,enabled:true}]});
 const certificate=await api('/certificates','POST',{project_id:project.id,header:{locale:'ar',work_to:'2026-12-12',collection_cutoff:'2026-12-12'},lines:Array.from({length:35},(_,i)=>({id:'APP-'+i,identity:'APP-'+i,description:'توريد وتركيب شباك ألومنيوم جرار بضلفتين مع ثابت علوي '+i,work_type:i===34?'':i%2?'Sonata 45':'Tango 60',building_unit:'Building '+(i%4),floor_apartment:'Floor '+i,mode:'area',width:100+i,height:150,count:1,dimension_unit:'cm',unit:'m²',rate:6000,recognition:'cumulative',progress:100}))},201);
 let approved=certificate;for(const action of ['submit','approve'])approved=await api('/certificates/'+approved.id+'/action','POST',{action,version:approved.version});const frozen=db.get('SELECT snapshot_json FROM cert_revisions WHERE id=?',[approved.id]).snapshot_json,version=(await api(scope)).settings.latest_version;
 const initial=await api(scope+'/iso-ipc-settings');assert.equal(initial.version,0);for(const party of Object.values(initial.data.parties))for(const role of ['technical_office','construction_manager','project_manager'])assert.equal(party[role].name,'');
 const logo='data:image/png;base64,'+(await fs.readFile('src/assets/sticker logo s.png')).toString('base64'),data=structuredClone(initial.data);
 data.logos=Object.fromEntries(['customer','project','consultant','contractor'].map(key=>[key,{name:key+'.png',data_uri:logo}]));data.recipient={organization:'Consultant destination 211',department:'Technical department',attention:'Certificate reviewer',address:'Project technical office'};data.copies=[{department:'Finance department',recipient:'Finance director',kind:'original'},{department:'Owner project controls',recipient:'Document control',kind:'copy'},{department:'Consultant office',recipient:'QS team',kind:'copy'}];
 data.parties.contractor.company='HGAD';data.parties.consultant.company='Consultant company';data.parties.owner.company='Owner company';data.parties.client.company='Client company';data.parties.main_contractor.company='Main contractor company';
 data.parties.contractor.technical_office={name:'Eng. Ammar Muhammed',title:'CEO'};data.parties.consultant.project_manager={name:'Consultant project manager',title:'PM'};data.parties.main_contractor.construction_manager={name:'Main contractor reviewer',title:'CM'};data.approvals.finance={name:'Finance reviewer',title:'CFO'};data.approvals.payment_authority={name:'Payment authorizer',title:'Director'};
 const saved=await api(scope+'/iso-ipc-settings','PUT',{version:0,data});assert.equal(saved.version,1);await api(scope+'/iso-ipc-settings','PUT',{version:0,data},409);assert.equal((await api('/certificates/projects/'+other.id+'/iso-ipc-settings')).data.copies.length,0);assert.equal((await api(scope)).settings.latest_version,version);assert.equal(db.get('SELECT snapshot_json FROM cert_revisions WHERE id=?',[approved.id]).snapshot_json,frozen);
 const binary=async(resource,query)=>{const r=await fetch(origin+'/api/certificates/'+approved.id+'/iso-ipc/'+resource+'?'+new URLSearchParams(query),{headers:{Authorization:'Bearer '+user.certificate_session}});assert.equal(r.status,200,await (r.ok?Promise.resolve(''):r.text()));return Buffer.from(await r.arrayBuffer());};
 const input=require('../server/certificate-revisions.cjs').certificateDocumentInput(db,db.get('SELECT * FROM cert_revisions WHERE id=?',[approved.id]));input.signatures=[{name:'Unwanted default signer',title:'CEO'}];input.rule_settings.signatures=input.signatures;
 const ipc=require('../server/iso-ipc.cjs'),access={capabilities:['export','view_collections']},model=ipc.build(db,input,access),markup=ipc.html(model);assert.ok(markup.includes('Consultant destination 211'));assert.ok(markup.includes('Finance department'));assert.ok(markup.includes('Main contractor company'));assert.ok(!markup.includes('Unwanted default signer'));assert.equal(model.iso.sections.filter(s=>s.kind==='details').length,4,'Main details and three distinct work-type schedules, including unclassified work');await fs.writeFile(path.join(out,'approval-ar.html'),markup);
 assert.equal(saved.data.letter_logos,'contractor');
 const letterQuery={sections:'letter',language:'ar'};
 const allLogos={...letterQuery,letter_logos:'all'};
 const letterHtml=ipc.html(ipc.build(db,input,access,allLogos));
 assert.deepEqual([...letterHtml.matchAll(/<img alt="([^"]+)"/g)].map(m=>m[1]),['customer','project','consultant','contractor']);
 await api('/certificates/'+approved.id+'/iso-ipc/preview?letter_logos=invalid','GET',undefined,400);
 const imageCounts=async bytes=>{
  const book=new (require('exceljs').Workbook)();
  await book.xlsx.load(bytes);
  return book.worksheets.map(s=>s.getImages().length);
 };
 assert.deepEqual(await imageCounts(await binary('xlsx',{...letterQuery,sections:'cover,letter'})),[4,1]);
 assert.deepEqual(await imageCounts(await binary('xlsx',{...allLogos,sections:'cover,letter'})),[4,4]);
 assert.equal((await api(scope+'/iso-ipc-settings')).data.letter_logos,'contractor');
 const headings={ar:['المقاول','الاستشاري','المالك','العميل','المقاول الرئيسي'],en:['Contractor','Consultant','Owner','Client','Main contractor']};
 const companies=['HGAD','Consultant company','Owner company','Client company','Main contractor company'];
 for(const language of ['ar','en']){
  const pdf=await binary('pdf',{language}),xlsx=await binary('xlsx',{language});
  await fs.writeFile(path.join(out,'approval-'+language+'.pdf'),pdf);
  await fs.writeFile(path.join(out,'approval-'+language+'.xlsx'),xlsx);
  const wb=new (require('exceljs').Workbook)();await wb.xlsx.load(xlsx);
  const values=wb.worksheets.flatMap(s=>s.getSheetValues().flat(2));
  assert.ok(values.some(v=>String(v).includes('Payment authorizer')));
  assert.ok(values.some(v=>String(v).includes('Finance department')));
  assert.ok(!values.includes('Unwanted default signer'));
  const matrixHeaders=headings[language].map((title,i)=>title+'\n'+companies[i]);
  const signedSheets=wb.worksheets.filter(s=>s.getSheetValues().some(row=>row?.includes(matrixHeaders[3])));
  assert.ok(signedSheets.length>=6,'Letter, invoice summary, details and three work schedules must include the party headings');
  for(const sheet of signedSheets){
   const row=sheet.getSheetValues().find(r=>r?.includes(matrixHeaders[3]));
   assert.deepEqual([...new Set(row.filter(Boolean))],matrixHeaders);
   const rules=[];
   sheet.eachRow(r=>r.eachCell(cell=>{
    if(!/\n_+$/.test(String(cell.value)))return;
    rules.push(cell.value.split('\n').at(-1).length);
    assert.equal(cell.alignment.horizontal,'center');
    assert.equal(cell.alignment.vertical,'bottom');
    assert.ok(r.height>=50);
   }));
   assert.ok(rules.length>0&&new Set(rules).size===1,'Uniform Excel signature rules');
  }
 }
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});let page;const errors=[];
 try{
  page=await browser.newPage({viewport:{width:1600,height:1100}});await page.setContent(markup);await page.evaluate(ipc.paginate);await page.evaluate(require('../server/report-signature-layout.cjs').fitReportSignatures);
  const geometry=await page.locator('.iso-page').evaluateAll(pages=>pages.map(p=>{const main=p.querySelector('main'),sign=p.querySelector('[data-approval-block]'),footer=p.querySelector('footer');return {kind:p.dataset.section,sign:sign?.dataset.approvalBlock,mainBottom:main.getBoundingClientRect().bottom,signTop:sign?.getBoundingClientRect().top,signBottom:sign?.getBoundingClientRect().bottom,footerTop:footer.getBoundingClientRect().top,rows:main.querySelector('tbody')?.children.length||0};}));
  for(const p of geometry.filter(p=>p.kind==='details'||p.kind.startsWith('type-'))){assert.equal(p.sign,'matrix');assert.ok(p.mainBottom<=p.signTop+1);assert.ok(p.signBottom<=p.footerTop+1);assert.ok(p.rows>0);}await fs.writeFile(path.join(out,'approval-layout.json'),JSON.stringify(geometry,null,2));await page.locator('.kind-details').first().screenshot({path:path.join(out,'work-page-reserved-signatures-ar.png')});
  const tables=await page.locator('.ipc-signature-table thead tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(cell=>cell.firstChild.textContent)));
  assert.ok(tables.length>=6);
  for(const titles of tables)assert.deepEqual(titles,headings.ar);
  for(const table of await page.locator('.ipc-signature-table,.ipc-approval-table').all()){
    const lines=await table.locator('.signature-ink').evaluateAll(nodes=>nodes.map(line=>line.getBoundingClientRect().width));
    assert.ok(lines.length&&Math.min(...lines)>0&&Math.max(...lines)-Math.min(...lines)<1,'All reserved and named lines share one width per matrix');
  }
  const directory=require('../server/signature-directory.cjs').html([{name:'Eng. Ammar Muhammed',title:'CEO'}],'en');await page.setContent(directory);await page.evaluate(require('../server/report-signature-layout.cjs').fitReportSignatures);const normal=await page.locator('section>div>div').evaluate(e=>({width:e.getBoundingClientRect().width,name:e.querySelector('bdi').getBoundingClientRect().width,parent:e.parentElement.getBoundingClientRect().width}));assert.ok(normal.width<normal.parent/2);assert.ok(normal.width>=35*96/25.4-0.1&&normal.width>=normal.name+6*96/25.4-0.1);await page.screenshot({path:path.join(out,'compact-single-signature-en.png')});
  const context=await browser.newContext({viewport:{width:1700,height:1150}});await context.addInitScript(({origin,user})=>{if(location.origin===origin&&window.top===window){localStorage.setItem('priceOfferUser',JSON.stringify(user));localStorage.setItem('priceOfferApiBase',origin);localStorage.setItem('easyCommercialUiLanguage','en');localStorage.setItem('priceOfferTheme','dark');}},{origin,user});page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/progress-certificates?id='+approved.id);const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});if(await terms.isVisible()){await terms.check();await page.getByRole('button',{name:'Continue',exact:true}).click();}
  await page.getByRole('button',{name:'ISO-IPC',exact:true}).click();let dialog=page.getByRole('dialog',{name:'ISO-IPC',exact:true});await dialog.getByRole('button',{name:'Project document setup: logos, recipients and signatures',exact:true}).click();const setupDialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Project ISO-IPC document setup · '+project.name,exact:true})});
  const defaultLogos=setupDialog.getByRole('combobox',{name:'Certification letter logos',exact:true});
  assert.equal(await defaultLogos.inputValue(),'contractor');
  await defaultLogos.selectOption('all');
  await page.screenshot({path:path.join(out,'project-letter-logos.png')});
  await setupDialog.getByRole('button',{name:'Recipient and copies',exact:true}).click();await setupDialog.getByRole('textbox',{name:'Recipient organization',exact:true}).fill('Updated project recipient');await setupDialog.getByRole('button',{name:'Add copy recipient',exact:true}).click();await setupDialog.getByRole('textbox',{name:'Copy department 4',exact:true}).fill('Main contractor department');await setupDialog.getByRole('button',{name:'Signature and approval tables',exact:true}).click();await setupDialog.getByRole('textbox',{name:'Technical office · Name',exact:true}).fill('Project setup saved name');await page.screenshot({path:path.join(out,'project-signature-setup-en.png')});const refreshed=page.waitForResponse(r=>r.url().includes('/iso-ipc/preview')&&new URL(r.url()).searchParams.get('project_setup_version')==='2');await setupDialog.getByRole('button',{name:'Save this project document setup',exact:true}).click();assert.equal((await refreshed).status(),200);await setupDialog.waitFor({state:'hidden'});assert.equal((await api(scope+'/iso-ipc-settings')).data.parties.contractor.technical_office.name,'Project setup saved name');assert.equal((await api(scope+'/iso-ipc-settings')).data.copies.length,4);await dialog.getByRole('checkbox',{name:'Separate pages for each work type',exact:true}).waitFor();await page.screenshot({path:path.join(out,'visible-work-type-option-en.png')});
  const override=dialog.getByRole('combobox',{name:'Letter logos for this export',exact:true});
  assert.equal(await override.inputValue(),'all');
  const preview=page.waitForResponse(r=>r.url().includes('/iso-ipc/preview')&&new URL(r.url()).searchParams.get('letter_logos')==='contractor');
  await override.selectOption('contractor');
  assert.equal((await preview).status(),200);
  assert.equal((await api(scope+'/iso-ipc-settings')).data.letter_logos,'all');
  assert.equal((await api('/certificates/projects/'+other.id+'/iso-ipc-settings')).data.letter_logos,'contractor');
  assert.deepEqual(await imageCounts(await binary('xlsx',letterQuery)),[4]);
  assert.deepEqual(await imageCounts(await binary('xlsx',{...letterQuery,letter_logos:'contractor'})),[1]);
  await fs.writeFile(path.join(out,'all-logos-ar.pdf'),await binary('pdf',letterQuery));
  await fs.writeFile(path.join(out,'contractor-only-ar.pdf'),await binary('pdf',{...letterQuery,letter_logos:'contractor'}));
  assert.equal(db.get('SELECT snapshot_json FROM cert_revisions WHERE id=?',[approved.id]).snapshot_json,frozen);
  const webpSetup=await api(scope+'/iso-ipc-settings');
  webpSetup.data.logos.project={name:'fixture.webp',data_uri:'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'};
  webpSetup.data.logos.consultant=null;
  await api(scope+'/iso-ipc-settings','PUT',webpSetup);
  assert.deepEqual(await imageCounts(await binary('xlsx',letterQuery)),[3]);
  console.log('IPC letter logos: project setting, per-export overrides, logo counts, preview refresh and unchanged financial snapshot passed.');
  assert.deepEqual(errors,[]);
 }catch(error){if(page)await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});throw error;}finally{await browser.close();}
 console.log('ISO-IPC approval repair: per-project logos/recipient/copies, blank fixed signature matrices, financial authorization slots, work-type pages, bottom reservation, balanced signature lines, saved project setup and immutable approved finances passed.');
};
if(require.main===module){const r=require('node:child_process').spawnSync(process.execPath,[require.resolve('./test_vehicle_shipments.cjs')],{stdio:'inherit',env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});process.exitCode=r.status??1;}
