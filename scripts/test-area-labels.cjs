const assert=require('node:assert/strict');
const {build}=require('../server/studio-model.cjs');
const {html}=require('../server/studio-html.cjs');
const {workbook}=require('../server/studio-files.cjs');
const {position}=require('../server/certificate-settlement.cjs');
const Excel=require('exceljs');
(async()=>{
  const data={title:'QA',branding:{},operation_no:'1',rows:[
    {unit_code:'count',item_count:2,width_cm:50,height_cm:80,quantity:2,rate:5,gross_total:10,building_unit:'A',description:'Door'}
  ],totals:{gross_total:10,net_total:10}};
  for(const language of ['ar','en']){
    const ar=language==='ar',label=ar?'المساحة':'Area',unit=ar?'م²':'m²';
    const actual=ar?'مساحة فعلية':'Actual area',charged=ar?'مساحة محاسبية':'Chargeable area';
    for(const [nominal,chargeable] of [[true,false],[false,true],[true,true],[false,false]]){
      const columns=['nominal','chargeable'].map((key,i)=>({key,visibility:(i?chargeable:nominal)?'show':'hide'}));
      const m=build(data,{language,nominal,chargeable,columns,minimum:'one',cover:true,groupAreas:true});
      const summary=m.summary(m.totals,true);
      const names=nominal&&chargeable?[actual,charged]:nominal||chargeable?[label]:[];
      assert.deepEqual(m.columns.filter(x=>['nominal','chargeable'].includes(x.key)).map(x=>x.label),names.map(n=>n+' '+unit));
      assert.equal(m.totals.nominal,0.8);
      assert.equal(m.totals.chargeable,2);
      if(nominal)assert(summary.includes((chargeable?actual:label)+' 0.8 '+unit));
      if(chargeable)assert(summary.includes((nominal?charged:label)+' 2 '+unit));
      if(!nominal&&!chargeable)assert(!summary.includes(unit));
      const group=m.summary(m.sections[0].totals,true);
      if(!chargeable)assert(group.includes(label+' 0.8 '+unit));
      const doc=html(m,data);
      assert(doc.includes(summary));
      if(ar&&chargeable&&process.argv.includes('--print')){
        const example={...data,title:'عرض سعر',branding:{companyNameAr:'مجموعة التصميمات المعمارية',bodyFontStack:'Arial',headingFontStack:'Arial'},
          rows:[{...data.rows[0],width_cm:100,height_cm:231.08,item_count:300,quantity:300,description:'نافذة ألومنيوم',rate:1000,gross_total:300000},
            {...data.rows[0],width_cm:50,height_cm:80,item_count:2,quantity:2,description:'نافذة ألومنيوم',rate:1000,gross_total:2000}],
          totals:{gross_total:302000,net_total:302000},serial:'001',entry_date:'2026-12-28'};
        const content=html(build(example,{...m.c,cover:false,landscape:true,precision:2,qr:false}),example);
        const {buffer}=await require('../electron/cloud-print.cjs').render({html:content,type:'pdf',bookmarks:false});
        const fs=require('node:fs');
        fs.mkdirSync('tmp/area-preview',{recursive:true});
        fs.writeFileSync('tmp/area-preview/'+(nominal?'both':'single')+'.pdf',buffer);
      }
      assert(!/اسمية|Nominal/.test(doc));
      const book=new Excel.Workbook();
      await book.xlsx.load(await workbook(m,data,false));
      const values=book.worksheets[0].getSheetValues().flat();
      assert(values.includes(summary));
      for(const n of names)assert(values.includes(n+'\n'+unit));
    }
  }
  const x={mode:'area',actual_area:1.5,billed_quantity:2,cumulative:0};
  const names=(line,both)=>position([line],{},both,'ar').summary.filter(x=>x[2]==='area').map(x=>x[0]);
  assert.deepEqual(names(x,true),['مساحة فعلية','مساحة محاسبية']);
  for(const line of [{...x,actual_area:null},{...x,billed_quantity:null}])assert.deepEqual(names(line,true),['المساحة']);
  assert.deepEqual(names(x,false),['المساحة']);
  console.log('Arabic and English area labels passed in HTML, Excel and certificate summaries');
})().catch(e=>{console.error(e.stack.slice(0,450));process.exitCode=1});
