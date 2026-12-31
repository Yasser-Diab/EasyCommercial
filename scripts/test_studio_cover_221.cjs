const assert=require('node:assert/strict')
const {build}=require('../server/studio-model.cjs')
const {html}=require('../server/studio-html.cjs')
const {paginate}=require('../server/studio-pagination.cjs')
const {workbook}=require('../server/studio-files.cjs')
const ExcelJS=require('exceljs')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
async function test(){
  const browser=await chromium.launch({headless:true,channel:'chrome'})
  try{
    const page=await browser.newPage()
    const logos=await page.evaluate(()=>Object.fromEntries(['customer','project','consultant','contractor'].map((k,i)=>{
      const c=document.createElement('canvas')
      c.width=[560,490,290,170][i];c.height=180
      const p=c.getContext('2d')
      p.strokeStyle='#356d7e';p.lineWidth=5;p.strokeRect(3,3,c.width-6,c.height-6)
      p.fillStyle='#234665';p.font='bold 36px Arial';p.textAlign='center';p.fillText(k,c.width/2,100,c.width-20)
      return [k,{data_uri:c.toDataURL()}]
    })))
    const data={title:'Quotation',serial:'004458',party:'Example Co.',project:'PARCEL 1.03B Apartments',
      generated_at:'2026-12-15T18:28:57.060Z',prepared_by:'Eng. Example',entry_date:'2026-12-15',revision:1,
      branding:{companyNameEn:'Example Group for Architectural Designs',companyNameAr:'مجموعة التصميمات المعمارية',companyAddress:'New Cairo, Cairo, Egypt',bodyFontStack:'Arial',headingFontStack:'Georgia',website:'example.org',companyPhone:'01000000000'},
      rows:[{description:'Window',unit_code:'count',item_count:10,width_cm:56,height_cm:82.5,quantity:10,rate:12,gross_total:120}],totals:{gross_total:120,net_total:120}}
    for(const [paper,landscape,language,n,size] of [['A4',true,'en',3,11],['A4',false,'ar',4,13],['A5',true,'en',3,16],['A4',true,'ar',0,11]]){
      data.report_logo_set={enabled:true,logos:Object.fromEntries(Object.entries(logos).slice(0,n))}
      const config={paper,landscape,language,size,cover:true,nominal:true,chargeable:true,prepared:true,timestamp:true,margin:12,partnerLogoHeight:n===4?42:30}
      const model=build(data,config)
      assert.equal(model.note,'')
      assert.ok(build(data,{...config,areaNote:true}).note)
      const source=html(model,data)
      assert.ok(!source.includes('18:28:57.060Z'))
      await page.setContent(source)
      await page.evaluate(paginate)
      const result=await page.evaluate(()=>{
        const box=el=>el.getBoundingClientRect()
        const page=document.querySelector('article'),foot=page.querySelector('footer')
        const cover=page.querySelector('.cover'),imgs=[...cover.querySelectorAll('img')]
        return {text:foot.innerText,gap:box(foot).top-box(cover).bottom,imgs:imgs.length,
          inside:imgs.every(el=>box(el).left>=box(cover).left-1&&box(el).right<=box(cover).right+1)}
      })
      assert.ok(result.gap>=6&&result.inside&&result.imgs===n,JSON.stringify(result))
      assert.match(result.text,/By Eng. Example/)
      assert.match(result.text,/15\/12\/2026 20:28/)
      console.log('Studio cover',paper,landscape?'landscape':'portrait',language,n,'logos · footer clearance',Math.round(result.gap),'px')
      if(n===3&&paper==='A4'){
        if(process.env.AM_COVER_SAMPLE)await page.locator('article').first().screenshot({path:process.env.AM_COVER_SAMPLE})
        const book=new ExcelJS.Workbook()
        await book.xlsx.load(await workbook(model,data,false))
        assert.match(book.worksheets[0].headerFooter.oddFooter,/By Eng. Example.*15\/12\/2026 20:28/)
      }
    }
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
