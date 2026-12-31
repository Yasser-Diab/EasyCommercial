const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
// Invoke from test_hendasa_221.cjs via EC_HD_UI_TEST. The fixture uses a
// temporary EC database and intercepts all authenticated HD requests.
module.exports=async({db,user,origin,order,frame})=>{
 require('node:fs').mkdirSync('tmp',{recursive:true})
 const root=path.resolve(process.env.EC_WORKSPACE_WEB||'dist');
 const browser=await chromium.launch({headless:true,channel:'chrome'});const errors=[];
 const page=await browser.newPage({viewport:{width:1540,height:1050}});
 try{
 await page.addInitScript(({origin,user})=>{if(location.origin===origin&&window.top===window){localStorage.setItem('priceOfferUser',JSON.stringify(user));localStorage.setItem('priceOfferApiBase',origin);localStorage.setItem('easyCommercialUiLanguage',window.innerWidth<=400?'ar':'en');localStorage.setItem('priceOfferTheme','dark');}},{origin,user});
 page.setDefaultTimeout(8500);page.on('pageerror',err=>errors.push(err.message));
 await page.route(origin+'/**',route=>{const p=new URL(route.request().url()).pathname;return p==='/project-operations'||p==='/'?route.fulfill({path:path.join(root,'index.html')}):p.startsWith('/assets/')?route.fulfill({path:path.join(root,decodeURIComponent(p))}):route.continue()});
 await page.goto(origin+'/');await page.locator('.terms-gate,[data-nav-id=project-operations]').first().waitFor();
 const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});if(await terms.isVisible()){await terms.check();await page.getByRole('button',{name:'Continue',exact:true}).click();}
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 const nav=key=>page.locator('.ec-tile[data-nav-id="'+key+'"]').click()
 const home=()=>page.locator('.ec-home').click()
 await page.locator('.ec-tile[data-nav-id=customers]').waitFor()
 await page.waitForTimeout(600)
 assert.equal(await page.locator('.entry-state-host').count(),0)
 await page.screenshot({path:'tmp/ec-home-230.png'})
 await nav('customers')
 await page.getByRole('searchbox').first().fill('Engineering customer')
 await page.locator('.ec-tile').filter({hasText:'Engineering customer'}).first().click()
 const select=page.locator('.ec-cap select')
 await select.locator('option').filter({hasText:'Hendasa 221'}).waitFor({state:'attached'})
 await select.selectOption({index:1})
 await page.screenshot({path:'tmp/ec-customer-230.png'})
 const routeChecks=[['invoice','/api/documents','workspace_project'],['offer','/api/documents','workspace_project'],['loading','/api/project-operations/loading-orders','project_id'],['delivery','/api/project-operations/delivery-notes','project_id'],['progress-certificates','/api/certificates/','project_id']]
 for(const [key,endpoint,filter] of routeChecks){
   const scoped=page.waitForResponse(r=>{
     const url=new URL(r.url())
     return url.pathname===endpoint&&!!url.searchParams.get(filter)
   })
   await nav(key)
   const response=await scoped
   assert.equal(response.status(),200)
   if(filter==='workspace_project')assert.equal(new URL(response.url()).searchParams.get(filter),'Hendasa 221')
   if(key==='invoice')assert.ok((await response.json()).items.some(row=>row.operation_no==='007777'))
   await page.locator('.ec-context button').first().click()
   await page.locator('.ec-cap select').waitFor()
   console.log('Project route passed',key)
 }
 await nav('work')
 await page.getByRole('button',{name:order.reference,exact:true}).first().waitFor()
 console.log('customer scoped work orders passed')
 await home()
 await nav('hd')
 await page.locator('.hd-login').waitFor()
 const loaded={id:'fixture-id',number:93,state:'draft',canEdit:true,revision:1}
 const data={metadata:{glass:{name:'Clear glass'},customerName:'HD demo',projectName:'P1'},excelOrder:{rows:Array.from({length:192},(_,i)=>({id:'item-'+i,F:'87',G:'125',E:'1'})),rules:{systems:[],inputChoices:{}},systemId:'a',orderCase:'a'}}
 const pack=obj=>require('node:zlib').gzipSync(JSON.stringify(obj)).toString('base64')
 await page.route('**/fabrication/hd/sessions',r=>{
   const {op}=r.request().postDataJSON()
   const result={
     context:{displayName:'Test employee',id:'hd1',permissions:['library.read','estimates.create']},
     'studio.documents.list':{items:[{...loaded,customerName:'HD demo',projectName:'P1',itemCount:192}]},
     'studio.documents.get':{...loaded,contentGzip64:pack(data)},
     'studio.library.get':{revision:13,contentGzip64:pack({materials:[{records:{a:{id:'a',code:'SH 4520',kind:'profiles'}}}]})}
   }[op]
   return r.fulfill({json:{ok:true,linkId:'sample',data:result}})
 })
 await page.reload()
 await nav('hd')
 await page.locator('.hd-home').waitFor()
 const tile=label=>page.locator('.hd-home button').filter({hasText:label}).first().click()
 await page.screenshot({path:'tmp/ec-hd-230.png'})
 await tile('HD library')
 await page.getByText('SH 4520').waitFor()
 await click('HD dashboard');await tile('All orders')
 await click('List')
 await page.locator('[data-estimate]').click()
 await page.locator('.hd-windowed').waitFor()
 assert.equal(await page.getByLabel('Glass description',{exact:true}).inputValue(),'Clear glass')
 const cell=page.locator('[data-cell="0-3"]')
 await cell.fill('');await cell.pressSequentially('123')
 await page.locator('.hd-windowed').evaluate(e=>{e.scrollTop=e.scrollHeight})
 await page.locator('[data-cell="191-3"]').waitFor({state:'attached'})
 assert.equal(await cell.inputValue(),'123')
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.cell),'0-3')
 page.once('dialog',d=>d.dismiss())
 await click('← Back to orders')
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.cell),'0-3')
 await page.keyboard.type('4')
 assert.equal(await cell.inputValue(),'1234')
 await home()
 await page.locator('.ec-hero button').click()
 await cell.waitFor({state:'attached'})
 assert.equal(await cell.inputValue(),'1234')
 page.once('dialog',d=>d.accept())
 await click('← Back to orders')
 await page.locator('.hd-grid [data-estimate]').waitFor()
 await page.locator('.hd-grid [data-estimate]').click()
 await page.locator('[data-cell="0-3"]').waitFor()
 page.once('dialog',d=>d.accept())
 await click('Delete row 1')
 await page.keyboard.type('73')
 assert.equal(await page.locator('[data-cell="0-0"]').inputValue(),'73')
 page.once('dialog',d=>d.accept())
 await click('← Back to orders')
 console.log('HD dashboard, library, fast input, cancel, resume and list return passed')
 await home()
 await nav('entry')
 await page.locator('.entry-state-host').waitFor()
 const checks=[]
 const paste=async(locator,text)=>locator.evaluate((element,text)=>{const data=new DataTransfer();data.setData('text/plain',text);element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));},text);
 await page.locator('[data-smart-cell="0:building_unit"]').waitFor();
 console.log('UI: pasting 100 rows');await paste(page.locator('[data-smart-cell="0:building_unit"]'),Array.from({length:100},(_,i)=>'Building A\tApartment '+i+'\tOpening '+i).join('\n'));
 await page.waitForFunction(()=>document.querySelector('[data-smart-cell="0:description"]')?.innerText==='Opening 0');
 console.log('UI: 100 rows ready');const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 for(const key of ['width_cm','height_cm','item_count','rate']){
  console.log('UI: typing '+key);const container=page.locator('[data-smart-cell-container="0:'+key+'"]');await container.click();await page.keyboard.type('123.45',{delay:0});
  const input=page.locator('[data-smart-cell="0:'+key+'"]');assert.equal(await input.inputValue(),'123.45',key+' keeps all rapid digits');
  await input.evaluate(el=>el.setSelectionRange(2,2));await page.keyboard.type('67',{delay:0});assert.equal(await input.inputValue(),'12673.45');
  await page.waitForTimeout(250);assert.equal(await input.evaluate(el=>el.selectionStart),4,key+' keeps caret through parent refresh');
  await page.keyboard.press('ArrowLeft');await page.keyboard.press('Backspace');assert.equal(await input.inputValue(),'1273.45');
  await page.keyboard.press('Enter');checks.push(key+' rapid entry, mid-value edit, caret and commit');
 }
 const description=page.locator('[data-smart-cell-container="0:description"]');await description.click();await page.keyboard.type('Fast typing retains every character',{delay:0});
 const text=page.locator('[data-smart-cell="0:description"]');assert.equal(await text.innerText(),'Fast typing retains every character');
 await text.evaluate(el=>{const range=document.createRange();range.setStart(el.firstChild,5);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);});
 await page.keyboard.type('NEW ',{delay:0});await page.waitForTimeout(250);assert.equal(await text.innerText(),'Fast NEW typing retains every character');assert.equal(await text.evaluate(()=>getSelection().anchorOffset),9);
 await page.keyboard.press('Tab');await description.dblclick();assert.equal(await text.innerText(),'Fast NEW typing retains every character');await page.keyboard.press('Tab');
 checks.push('100 rows: fast text, mid-text insert, caret through suggestion refresh and reopen');

 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1})
 console.log('Editor checks passed',checks.length)
 await home()
 await nav('customers')
 const probe=page.locator('.ec-search input')
 await probe.pressSequentially('123')
 assert.equal(await probe.inputValue(),'123')
 await probe.press('ArrowLeft');await probe.pressSequentially('4')
 assert.equal(await probe.inputValue(),'1243')
 console.log('after editor fast typing passed')
 await home()
 await page.locator('.ec-hero button').click()
 assert.equal(await page.locator('[data-smart-cell="0:description"]').innerText(),'Fast NEW typing retains every character')
 page.on('dialog',d=>d.accept())
 await home()
 await page.locator('[data-nav-id=project-operations]').click();
 await click('Hendasa 221');await click('Work Orders & Loading');await click(order.reference);
 await page.locator('dialog .ec-card-preview canvas').first().waitFor({timeout:30000})
 await page.keyboard.press('Escape')
 const workCard=page.locator('.ec-record:visible').filter({hasText:order.reference}).first()
 await workCard.getByRole('button',{name:'Report settings',exact:true}).click()
 await page.locator('dialog:visible').filter({hasText:'Material Requisition'}).first().waitFor()
 await page.keyboard.press('Escape')
 await workCard.locator('.ec-open').click()
 await page.locator('summary').filter({hasText:'Engineering review'}).click();
 await page.getByText('Profile and glass set for this order',{exact:false}).first().waitFor();
 const picker=page.locator('details').filter({has:page.getByText('Engineering review',{exact:false})}).last();
 await click('Choose from HD');
 const search=page.getByRole('textbox',{name:'Frame',exact:true});await search.fill('6020');
 await page.getByRole('listbox',{name:'Frame HD',exact:true}).waitFor();await search.press('Enter');
 await click('Save material selections');
 await page.getByText('HD materials saved').first().waitFor();
 await page.getByRole('button',{name:/6020/}).first().waitFor();
 await page.screenshot({path:'tmp/ws-engineering-230.png'});
 await page.locator('summary').filter({hasText:'Opening ticket and barcode'}).click();
 const input=page.getByPlaceholder('Scan or enter ticket code').first();await input.fill(frame);await input.press('Enter');
 await click('Load onto vehicle');
 await page.getByText('Reserved for this vehicle pending confirmation').waitFor();await page.screenshot({path:'tmp/ws-vehicle-230.png'});
 assert.equal(db.get('SELECT COUNT(*) n FROM ops_ticket_allocations WHERE load_id IS NULL').n,1);
 await click('Undo last scan');await page.getByText('Reserved for this vehicle pending confirmation').waitFor({state:'hidden'});
 assert.equal(db.get('SELECT COUNT(*) n FROM ops_ticket_allocations WHERE load_id IS NULL').n,0);
 await page.setViewportSize({width:390,height:800})

 await page.goto(origin+'/')
 await page.locator('.ec-tile[data-nav-id=customers]').waitFor()
 await page.waitForTimeout(800)
 await page.screenshot({path:'tmp/ec-ar-phone-230.png'})
 assert.equal(await page.locator('.workspace').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true)
 await nav('settings')
 await page.locator('.settings-category').first().waitFor()
 assert.deepEqual(errors,[]);console.log('Vite asset UI engineering / global card / scan / undo passed');
 }catch(e){await page.screenshot({path:'tmp/ws-error.png'});console.log(errors, (await page.locator('body').innerText()).slice(-790));throw e;}finally{await browser.close();}
};
