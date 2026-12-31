const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
async function testGrid(){
 const code=await require('esbuild').build({bundle:true,plugins:[{name:'url',setup(build){build.onLoad({filter:/pdf\.worker\.min\.mjs$/},()=>({contents:"export default ''"}))}}],write:false,outdir:'tmp',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.png':'dataurl','.svg':'dataurl','.ttf':'dataurl','.woff2':'dataurl','.jpg':'dataurl'},stdin:{resolveDir:process.cwd(),loader:'jsx',contents:[
 "import {createRoot} from 'react-dom/client'",
 "import {useState} from 'react'",
 "import Grid,{hydrateLines} from './src/certificates/CertificateGrid.jsx'",
 "import './src/styles.css'",
 "import './src/certificates/certificates.css'",
 "function App(){const [rows,set]=useState(()=>hydrateLines([175.24,104.07].map((q,i)=>({id:'row'+i,identity:'row'+i,description:'واجهة ألومنيوم',mode:'direct',quantity:q,rate:1200,unit:'م²',progress:90,recognition:'incremental',previous_progress:60,current_progress:90,cumulative_progress:150})).concat([{id:'prior',identity:'prior',description:'باب',mode:'direct',quantity:1,rate:1200,unit:'pcs',progress:60,recognition:'incremental',carried_forward:true,previous_progress:60,current_progress:0,cumulative_progress:60}])))",
 "const locale=document.documentElement.lang;return <div className='pc-panel' style={{padding:20}}><Grid rows={rows} onChange={set} locale={locale} t={(ar,en)=>locale==='ar'?ar:en} /></div>}",
 "createRoot(document.getElementById('root')).render(<App/>)"
 ].join('\n')}});
 const browser=await chromium.launch({headless:true});
 try{
 for(const locale of ['ar','en']){
  const page=await browser.newPage({viewport:{width:1820,height:650}});
  page.setDefaultTimeout(4800);
  page.on('pageerror',e=>console.error(e.message));
  await page.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:'<html lang="'+locale+'" dir="'+(locale==='ar'?'rtl':'ltr')+'"><body><div id="root"></div></body></html>'}):r.abort());
  await page.goto('http://localhost/');
  for(const f of code.outputFiles)if(f.path.endsWith('.css'))await page.addStyleTag({content:f.text});
  for(const f of code.outputFiles)if(f.path.endsWith('.js'))await page.addScriptTag({content:f.text});
  const alert=page.locator('[data-progress-limit]'),first=page.locator('[data-grid-row="row0"]'),second=page.locator('[data-grid-row="row1"]');
  const check=async(row,key,value)=>assert.equal(await row.locator('[data-column="'+key+'"]').innerText(),value);
  const addition=page.locator('.pc-grid-addition');
  const cumulative=locale==='ar'?'تراكمي':'Cumulative', period=locale==='ar'?'عن الفترة':'This period';
  await check(addition,'recognition',cumulative);
  await check(first,'recognition',period);
  await alert.waitFor();
  assert.match(await alert.innerText(),/40%/);
  await check(first,'cumulative_progress','—');
  await check(second,'cumulative_progress','—');
  await alert.locator('button').first().click();
  await check(first,'current_progress','30.00%');
  await check(first,'cumulative_progress','90.00%');
  await second.locator('[data-column="progress"]').dblclick();
  const box=page.locator('input[data-cell-editor]');
  await box.fill('40');await box.press('Enter');
  await alert.waitFor({state:'hidden'});
  await check(second,'current_progress','40.00%');
  await check(second,'cumulative_progress','100.00%');
  await second.locator('[data-column="progress"]').dblclick();
  assert.match(await box.getAttribute('aria-label'),/2$/);await box.fill('90');await box.press('Enter');
  await alert.waitFor();
  await check(second,'cumulative_progress','—');
  await second.locator('[data-column="cumulative_progress"]').scrollIntoViewIfNeeded();
  await page.locator('.pc-grid-section').screenshot({path:'tmp/progress-limit-'+locale+'.png'});
  await alert.locator('button').first().click();
  await check(second,'cumulative_progress','90.00%');
  await check(second,'current_progress','30.00%');
  await page.locator('.pc-grid-section').screenshot({path:'tmp/progress-fixed-'+locale+'.png'});
  await check(second,'recognition',cumulative);
  const prior=page.locator('[data-grid-row="prior"]');
  await check(prior,'recognition',cumulative);
  await prior.locator('[data-column="recognition"]').dblclick();
  await page.getByRole('option',{name:period,exact:true}).click();
  await check(prior,'current_progress','0.00%');
  await check(prior,'cumulative_progress','60.00%');
  await prior.locator('[data-column="progress"]').dblclick();
  await box.fill('30');await box.press('Enter');
  await check(prior,'current_progress','30.00%');
  await check(prior,'cumulative_progress','90.00%');
  await prior.locator('[data-column="cumulative_progress"]').scrollIntoViewIfNeeded();
  await page.locator('.pc-grid-section').screenshot({path:'tmp/progress-default-'+locale+'.png'});
  await addition.locator('[data-column="description"]').dblclick();
  await box.fill('Opening');await box.press('Enter');
  const added=page.locator('tbody tr').nth(3);
  await check(added,'recognition',cumulative);
  await added.locator('[data-column="recognition"]').dblclick();
  await page.getByRole('option',{name:period,exact:true}).click();
  await check(added,'recognition',period);
  await check(addition,'recognition',cumulative);
  await page.close();
  console.log(locale,'certificate grid limit and corrections passed');
 }
 }finally{await browser.close()}
}
testGrid().catch(e=>{console.error(e);process.exitCode=1});
