const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
module.exports=async({admin,origin})=>{
 const browser=await chromium.launch({headless:true})
 fs.mkdirSync('tmp',{recursive:true})
 try{
 for(const english of [true,false]){
  const page=await browser.newPage({viewport:english?{width:1440,height:990}:{width:390,height:844}})
  page.setDefaultTimeout(6500)
  const errors=[]
  page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
    const u=new URL(r.request().url()),p=u.pathname
    if(u.origin!==origin)return r.abort()
    if(p==='/'||p.startsWith('/assets/'))return r.fulfill({path:path.resolve(process.env.EC_WORKSPACE_WEB||'dist',p==='/'?'index.html':decodeURIComponent(p.slice(1)))})
    if(p==='/api/subscription/status')return r.fulfill({json:{status:'active',can_use_app:true,has_access:true}})
    if(p==='/api/update/latest')return r.fulfill({json:{latestVersion:'2.3.5',updateAvailable:false}})
    return r.continue()
  })
  await page.addInitScript(({admin,origin,english})=>{
   localStorage.setItem('priceOfferUser',JSON.stringify(admin));localStorage.setItem('priceOfferApiBase',origin)
   localStorage.setItem('easyCommercialUiLanguage',english?'en':'ar');localStorage.setItem('priceOfferTheme','dark')
  },{admin,origin,english})
  try{
   await page.goto(origin+'/')
   await page.locator('.terms-gate,[data-nav-id=settings],[data-settings-category=updates]').first().waitFor()
   if(await page.locator('.terms-gate').isVisible()){
    await page.locator('.terms-gate input[type=checkbox]').first().check()
    await page.locator('.terms-gate button').last().click()
   }
   await page.locator('[data-nav-id=settings],[data-settings-category=updates]').first().waitFor()
   if(!await page.locator('[data-settings-category=updates]').isVisible())await page.locator('[data-nav-id=settings]').first().click()
   const panel=page.locator('[data-settings-category=updates]')
   await panel.locator(':scope > summary').click()
   await panel.locator('.ec-update-focus summary').last().click()
   await panel.locator('.ec-update-grid').waitFor()
   await panel.locator('.ec-update-grid select').nth(1).selectOption('50')
   await panel.locator('.ec-update-focus button.primary').click()
   await panel.locator('.ec-update-focus button.primary:enabled').waitFor()
   assert.equal(await panel.locator('.ec-update-grid select').nth(1).inputValue(),'50')
   await panel.scrollIntoViewIfNeeded()
   assert.deepEqual(errors,[])
   console.log(english?'English':'Arabic','panel width',await panel.evaluate(el=>[el.clientWidth,el.scrollWidth]))
  }catch(e){console.error(errors,(await page.locator('body').innerText()).slice(0,220));throw e}
  finally{await page.screenshot({path:'tmp/update-center-'+(english?'en':'ar')+'.png'});await page.close()}
 }
 }finally{await browser.close()}
}
