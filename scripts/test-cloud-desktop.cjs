const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path'),assert=require('node:assert/strict');
module.exports=async(mf,email,password)=>{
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
   await page.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url()),route=url.pathname;
     if(url.origin!==origin){errors.push('unexpected network destination');return r.abort()}
     if(route==='/'||route.startsWith('/assets/'))return r.fulfill({path:path.join('tmp/cloud-trial',route==='/'?'index.html':decodeURIComponent(route))});
     if(!/^\/(platform|api)\//.test(route))return r.fulfill({status:404});
     if(route==='/api/update/latest')return r.fulfill({json:{updateAvailable:false}});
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
