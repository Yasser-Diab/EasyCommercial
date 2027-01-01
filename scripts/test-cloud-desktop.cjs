const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path'),assert=require('node:assert/strict');
module.exports=async(mf,email,password,staff=false)=>{
 const app=await chromium.launch({headless:true});
 const origin='http://localhost:9087';
 try{
  for(const lang of ['en','ar']){
   const page=await app.newPage({viewport:{width:1440,height:920},...(lang==='ar'?{userAgent:'Android Chrome',hasTouch:true}:{})});
   page.setDefaultTimeout(12000);
   const errors=[],calls=new Set();
   page.on('pageerror',e=>errors.push(e.name));
   await page.addInitScript(lang=>{
     localStorage.setItem('easyCommercialUiLanguage',lang);
     localStorage.setItem('priceOfferApiBase','http://localhost:4181');
     localStorage.setItem('priceOfferUser',JSON.stringify({id:99999,role:'admin'}));
   },lang);
   let draftReview=false;
   await page.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url()),route=url.pathname;
     if(url.origin!==origin){errors.push('unexpected network destination');return r.abort()}
     if(route==='/'||route.startsWith('/assets/'))return r.fulfill({path:path.join('tmp/cloud-trial',route==='/'?'index.html':decodeURIComponent(route))});
     if(!/^\/(platform|api)\//.test(route))return r.fulfill({status:404});
     if(route==='/api/update/latest')return r.fulfill({json:{updateAvailable:false}});
     if(draftReview&&route.endsWith('/removal'))return r.fulfill({json:{name:'QA Owner '+lang,code:'CL900',
       projects:[{id:1,code:'PRJ100',name:'QA New Centre'}],drafts:[
         {id:1,document_type:'invoice',operation_no:'QA-123',project:'QA New Centre'},
         {id:2,document_type:'price_offer',operation_no:'QA-124',project:'QA New Centre'}],problems:{},blocked:false,stamp:'preview-only'}});
     calls.add(route);
     const method=req.method();
     const res=await mf.dispatchFetch('http://localhost/trial'+route+url.search,{method,headers:{authorization:req.headers().authorization||'','content-type':'application/json'},body:req.postData()??undefined});
     if(!res.ok)errors.push(route+' '+res.status);
     await r.fulfill({status:res.status,body:Buffer.from(await res.arrayBuffer()),contentType:res.headers.get('content-type')||'application/json'});
   });
   try{
     await page.goto(origin);
     await page.locator('[name=email]').fill(email);
     await page.locator('[name=password]').fill(password);
     await page.getByRole('button',{name:'Continue',exact:true}).click();
     await page.getByRole('button',{name:'Open company',exact:true}).click();
     await page.locator('.terms-gate,.ec-wordmark').first().waitFor();
     if(await page.locator('.terms-gate').isVisible()){await page.locator('.terms-gate input').check();await page.locator('.terms-gate button').click()}
     await page.locator('.ec-wordmark').waitFor();
     if(staff){
       await page.setViewportSize({width:360,height:720});
       assert.equal(await page.locator('.ec-tile[data-nav-id=invoice],.ec-window .primary').count(),0);
       await page.locator('.ec-tile[data-nav-id=payments]').click();
       await page.waitForSelector('.ec-records > *');
       assert.equal(await page.locator('.ec-records button.icon-button,.payments-panel:visible').count(),0);
       assert.deepEqual(errors,[]);
       console.log('Read-only payments and blocked invoice navigation passed',lang);
       continue;
     }
     const badge=page.locator('.ec-work-clock:visible').first();
     if(await badge.count()){
       const dot=await badge.locator('.presence-dot').boundingBox();
       assert(dot&&dot.height===dot.width);
       await badge.locator('button').click();
       assert(await badge.locator('.ec-clock-details').isVisible());
       await page.keyboard.press('Escape');
     }
     await page.locator('.ec-tile[data-nav-id=customers]').click();
     await page.locator('.ec-cap button').filter({hasText:lang==='ar'?'تقرير العملاء':'Customer report'}).first().click();
     const customerReport=page.locator('.ec-customer-report');
     await customerReport.locator('tfoot').waitFor({timeout:45000});
     await customerReport.locator('select').first().selectOption('yes');
     await page.waitForFunction(()=>{const rows=document.querySelectorAll('.ec-customer-report tbody tr');return rows.length&&Array.from(rows).every(r=>Number(r.cells[5].textContent)>0)});
     await page.setViewportSize({width:390,height:790});
     if(process.env.AM_TEST_TEMP)await page.screenshot({path:path.join(process.env.AM_TEST_TEMP,'customers-'+lang+'.png')});
     await page.keyboard.press('Escape');
     await customerReport.waitFor({state:'detached',timeout:5000});
     const rtl=lang==='ar';
     await page.locator('.ec-search input').first().fill('QA customer '+lang);
     await page.locator('.ec-tiles .ec-tile').filter({hasText:'QA customer '+lang}).first().click();
     await page.locator('[data-nav-id=customer-data]:visible').first().click();
     const editor=page.locator('.ec-customer-editor');
     await editor.locator('[name="display_name"]').waitFor();
     const wide=()=>page.evaluate(()=>[...document.querySelectorAll('.ec-customer-editor,.pc-dialog[open]')].some(e=>e.scrollWidth>e.clientWidth+3));
     assert(!await wide(),'customer page is wider than phone');
     await editor.locator('[name="display_name"]').fill('QA Owner '+lang);
     await editor.locator('[name="contact_name"]').fill('Customer contact');
     await editor.locator('form button[type=submit]').click();
     await editor.locator('.ec-owner-name').filter({hasText:'QA Owner '+lang}).waitFor();
     await editor.locator('.ec-customer-nav button').nth(1).click();
     const projects=editor.locator('.ec-client-projects');
     await projects.getByText('River Centre',{exact:true}).waitFor();
     if(process.env.AM_TEST_TEMP)await page.screenshot({path:path.join(process.env.AM_TEST_TEMP,'linked-'+lang+'.png')});
     await projects.locator('article button').first().click();
     const dlg=page.locator('.pc-dialog[open]').last();
     await dlg.getByLabel(rtl?'الاسم الرسمي':'Official name',{exact:true}).fill('QA New Centre');
     assert(!await wide(),'project editor is wider than phone');
     await dlg.locator('button[type=submit]').click();
     await projects.getByText('QA New Centre',{exact:true}).waitFor();
     await editor.locator('.ec-customer-nav button').nth(2).click();
     await dlg.locator('.report-logo-card').first().waitFor();
     await page.keyboard.press('Escape');
     await editor.locator('.ec-customer-nav button').nth(3).click();
     await dlg.locator('.pc-advance-settings').waitFor();
     await page.keyboard.press('Escape');
     await editor.locator('.ec-customer-heading .ec-remove-customer').click();
     await dlg.locator('.ec-remove-customer').waitFor();
     await dlg.getByText('QA New Centre',{exact:true}).waitFor();
     await page.keyboard.press('Escape');
     draftReview=true;
     await editor.locator('.ec-customer-heading .ec-remove-customer').click();
     const warning=dlg.locator('.ec-draft-warning');
     await warning.waitFor();
     assert.equal(await warning.locator('li').count(),2);
     assert(await dlg.locator('.ec-remove-customer').isDisabled());
     if(process.env.AM_TEST_TEMP)await page.screenshot({path:path.join(process.env.AM_TEST_TEMP,'warning-'+lang+'.png')});
     await warning.locator('input').check();
     assert(await dlg.locator('.ec-remove-customer').isEnabled());
     assert(!await wide(),'delete warning is wider than phone');
     draftReview=false;
     await page.keyboard.press('Escape');
     await page.setViewportSize({width:1280,height:800});
     await editor.locator('.ec-customer-nav button').first().click();
     assert.equal(await editor.locator('[name="contact_name"]').inputValue(),'Customer contact');
     if(process.env.AM_TEST_TEMP)await page.screenshot({path:path.join(process.env.AM_TEST_TEMP,'profile-'+lang+'.png')});
     await editor.locator('.ec-customer-heading .ec-remove-customer').click();
     await dlg.getByText('QA Owner '+lang,{exact:true}).waitFor();
     await dlg.locator('.ec-remove-customer').click();
     await page.locator('.ec-search input').first().waitFor();
     console.log('Customer identity, contact, project rename, defaults, logos, draft warning and deletion passed',lang);
     await page.setViewportSize({width:1280,height:800});
     await page.locator('[data-nav-id=dashboard]:visible').first().click();
     await page.locator('.ec-tile[data-nav-id=settings]').click();
     await page.locator('[data-settings-category=connection] summary').click();
     assert.equal(await page.locator('.server-settings-panel').count(),0);
     await page.locator('[data-settings-category=users] summary').click();
     await page.locator('#settings-users select option:nth-child(2)').waitFor({state:'attached'});
     assert(calls.has('/api/cloud/invitations'));
     assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('priceOfferUser')).id),99999);
     await page.waitForTimeout(400);
     assert(calls.has('/api/bootstrap')&&calls.has('/api/lookups'));
     assert(!Array.from(calls).some(p=>/^\/api\/(manager|admin)/.test(p)));
     await page.locator('[data-settings-category=employee-permissions] summary').first().click();
     const staffList=page.locator('.ec-staff-row');
     await staffList.first().waitFor();
     await staffList.filter({hasText:lang==='ar'?'موظف':'Employee'}).locator('button:enabled').first().click();
     const permissions=page.locator('.ec-employee-editor');
     await permissions.waitFor();
     const work=permissions.locator('[data-policy=work] input'),loading=permissions.locator('[data-policy=loading] input');
     await work.first().check();await work.nth(1).check();await work.nth(2).uncheck();
     await loading.first().check();await loading.nth(1).uncheck();await loading.nth(2).check();
     const toggles=permissions.locator('[data-policy=payments] input');
     await toggles.first().check();
     await toggles.last().check();
     await toggles.first().uncheck();
     assert(await toggles.last().isDisabled()&&!(await toggles.last().isChecked()));
     await page.setViewportSize({width:360,height:720});
     const overflow=()=>page.locator('.workspace').first().evaluate(w=>({extra:w.scrollWidth-w.clientWidth,height:w.clientHeight,
       over:[...w.querySelectorAll('*')].filter(n=>{const b=n.getBoundingClientRect();return b.width>0&&(b.left< -2||b.right>innerWidth+2)&&!n.closest('.table-scroll,.ec-sheet-strip')}).map(n=>n.tagName+'.'+n.className).slice(0,6)}));
     const info=await overflow();
     console.log('Mobile settings geometry',lang,JSON.stringify(info));
     assert.deepEqual(info.over,[]);
     const saved=page.waitForResponse(r=>r.url().includes('/api/users/')&&r.request().method()==='PUT');
     await permissions.locator('button.primary').first().click();
     const updated=await saved;
     assert.equal(updated.status(),200);
     const account=await updated.json();
     assert(account.document_permissions.work.create&&!account.document_permissions.work.edit);
     assert(!account.document_permissions.loading.create&&account.document_permissions.loading.edit);
     assert.equal(account.document_permissions.payments.view,false);
     assert.equal(account.document_permissions.payments.delete,false);
     await permissions.waitFor({state:'detached'});
     const id=account.id;
     await staffList.filter({hasText:'#'+id}).locator('button:enabled').first().click();
     assert.equal(await toggles.first().isChecked(),false);
     assert(await work.nth(1).isChecked()&&!(await work.nth(2).isChecked()));
     assert(await loading.nth(2).isChecked()&&!(await loading.nth(1).isChecked()));
     await permissions.locator('button[type=button]').first().click();
     page.once('dialog',d=>d.accept());
     await page.locator('[data-nav-id=dashboard]:visible').first().click();
     await page.locator('.ec-wordmark').waitFor();
     await page.evaluate(()=>{document.documentElement.dataset.theme='gold'});
     await page.locator('.ec-tile[data-nav-id=analytics]').click();
     await page.locator('.analytics-comparison-card').waitFor();
     for(const [width,height] of [[320,620],[390,780],[1024,650],[1440,920]]){
       await page.setViewportSize({width,height});
       await page.waitForTimeout(170);
       const report=await page.evaluate(()=>{
         const w=document.querySelector('.workspace'),dock=document.querySelector('.ec-dock').getBoundingClientRect(),panel=w.querySelector('.dashboard-analytics-panel');
         const outside=[panel,...panel.querySelectorAll('strong,.metric,.dashboard-bar-row,span')].filter(el=>{const rect=el.getBoundingClientRect();return rect.width&&(rect.left< -1||rect.right>innerWidth+1||el.scrollWidth>el.clientWidth+2)}).map(el=>el.tagName+'.'+el.className).slice(0,5);
         w.scrollTop=w.scrollHeight;
         const remainder=w.getBoundingClientRect().bottom-dock.top;
         return {outside,remainder,bottom:Math.round(w.scrollHeight-w.scrollTop-w.clientHeight),dock:Math.round(dock.bottom-innerHeight)}
       });
       console.log('Viewport',width,lang,JSON.stringify(report),JSON.stringify(await overflow()));
       if(process.env.AM_TEST_TEMP&&width===390){
         await page.locator('.analytics-summary-strip').evaluate(n=>n.scrollIntoView({block:'start'}));
         await page.screenshot({path:path.join(process.env.AM_TEST_TEMP,'report-'+lang+'.png')});
       }
       assert.deepEqual(report.outside,[]);
       assert(report.bottom<=1&&report.remainder<=1&&report.dock<=1);
     }
     await page.locator('[data-nav-id=dashboard]:visible').first().click();
     await page.locator('.ec-wordmark').waitFor();
     await page.locator('.ec-tile[data-nav-id=settings]').click();
     if(lang==='ar'){
       // A fast replacement key must land on the clicked cell even before the next frame.
       await page.locator('[data-nav-id=dashboard]:visible').first().click();
       await page.locator('.ec-window .primary:visible').first().click();
       const cell=page.locator('[data-smart-cell-container="0:description"]').first();
       await cell.dblclick();
       await page.keyboard.type('Original');
       await page.keyboard.press('Enter');
       await page.waitForFunction(()=>document.activeElement.dataset.smartCellContainer==='1:description');
       await cell.click();
       await page.keyboard.type('99');
       const editor=cell.locator('[data-smart-cell]');
       assert.equal(await editor.innerText(),'99');
       await page.keyboard.press('Escape');
       await page.waitForFunction(()=>document.activeElement.dataset.smartCellContainer==='0:description');
       assert.equal(await editor.innerText(),'Original');
       const tools=page.locator('.smart-table-section:visible .ec-sheet-strip').first();
       await page.evaluate(()=>{document.documentElement.dataset.theme='gold'});
       await cell.scrollIntoViewIfNeeded();
       const outline=await cell.evaluate(c=>getComputedStyle(c).outlineColor);
       assert.equal(outline,'rgb(240, 197, 82)');
       const second=page.locator('[data-smart-cell-container="1:description"]:visible').first();
       await second.click();
       await tools.locator('[data-tool=up]').waitFor();
       await tools.locator('[data-tool=down]').click();
       await page.waitForFunction(()=>document.querySelector('[data-smart-cell="1:description"]')?.innerText.trim()==='Original');
       await tools.locator('[data-tool=undo]').click();
       await page.waitForFunction(()=>document.querySelector('[data-smart-cell="1:description"]')?.innerText.trim()==='');
       await tools.locator('[data-tool=redo]').click();
       await page.waitForFunction(()=>document.querySelector('[data-smart-cell="1:description"]')?.innerText.trim()==='Original');
       await second.click();await page.keyboard.type('Tag-009');await page.keyboard.press('Enter');
       await second.click();await second.scrollIntoViewIfNeeded();
       const grip=second.locator('.ec-sheet-grip');
       const expand=page.locator('.smart-table-section:visible .expand-table-button').first();
       for(const full of [false,true]){
         if(full)await expand.click();
         await second.scrollIntoViewIfNeeded();
         for(const theme of ['light','dark','gold']){
           await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
           await page.waitForTimeout(100);
           const handle=await grip.boundingBox(),sourceCell=await second.boundingBox();
           assert(handle&&Math.abs(handle.x-sourceCell.x)<2&&Math.abs(handle.y+handle.height-sourceCell.y-sourceCell.height)<2,JSON.stringify({full,theme,handle,sourceCell}));
         }
       }
       await grip.waitFor();
       const source=await grip.boundingBox(),target=await page.locator('[data-smart-cell-container="2:description"]:visible').first().boundingBox();
       await page.mouse.move(source.x+source.width/2,source.y+source.height/2);
       await page.mouse.down();await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:4});await page.mouse.up();
       const gear=page.locator('.ec-sheet-settings:visible');
       await gear.waitFor();
       const g=await gear.boundingBox();
       assert(g.y>=target.y+target.height&&g.x>target.x-20&&g.x<target.x+target.width,JSON.stringify({target,g}));
       if(process.env.EC_GRID_ARTIFACTS){
         const frame=await page.locator('.smart-entry-table:visible').first().boundingBox();
         await page.screenshot({path:path.join(process.env.EC_GRID_ARTIFACTS,'entry-corner.png'),
            clip:{x:Math.max(0,target.x-65),y:frame.y,width:Math.min(760,target.width+215),height:g.y-frame.y+52}});
       }
       await gear.click();
       await page.locator('.ec-sheet-menu [role=menuitemradio]').last().click();
       await page.waitForFunction(()=>document.querySelector('[data-smart-cell="2:description"]')?.innerText.trim()==='Tag-010');
       await tools.locator('[data-tool=undo]').click();
       await page.waitForFunction(()=>document.querySelector('[data-smart-cell="2:description"]')?.innerText.trim()==='');
       const phone=await page.context().newCDPSession(page);
       const press=async(type,loc)=>{
         const b=loc&&await loc.boundingBox();
         await phone.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:b?[{x:b.x+b.width/2,y:b.y+b.height/2}]:[]});
       };
       await press('Start',cell);
       await page.waitForTimeout(2140);
       assert.equal(await page.locator('.smart-cell-context-menu').count(),0);
       await page.locator('.smart-cell-context-menu').waitFor({timeout:1550});
       await press('Move',second);
       await page.waitForTimeout(120);
       assert.equal(await page.locator('.smart-cell-context-menu').count(),0);
       assert.equal(await page.locator('.cell-combo.selected-cell:visible').count(),2);
       await press('End');
       await expand.click();
       console.log('Normal/expanded cell corners in light, dark and gold, series and one-step Undo passed');
       await page.locator('[data-nav-id=dashboard]:visible').first().click();
       await page.locator('.ec-tile[data-nav-id=progress-certificates]:visible').first().click();
       await page.setViewportSize({width:390,height:844});
       await page.locator('.pc-tabs:visible button').nth(1).click();
       const grid=page.locator('.pc-grid:visible').first();
       await grid.waitFor();
       assert(await grid.evaluate(g=>{
         const [index,description]=g.querySelectorAll('thead th');
         return getComputedStyle(g).direction==='rtl' && index.getBoundingClientRect().left>description.getBoundingClientRect().left;
       }));
       const unit=grid.locator('td[data-column=unit]').first();
       await unit.dblclick();
       await page.keyboard.type('m');
       await page.locator('.pc-grid-suggestions').waitFor();
       await page.keyboard.press('ArrowDown');
       await page.keyboard.press('Escape');
       await page.waitForFunction(()=>document.activeElement.dataset.column==='unit');
       assert.equal((await unit.innerText()).trim(),'');
       console.log('Arabic entry cancel, certificate RTL and suggestion cancel passed');
       const ct=page.locator('.pc-grid-section:visible .ec-sheet-strip').first();
       await unit.click();
       await ct.locator('[data-tool=edit]').click();
       await page.keyboard.type('abc');
       await ct.locator('[data-tool=cancel]').click();
       assert.equal((await unit.innerText()).trim(),'');
       const description=grid.locator('td[data-column=description]').first();
       await description.dblclick();
       await page.keyboard.type('A09');
       await page.setViewportSize({width:390,height:381});
       await page.waitForTimeout(400);
       const position=await page.evaluate(()=>{const box=document.activeElement.getBoundingClientRect();return [document.activeElement.dataset.cellEditor!==undefined,box.top,box.bottom]});
       assert(position[0]&&position[1]>=0&&position[2]<=381,JSON.stringify(position));
       await page.setViewportSize({width:390,height:844});
       await ct.locator('[data-tool=accept]').click();
       await page.waitForFunction(()=>document.querySelector('.pc-grid td[data-column=description]')?.innerText.includes('A09'));
       await grid.locator('td[data-column=description]').nth(1).click();
       await ct.locator('[data-tool=down]').click();
       await page.waitForFunction(()=>document.querySelectorAll('.pc-grid td[data-column=description]')[1]?.innerText.includes('A09'));
       await gear.waitFor();
       const dst=grid.locator('td[data-column=description]').nth(1);
       const gearRect=await gear.boundingBox(),dstRect=await dst.boundingBox();
       assert(gearRect.y>=dstRect.y+dstRect.height,JSON.stringify({gearRect,dstRect}));
       await gear.tap();
       await page.getByRole('menuitemradio').last().tap();
       await page.waitForFunction(()=>document.querySelectorAll('.pc-grid td[data-column=description]')[1]?.innerText.includes('A10'));
       await ct.locator('[data-tool=undo]').click();
       await page.waitForFunction(()=>!document.querySelectorAll('.pc-grid td[data-column=description]')[1]?.innerText.includes('A09'));
       await description.click();
       const corner=await description.locator('.ec-sheet-grip').boundingBox();
       const cellBounds=await description.boundingBox();
       assert(corner&&Math.abs(corner.x-cellBounds.x)<2&&Math.abs(corner.y+corner.height-cellBounds.y-cellBounds.height)<2);
       const beforeRows=await grid.locator('tbody tr[data-grid-row]').count();
       await page.keyboard.press('Delete');
       await page.waitForTimeout(140);
       assert.equal(await page.locator('[role=dialog]:visible').count(),0,'Delete must never open a row dialog');
       assert.equal((await description.innerText()).trim(),'');
       assert.equal(await grid.locator('tbody tr[data-grid-row]').count(),beforeRows);
       await ct.locator('[data-tool=undo]').click();
       await page.waitForFunction(()=>document.querySelector('.pc-grid td[data-column=description]')?.innerText.includes('A09'));
       console.log('Mobile certificate keyboard, delete cell without losing row, Undo and cancel passed');

     }
     assert.deepEqual(errors,[]);
     console.log('Desktop passed',lang,calls.size,'routes');
    }catch(err){console.log(err.stack?.slice(0,650));console.log('calls',Array.from(calls).join(', '));throw err}finally{if(errors.length)console.log('UI errors',errors.slice(0,8));await page.close()}
  }
 }finally{await app.close()}
};
