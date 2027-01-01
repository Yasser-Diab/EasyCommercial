'use strict';
const assert=require('node:assert/strict');
const {start}=require('./sheet-test-harness.cjs');

start(`import DeliveryNotes from '../src/project-operations/DeliveryNotes.jsx';
import ProjectOperations from '../src/project-operations/ProjectOperations.jsx';
import {CardServices} from '../src/card-output.jsx';
import '../src/styles.css';
import '../src/desktop.css';
import '../src/document-cards.css';
const props={
 active:true, revision:0, can:name=>name==='export',uiLanguage:'ar',t:ar=>ar,
 workspaceScope:{customer:{id:42,name:'عميل تجريبي'},project:{id:9,name:'مشروع النور'}},
 async request(path){
    const query=Object.fromEntries(new URL(path,location.href).searchParams);
    window.requests.push(query);
    const id=+query.page;
    return {total:2,hasMore:id===1,page:id,items:[{id,reference:'LO000'+id,loading_date:'2026-12-12',customer:'عميل تجريبي',project:'مشروع النور',work_order:'WO01'}]};
 }
};
window.requests=[];window.files=[];window.reports=[];
window.fetch=async(url,{body})=>{
 window.reports.push({url,options:JSON.parse(body)});
 return new Response('example');
};
window.priceOfferDesktop={saveReportFile:async({fileName,batch,format,projectName})=>{
 window.files.push({fileName,batch,format,projectName});return {savedPath:fileName}
}};
const root=createRoot(document.querySelector('#root'));
window.showProjects=()=>root.render(<ProjectOperations active={true} session="test" uiLanguage="ar" onNavigate={item=>window.nav=item.key}
  access={{capabilities:['ops_export','ops_view']}} api={{request:async()=>({items:[],total:0,page:1,limit:50})}}/>);
root.render(<CardServices.Provider value={{desktopKey:'test'}}><div className="pc-workspace ops-workspace"><DeliveryNotes {...props}/></div></CardServices.Provider>);
`, async page=>{
 const batch=page.locator('.ec-save-all');
 await batch.waitFor();
 await page.locator('.pc-form input').first().fill('النور');
 await page.locator('input[type=date]').first().fill('2026-12-01');
 await page.locator('input[type=date]').last().fill('2026-12-23');
 await page.getByLabel('تصفية',{exact:true}).selectOption('linked');
 await page.getByLabel('ترتيب حسب').selectOption('oldest');
 const filters={q:'النور',from:'2026-12-01',to:'2026-12-23',card_filter:'linked',card_sort:'oldest',project_id:'9',customer_id:'42'};
 await batch.click();
 await page.waitForFunction(()=>window.files.length===2);
 const [queries,files]=await page.evaluate(()=>[window.requests.slice(-2),window.files]);
 assert.deepEqual(queries,[{...filters,page:'1'},{...filters,page:'2'}]);
 assert.deepEqual(files.map(f=>f.fileName),['LO0001.pdf','LO0002.pdf']);
 assert(files.every(f=>f.batch));
 await page.getByLabel('صيغة الحفظ').selectOption('xlsx');
 await page.locator('.ec-summary-options summary').click();
 await page.getByLabel('ملاحظات الأجزاء المتبقية').uncheck();
 await page.locator('.ec-summary-options summary').click();
 await page.getByLabel('مساحة حصر التحميل').selectOption('minimum');
 const save=page.getByRole('button',{name:'حفظ حصر التحميل'});
 await page.locator('input[type=number]').fill('0');
 assert(await save.isDisabled());
 await page.locator('input[type=number]').fill('1.5');
 await page.setViewportSize({width:390,height:844});
 assert.ok(await save.isVisible());
 assert(await page.evaluate(()=>document.body.scrollWidth<=window.innerWidth+1));
 await save.click();
 await page.waitForFunction(()=>window.files.length===3);
 const [report,output]=await page.evaluate(()=>[window.reports.at(-1),window.files.at(-1)]);
 assert.match(report.url,/delivery-summary\/xlsx$/);
 for(const [key,value] of Object.entries(filters))assert.equal(String(report.options[key]),value,key);
 assert.equal(report.options.grouping,'opening');
 assert.equal(report.options.show_remaining,false);
 assert.equal(report.options.area,'minimum');
 assert.equal(report.options.minimum_area,1.5);
 assert(!('page' in report.options));
 assert.equal(output.batch,false);
 assert.equal(output.format,'xlsx');
 await page.getByLabel('تصفية',{exact:true}).selectOption('manual');
 await page.getByLabel('مساحة حصر التحميل').selectOption('none');
 await page.getByLabel('صيغة الحفظ').selectOption('pdf');
 await save.click();
 await page.waitForFunction(()=>window.files.length===4);
 const last=await page.evaluate(()=>window.reports.at(-1));
 assert.match(last.url,/delivery-summary\/pdf$/);
 assert.equal(last.options.area,'none');
 assert.equal(last.options.card_filter,'manual');
 await page.evaluate(()=>window.showProjects());
 const tools=page.getByRole('navigation',{name:'أدوات التشغيل'});
 await tools.waitFor();
 assert.equal(await tools.getByRole('button').count(),7);
 const deliveries=tools.getByRole('button',{name:'أذون التسليم'});
 await deliveries.click();
 assert.equal(await page.evaluate(()=>window.nav),'delivery');
 await page.setViewportSize({width:1280,height:800});
 await tools.getByRole('button',{name:'حصر الكميات'}).click();
 assert.equal(await page.evaluate(()=>window.nav),'takeoff');
 console.log('Arabic desktop and mobile widths, scoped Save All across pages, one filtered XLSX and PDF passed');
}).catch(e=>{console.error(e);process.exitCode=1});
