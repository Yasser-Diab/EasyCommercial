const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('I:/codingTools/playwright-cli/node_modules/playwright');
module.exports=async({origin,user,current,endpoint,api})=>{
 const output=path.resolve('tmp/materials-workshop-209-review');fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1650,height:1150}});
  await context.addInitScript(({origin,user})=>{if(location.origin===origin){localStorage.setItem('priceOfferUser',JSON.stringify(user));localStorage.setItem('priceOfferApiBase',origin);localStorage.setItem('easyCommercialUiLanguage',window.name==='qa-ar'?'ar':'en');localStorage.setItem('priceOfferTheme','dark');}},{origin,user});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(20000);
  await page.goto(origin+'/project-operations');await page.locator('[data-nav-id=project-operations],.terms-gate').first().waitFor();
  const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});
  if(await terms.isVisible()){await terms.check();await page.getByRole('button',{name:'Continue',exact:true}).click();}
  await page.locator('[data-nav-id=project-operations]').click();await page.getByRole('button',{name:'Cutting and fabrication',exact:true}).click();
  await page.getByRole('combobox',{name:'Manufacturing / work order',exact:true}).selectOption('standalone:'+current.id);
  const worksheet=page.locator('.fabrication-job > .data-entry-grid');await worksheet.waitFor();assert.equal(await page.locator('.composition-designer').count(),0);assert.equal(await worksheet.getByRole('columnheader',{name:/Calculation detail/}).count(),0);await worksheet.getByRole('button',{name:/Settings/}).first().click();const designer=page.locator('.composition-designer');await designer.locator('svg').waitFor();assert.equal(await designer.locator('svg [role=button]').count(),3);
  await designer.locator('svg [role=button]').first().click();
  const sectionHeight=designer.getByRole('spinbutton',{name:'Section height (cm)',exact:true});assert.equal(await sectionHeight.inputValue(),'40');await sectionHeight.fill('50');await page.keyboard.press('Tab');assert.equal(await sectionHeight.inputValue(),'50');await designer.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await designer.getByRole('spinbutton',{name:'Section height (cm)',exact:true}).inputValue(),'40');assert.equal(await designer.getByRole('spinbutton',{name:/^Section width \(cm\)/}).getAttribute('readonly'),'');
  const bite=designer.getByRole('spinbutton',{name:'Glass bite (mm)',exact:true});await bite.fill('12.5');await page.keyboard.press('Tab');await designer.locator('svg').waitFor();assert.equal(await bite.inputValue(),'12.5');
  await designer.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await designer.getByRole('spinbutton',{name:'Glass bite (mm)',exact:true}).inputValue(),'0');
  await designer.locator('svg [role=button]').last().click();
  const operation=designer.getByRole('combobox',{name:'Leaf operation',exact:true});await operation.selectOption('tilt');
  assert.equal(await designer.getByRole('combobox',{name:'Hinge side',exact:true}).count(),0);assert.equal(await designer.getByRole('combobox',{name:'Opening direction',exact:true}).count(),0);
  await designer.getByRole('combobox',{name:'Tilt direction',exact:true}).selectOption('up');
  for(const mode of ['45','90','arm-1','arm-2']){await designer.getByRole('combobox',{name:'Tilt mechanism',exact:true}).selectOption(mode);await designer.getByText(mode.startsWith('arm')?'Hinges are required with the tilt arm.':'This mechanism does not require separate hinges.',{exact:true}).waitFor();}
  await designer.getByRole('combobox',{name:'Tilt mechanism',exact:true}).selectOption('45');await designer.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'tilt-45-no-side-hinges-en.png')});
  await page.getByRole('button',{name:'Back to worksheet',exact:true}).click();await page.getByRole('button',{name:'Save preparation',exact:true}).click();
  const saved=await api(endpoint),nodes=[];const visit=n=>{nodes.push(n);n.children?.forEach(visit);};visit(saved.rows[0].design.root);const tilt=nodes.find(n=>n.leaf_operation==='tilt');assert.equal(tilt.tilt_mechanism,'45');assert.equal(tilt.tilt_direction,'up');assert.equal(tilt.hinge,undefined);
  await page.getByRole('button',{name:'Calculate and review',exact:true}).click();await page.getByText('Material weight and cost',{exact:false}).first().waitFor();
  await worksheet.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'worksheet-en.png')});
  await page.locator('[data-nav-id=settings]').click();
  const libraries=page.locator('[data-settings-category=libraries]');if(!await libraries.evaluate(e=>e.open))await libraries.locator(':scope > summary').click();
  const material=page.locator('.material-library');await material.getByRole('button',{name:'Spacers',exact:true}).click();await material.getByRole('columnheader',{name:/Price \/ lm/}).waitFor();
  await material.locator('[data-cell="0:5"]').dblclick();await material.locator('textarea').fill('12.5');await page.keyboard.press('Enter');await material.getByRole('button',{name:/Save changes/}).click();await material.getByText('Materials and prices saved.',{exact:true}).waitFor();assert.equal((await api('/certificates/company-library/materials?category_id=spacers')).find(p=>p.material==='Aluminium'&&p.width_mm===12).price,12.5);await material.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'spacer-library-en.png')});
  await material.getByRole('button',{name:'Glass',exact:true}).click();await material.getByRole('columnheader',{name:/^Company/}).waitFor();
  await page.evaluate(()=>{window.name='qa-ar';localStorage.setItem('easyCommercialUiLanguage','ar');});await page.goto(origin+'/settings');
  const arLib=page.locator('[data-settings-category=libraries]');await arLib.waitFor();if(!await arLib.evaluate(e=>e.open))await arLib.locator(':scope > summary').click();
  await page.locator('.material-library').getByRole('columnheader',{name:/^الشركة/}).waitFor();await page.locator('.splash-screen').waitFor({state:'hidden'});await page.locator('.material-library').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'glass-library-ar.png')});
  await arLib.locator('summary').filter({hasText:'أنظمة القطاعات والقطاعات المرتبطة'}).click();
  const profile=arLib.locator('.profile-library');await profile.getByRole('tab',{name:/جرار وسحاب/}).click();await profile.locator('.profile-system-options button').filter({hasText:'PS 6600'}).click();
  await profile.locator('.profile-cards .profile-card').first().waitFor();await profile.getByRole('combobox',{name:'وظيفة القطاع',exact:true}).selectOption('frame');await profile.locator('.profile-cards .profile-card').first().waitFor();assert.ok(!(await profile.innerText()).includes('بغداد'));await profile.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'profiles-ar.png')});
  assert.deepEqual(errors,[]);
  const pdfs={summary:await api(endpoint+'/pdf','POST',{kind:'assembly-summary',locale:'ar'}),materials:await api(endpoint+'/pdf','POST',{kind:'materials',locale:'en'}),glass:await api(endpoint+'/pdf','POST',{kind:'glass',locale:'en'}),tickets:await api(endpoint+'/pdf','POST',{kind:'tickets',locale:'en',ticket_size:{width:100,height:50}})};
  for(const [name,bytes] of Object.entries(pdfs)){assert.ok(bytes.length>500);fs.writeFileSync(path.join(output,name+'.pdf'),bytes);}
  fs.writeFileSync(path.join(output,'ui-results.json'),JSON.stringify({checks:['Nested designer visible and selectable','Fast dimensional input and undo','Typed glass and linear spacer price columns','Arabic library and bead terminology','Assembly, glass, material and 100x50 ticket PDFs'],errors},null,2));
  console.log('Workshop/library UI: English and Arabic, editable geometry, undo, structured price columns and four PDFs passed.');
 }catch(error){for(const context of browser.contexts())for(const page of context.pages()){await page.screenshot({path:path.join(output,'ui-error.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'ui-error.html'),await page.content());}throw error;}finally{await browser.close();}
};
