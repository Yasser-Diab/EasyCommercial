// Run against isolated data. PLAYWRIGHT_MODULE optionally points at a local Playwright installation.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {clean,normalize}=require('../server/certificate-studio/settings.cjs');
const {html,paginate}=require('../server/certificate-studio/html.cjs');
const {buildCertificateDocument}=require('../server/certificate-document-model.cjs');
const marks=Object.fromEntries(['hgad-logo','easy-commercial-icon','easy-commercial-full','sticker'].map((name,i)=>
  [['contractor','customer','project','consultant'][i],{data_uri:'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../src/assets',name+'.png'),'base64')}]));
const names=['work_type','quantity','rate','current_progress','current'];
const money=1234.56;
function fixture(locale,studio,orientation='landscape',logos=marks){
 const lines=['Windows','Doors','Doors'].map((type,i)=>({id:String(i),mode:'area',width:100,height:100,dimension_unit:'cm',count:1,
   work_type:type,work_item:'A-'+i,description:'Colour '+i,billed_quantity:1,rate:1543.2,current_progress:80,cumulative_progress:80,
   previous:0,current:money,cumulative:money,unit:'m²',building_unit:'B-45'}));
 return buildCertificateDocument({header:{locale:locale==='both'?'ar':locale,type:'progress',work_from:'2026-11-19',work_to:'2026-12-22',
   currency:'EGP',issue_date:'2026-12-22',contract_ref:'INVOICE 004344',contract_date:'2026-11-22'},
   issuer:{name:'El-Handasia Group For Architectural Designs',name_ar:'شركة المجموعة الهندسية للتصميمات المعمارية'},
   customer:{name:'Chem Pro',code:'CL1281'},project:{name:'Noor City',code:'PRJ1508'},certificate_number:'01',
   totals:{current:3703.68,cumulative:3703.68,previous:0,current_payable:3703.68,cumulative_payable:3703.68},
   lines,revision:1,reportLogos:logos,studioOptions:clean({language:locale,studio,page_setup:{paper:'A4',orientation}})});
}
async function main(){
 const standard=fixture('ar',{}),block=standard.paymentReport.sections[0].blocks[0];
 assert.deepEqual(block.cols.map(col=>col.key),names);
 assert.deepEqual(block.rows.map(row=>row.values.current),[money,2469.12,3703.68]);
 assert.deepEqual(block.rows.map(row=>row.values.work_type),['Windows','Doors',undefined]);
 const signs=fixture('ar',{});
 const samples=signs.paymentReport.sections[0].blocks[0].rows;
 samples[0].values.current=-0;
 samples[1].values.current=-money;
 const formatted=html(signs);
 assert.ok(!formatted.includes('>-0.00<')&&formatted.includes('>0.00<')&&formatted.includes('>-1,234.56<'));
 const legacy=normalize();
 delete legacy.coverVersion;
 legacy.order.cover=['quantity','rate','current_progress','stage','work_type','work_item','building_unit','floor_apartment','cumulative_progress','count','current'];
 legacy.coverGroups=['unit','rate','current_progress','stage'];
 legacy.columns.cover.current.hidden=true;
 assert.equal(normalize(legacy).columns.cover.current.hidden,false);
 legacy.columns.cover.quantity.label='Measured';
 assert.equal(normalize(legacy).columns.cover.current.hidden,true);
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
   const page=await browser.newPage();
   async function check(model){
     await page.setContent(html(model));
     const result=await page.evaluate(paginate);
     const layout=await page.evaluate(()=>{
       const box=el=>el.getBoundingClientRect();
       const article=document.querySelector('article');
       const marks=article.querySelector('.marks');
       const fields=Object.fromEntries([...article.querySelectorAll('[data-key]')].map(el=>[el.dataset.key,
         [box(el).left,box(el).right,box(el).top,box(el.querySelector('b')).top]]));
       const issues=[];
       for(const paper of document.querySelectorAll('article')){
         const brand=paper.querySelector('.brand bdi');
         if(brand){
           const zone=box(brand.parentElement),text=box(brand);
           const range=document.createRange();range.selectNodeContents(brand);
           if(Math.abs(zone.left+zone.right-text.left-text.right)>1||text.width>zone.width+.5||new Set(Array.from(range.getClientRects(),r=>Math.round(r.top))).size>1)issues.push('brand');
         }
         const main=paper.querySelector('main');
         if(box(main.lastElementChild).bottom>box(paper.querySelector('footer')).top)issues.push('footer');
         if(paper.scrollWidth>paper.clientWidth+2)issues.push('width');
       }
       return {issues,fields,front:article.classList.contains('front'),marks:marks?.children.length||0,
         columns:article.querySelectorAll('section[data-id=cover] th').length,
         logoRatio:marks?box(marks.firstElementChild).height/box(article).height:0,
         fullWidth:marks?box(marks).width/box(article.querySelector('header')).width:0};
     });
     assert.deepEqual(layout.issues,[],JSON.stringify(layout));
     assert.equal(result.hasCover,layout.front);
     return layout;
   }
   const ar=await check(standard);
   assert.ok(ar.logoRatio>=.15&&ar.fullWidth>.99&&ar.marks===4);
   assert.equal(ar.columns,5);
   assert.equal(ar.fields.project_code[1],ar.fields.customer[1]);
   assert.equal(ar.fields.customer_code[1],ar.fields.contract_ref[1]);
   for(const lang of ['ar','en']){
     const single=await check(fixture(lang,{},'landscape',{contractor:marks.contractor}));
     assert.equal(single.marks,1);
     const offset=await page.evaluate(()=>{
       const logo=document.querySelector('.front .marks img'),band=logo.parentElement;
       // Also exercise a portrait logo with a flex grow factor below one.
       logo.style.setProperty('--ratio','.7');
       const a=logo.getBoundingClientRect(),b=band.getBoundingClientRect();
       return Math.abs((a.left+a.right)-(b.left+b.right))/2;
     });
     assert.ok(offset<.5,'Single logo is centered on '+lang+' cover');
   }
   const six=await check(fixture('en',{columns:{sections:{cover:{hidden:true}},header:{project_code:{hidden:true},customer_code:{hidden:true}}}}));
   assert.equal(six.front,false);assert.ok(six.logoRatio<.15);
   assert.equal(Object.keys(six.fields).length,6);
   for(const [first,last] of [['project','contract_ref'],['customer','contract_date'],['location','period']]){
     assert.equal(six.fields[first][0],six.fields[last][0]);assert.ok(six.fields[first][2]<six.fields[last][2]);
   }
   const bilingual=await check(fixture('both',{company:'The Architectural Design and Manufacturing Company for Windows, Doors and Facades',size:12},'portrait'));
   assert.ok(bilingual.logoRatio>=.15);
   const plain=await check(fixture('en',{flags:{qr:false,company:false}},'portrait',{}));
   assert.equal(plain.marks,0);
   const resized=await check(fixture('ar',{order:{header:['customer','project']},columns:{header:{period:{width:100},location:{hidden:true}}}}));
   assert.equal(resized.fields.location,undefined);
   assert.ok(resized.fields.customer[1]>resized.fields.project[1]);
   console.log('Cover layout, shared header tracks, brand fit, no-cover, grouping, totals, templates, RTL, English and bilingual print checks passed');
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
