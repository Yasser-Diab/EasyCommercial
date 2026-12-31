const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const assert=require('node:assert/strict'),fs=require('fs')
module.exports=async({origin,user,entry,p})=>{

 const code=await require('esbuild').build({bundle:true,plugins:[{name:'url',setup(build){build.onLoad({filter:/pdf\.worker\.min\.mjs$/},()=>({contents:"export default ''"}))}}],write:false,outdir:'tmp',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.png':'dataurl','.svg':'dataurl','.ttf':'dataurl','.woff2':'dataurl','.jpg':'dataurl'},stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import {createRoot} from 'react-dom/client'
 import {useState,useEffect} from 'react'
 import Grid from './src/project-operations/SpecificationGrid.jsx'
 import {HDDirectory} from './src/project-operations/ProductLibrary.jsx'
 import './src/styles.css'
 import './src/project-operations/operations.css'
 const {token,path,catalogue,locale}=window.init
 const api={request:async(url,options)=>{const res=await fetch(url,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});const data=await res.json();if(!res.ok)throw Error(JSON.stringify(data));return data}}
 const request=(url,opts={})=>api.request('/api/project-operations'+url,{...opts,body:JSON.stringify(opts.body)})
 const t=(ar,en)=>locale==='ar'?ar:en
 function App(){
 const [items,set]=useState([]),reload=()=>request(path+'/items').then(data=>set(data.items))
 useEffect(()=>{reload()},[])
 return <main style={{padding:18}} className="project-operations"><HDDirectory api={api} user={{certificate_session:token}} t={t}/><Grid {...{request,path,items,catalogue,reload,t,uiLanguage:locale,can:()=>true}}/></main>}
 createRoot(document.getElementById('root')).render(<App/>)
 `}})
 const browser=await chromium.launch({headless:true})
 try{
 fs.mkdirSync('tmp',{recursive:true})
 for(const locale of ['en','ar']){
  const page=await browser.newPage({viewport:{width:1420,height:950}})
  page.setDefaultTimeout(4700)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.origin!==origin)return r.abort()
   return url.pathname==='/'?r.fulfill({contentType:'text/html',body:'<html dir="'+(locale==='ar'?'rtl':'ltr')+'"><body><div id="root"></div></body></html>'}):r.continue()
  })
  try{
   await page.goto(origin)
   await page.evaluate(v=>window.init=v,{token:user.certificate_session,path:'/projects/'+p,catalogue:entry,locale})
   for(const f of code.outputFiles)if(f.path.endsWith('.css'))await page.addStyleTag({content:f.text})
   for(const f of code.outputFiles)if(f.path.endsWith('.js'))await page.addScriptTag({content:f.text})
   const door=page.locator('tr').filter({has:page.locator('[data-column="opening_description"]').filter({hasText:'Door'})})
   await door.locator('.ec-product-select').waitFor()
   if(locale==='en'){
    await door.locator('.ec-product-select').selectOption('aluminum_door')
    const dialog=page.locator('dialog[open]')
    await dialog.locator('select').nth(0).selectOption('sheet-hinged')
    await dialog.locator('select').nth(1).selectOption('Workshop hinged')
    await dialog.locator('select').nth(2).selectOption('Inset hinged leaf')
    for(const role of ['frame','leaf','glass','screen','accessory0']){
      const picker=dialog.locator('[data-hd-role='+role+']')
      await picker.locator('button').first().click()
      await picker.locator('select option[value="hinged-'+role.replace('0','')+'"]').waitFor({state:'attached'})
      const list=picker.locator('select')
      await list.selectOption('hinged-'+role.replace('0',''))
      await list.press('Enter')
    }
    await dialog.locator('input[type=checkbox]').last().check()
    await page.screenshot({path:'tmp/hd-door-235.png'})
    await dialog.locator('.primary').click()
    const saved=page.waitForResponse(r=>r.url().endsWith('/specifications')&&r.request().method()==='POST')
    await page.getByRole('button',{name:/Save specifications/}).click()
    const response=await saved
    assert.ok(response.ok(),await response.text())
   }
   await door.locator('button.ec-hd-config').waitFor()
   assert.equal(await door.locator('.ec-product-select').inputValue(),'aluminum_door')
   assert.match(await door.innerText(),/Workshop hinged/)
   await page.locator('main>details>summary').click()
   await page.locator('.ec-product-cards article').first().waitFor()
   await page.screenshot({path:'tmp/hd-library-'+locale+'-235.png'})
   assert.deepEqual(errors,[])
  }catch(err){console.log(errors, (await page.locator('body').innerText()).slice(-380));await page.screenshot({path:'tmp/hd-failure.png'});throw err}
  await page.close()
 }
 console.log('English and Arabic work-order grid and company library, HD door configuration, save and reload passed.')
 }finally{await browser.close()}
}
