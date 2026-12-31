const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {createServer}=require('../server/index.cjs');
const {compactIngest}=require('../server/manager_gateway.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
async function main(){
 const small={subscriptions:[{id:5}],payments:[{id:9}],company:{id:5}};
 assert.deepEqual(compactIngest({data:{...small,logs:[{huge:true}],company:{id:5,logs:['test']}}}),{data:small});
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'ec-settings-pilot-'));
 const direct=global.fetch;
 global.fetch=async()=>Response.json({has_access:true,can_use_app:true,plans:[{id:'test',name:'Sample',monthly:100,annually:1000}],events:[]});
 const app=await createServer({dataDir,dbPath:path.join(dataDir,'test.db'),port:0});
 const server=await app.listen(0,'127.0.0.1');
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
  const password=crypto.randomUUID(),db=app.database;
  db.run("INSERT OR REPLACE INTO app_settings(key,value) VALUES('company_profile',?)",[JSON.stringify({free_access_until:'2099-01-01T00:00:00Z'})]);
  db.run("INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,?,?)",['qa','QA','manager',crypto.createHash('sha256').update(password).digest('hex')]);
  const {user}=await (await direct(origin+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'qa',password})})).json();
  let saves=0;
  const save=db.saveNow.bind(db);
  db.saveNow=()=>{saves++;save()};
  await direct(origin+'/api/users/'+user.id+'/presence',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(saves,1);
  for (const lang of ['en','ar']){
    const page=await browser.newPage({viewport:{width:1380,height:960}});
    page.setDefaultTimeout(6500);
    const errors=[],billing=[];
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
    await page.addInitScript(({origin,user,lang})=>{if(location.origin===origin){localStorage.setItem('priceOfferUser',JSON.stringify(user));localStorage.setItem('priceOfferApiBase',origin);localStorage.setItem('easyCommercialUiLanguage',lang);localStorage.setItem('priceOfferTheme','dark')}},{origin,user,lang});
    await page.route('**/*',r=>{
      const url=new URL(r.request().url()),p=url.pathname;
      if(/paypal|subscription\/config/.test(url.href))billing.push(p);
      if(url.origin!==origin)return r.abort();
      if(p==='/')return r.fulfill({path:path.resolve('dist/index.html')});
      if(p.startsWith('/assets/'))return r.fulfill({path:path.join('dist',decodeURIComponent(p))});
      return r.continue();
    });
    page.on('response',r=>{if(r.status()===402)errors.push(r.url())});
    await page.goto(origin);
    await page.locator('.terms-gate,.ec-wordmark').first().waitFor();
    if(await page.locator('.terms-gate').isVisible()){await page.locator('.terms-gate input').check();await page.locator('.terms-gate button').click()}
    await page.locator('.ec-wordmark').waitFor();
    await page.locator('.ec-tile[data-nav-id=settings]').click();
    const summary=page.locator('[data-settings-category=subscription] summary');
    await summary.waitFor();
    assert.deepEqual(billing,[]);
    await summary.click();
    await page.locator('.ec-approval-contact a[href^="mailto:yasserdiabhassan@gmail.com"]').first().waitFor();
    await page.locator('.subscription-plans button').first().waitFor();
    assert.equal(billing.length,1);
    assert.equal(await page.getByText(/paypal/i).count(),0);
    await page.locator('.chat-toggle').first().click();
    await page.locator('.chat-file-button').first().waitFor({state:'attached'});
    assert.equal(await page.locator('[webkitdirectory],.chat-folder-button').count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Desktop EN/AR: contact email, lazy billing, no checkout, files-only chat, single heartbeat save, compact cache passed.');
 }finally{
   await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));app.close();global.fetch=direct;
   await fs.rm(dataDir,{recursive:true,force:true});
 }
}
// Run the shipped web bundle against an isolated platform. No test request
// leaves the process. Retain the local-server regression for offline branches.
async function cloudSettings(target){
 const {pilot}=require('./cloud-pilot.cjs');
 const ownerPassword=crypto.randomUUID();
 const browser=await chromium.launch({headless:true});
 const {mf}=await pilot(ownerPassword);
 try{
  for(const desktop of [true,false]){
   const context=await browser.newContext({viewport:{width:desktop?1280:390,height:840},serviceWorkers:'block'});
   const page=await context.newPage(),errors=[];
   page.setDefaultTimeout(8000);
   page.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin==='http://localhost'&&(url.pathname==='/'||url.pathname.startsWith('/assets/'))){
     return r.fulfill({path:path.resolve('dist',url.pathname==='/'?'index.html':url.pathname.slice(1))});
    }
    if(url.origin===target.origin&&url.pathname.startsWith('/platform/')){
     const res=await mf.dispatchFetch('http://localhost'+url.pathname.slice(9),{method:req.method(),
      body:req.postData()??undefined,headers:{authorization:req.headers().authorization||'','content-type':'application/json'}});
     return r.fulfill({status:res.status,contentType:'application/json',body:await res.text(),headers:{'access-control-allow-origin':'http://localhost'}});
    }
    errors.push(url.pathname);return r.abort();
   });
   await page.goto('http://localhost/');
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   await click('Company login');
   await page.locator('[name=username]').waitFor();
   await click('Email');
   await click('Use an activation code');
   await page.locator('[name=challenge]').waitFor();
   await click(desktop?'Email':'Register');
   if(desktop){
    await page.locator('[name=email]').fill('yasserdyabhgad@gmail.com');
    await page.locator('[name=password]').fill(ownerPassword);
    await click('Continue');await click('Platform settings');await click('Plans');
    await page.getByRole('button',{name:'Save plan'}).waitFor();
   }else{
    for(const [k,v] of Object.entries({company:'Test EC',contact:'QA',username:'qa',email:'qa@example.com',password:crypto.randomUUID()}))await page.locator('[name='+k+']').fill(v);
    await click('Request approval');
    await page.locator('a[href^="mailto:yasserdiabhassan@gmail.com"]').first().waitFor();
    await click('العربية');
    await page.getByText('في انتظار الموافقة',{exact:true}).first().waitFor();
    assert.equal(await page.getByText(/paypal/i).count(),0);
    assert.equal(await page.getByRole('button',{name:'إعدادات المنصة'}).count(),0);
   }
   assert.deepEqual(errors,[]);
   await context.close();
  }
  console.log('Cloud bundle passed desktop owner controls, mobile registration, approval contact and role isolation');
 }finally{await browser.close();await mf.dispose()}
}
const target=require('../electron/cloud-target.json');
(target.enabled?cloudSettings(target):main()).catch(e=>{console.error(e);process.exitCode=1});