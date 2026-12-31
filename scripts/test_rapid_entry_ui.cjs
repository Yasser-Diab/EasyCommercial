const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('I:/codingTools/playwright-cli/node_modules/playwright');
module.exports=async({origin,user,standalone,api,project})=>{
 const target=path.resolve('tmp/entry-and-standalone-208'),browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),errors=[],checks=[];
 let context;try{
 context=await browser.newContext({viewport:{width:1600,height:1100}});
 await context.addInitScript(({origin,user})=>{if(location.origin===origin&&window.top===window){localStorage.setItem('priceOfferUser',JSON.stringify(user));localStorage.setItem('priceOfferApiBase',origin);localStorage.setItem('easyCommercialUiLanguage',window.name==='qa-ar'?'ar':'en');localStorage.setItem('priceOfferTheme','dark');}},{origin,user});
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 console.log('UI: opening entry');await page.goto(origin+'/entry');await page.locator('[data-smart-cell="0:building_unit"],.terms-gate').first().waitFor();const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});if(await terms.isVisible()){await terms.check();await page.getByRole('button',{name:'Continue',exact:true}).click();}
 const paste=async(locator,text)=>locator.evaluate((element,text)=>{const data=new DataTransfer();data.setData('text/plain',text);element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));},text);
 await page.locator('[data-smart-cell="0:building_unit"]').waitFor();
 console.log('UI: pasting 100 rows');await paste(page.locator('[data-smart-cell="0:building_unit"]'),Array.from({length:100},(_,i)=>'Building A\tApartment '+i+'\tOpening '+i).join('\n'));
 await page.waitForFunction(()=>document.querySelector('[data-smart-cell="0:description"]')?.innerText==='Opening 0');
 console.log('UI: 100 rows ready');const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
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
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});await page.screenshot({path:path.join(target,'entry-100-rows.png')});
 await page.locator('[data-nav-id=project-operations]').click();await page.getByRole('button',{name:'Cutting and fabrication',exact:true}).click();
 const workspace=page.locator('.fabrication-workspace');await workspace.getByRole('combobox',{name:'Manufacturing / work order',exact:true}).selectOption('standalone:'+standalone.id);
 const grid=workspace.locator('.data-entry-grid').first();await grid.locator('tbody tr').first().waitFor();
 await grid.locator('[data-cell="0:2"]').dblclick();await page.keyboard.press('Control+a');await page.keyboard.type('123.45',{delay:0});assert.equal(await grid.locator('textarea').inputValue(),'123.45');await page.keyboard.press('Enter');
 await grid.getByRole('button',{name:'Insert rows',exact:true}).click();
 await grid.locator('[data-cell="0:0"]').click();await page.keyboard.type('Standalone rapid description',{delay:0});assert.equal(await grid.locator('textarea').inputValue(),'Standalone rapid description');
 await page.keyboard.press('Tab');await grid.locator('[data-cell="0:0"]').dblclick();assert.equal(await grid.locator('textarea').inputValue(),'Standalone rapid description');await page.keyboard.press('Escape');
 checks.push('Shared manufacturing grid: rapid numeric/text replacement and latest draft commit');
 // Create a new order through the visible entry point without selecting any WO.
 await workspace.getByRole('button',{name:'New assembly / manufacturing order — no WO',exact:true}).click();await workspace.getByRole('textbox',{name:'Manufacturing order title',exact:true}).first().fill('Created directly in UI');
 await workspace.getByRole('button',{name:'Create manufacturing order',exact:true}).click();await workspace.getByRole('heading',{name:/Created directly in UI/}).waitFor();assert.equal(await workspace.locator('.data-entry-grid tbody tr:has(td[data-cell])').count(),0);
 const empty=workspace.locator('.data-entry-grid table');await empty.focus();await paste(empty,'New opening A\nNew opening B');assert.equal(await workspace.locator('.data-entry-grid tbody tr:has(td[data-cell])').count(),2);await workspace.locator('[data-cell="0:0"]').click();await page.keyboard.type('New opening',{delay:0});await page.keyboard.press('Tab');
 await page.screenshot({path:path.join(target,'standalone-created-en.png')});

 await require('./test_other_entry_grids_ui.cjs')({page,origin,api,project,checks});
 await page.evaluate(()=>{window.name='qa-ar';localStorage.setItem('easyCommercialUiLanguage','ar');});await page.goto(origin+'/project-operations');await page.locator('[data-nav-id=project-operations]').click();await page.getByRole('button',{name:'القص والتجميع والتصنيع',exact:true}).click();
 await page.locator('.fabrication-workspace h2').waitFor();await page.getByRole('combobox',{name:'أمر التصنيع أو التشغيل',exact:true}).selectOption('standalone:'+standalone.id);await page.locator('.fabrication-job .data-entry-grid tbody tr').first().waitFor();await page.screenshot({path:path.join(target,'standalone-ar.png')});
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(target,'ui-results.json'),JSON.stringify({checks,errors,cpuThrottle:4,rows:100},null,2));console.log(checks.join('\n'));
 }catch(error){console.error(error);for(const p of context.pages())await p.screenshot({path:path.join(target,'ui-error.png')}).catch(()=>{});throw error;}finally{await browser.close();}
};
