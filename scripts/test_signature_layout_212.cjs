const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {html:commercial} = require('../server/signature-directory.cjs');
const {wrap} = require('../server/project-operations/reports.cjs');
const {signatureBlock:loading} = require('../server/project-operations/loading-orders.cjs');
const {fitReportSignatures,prepareReportSignatures} = require('../server/report-signature-layout.cjs');

async function main() {
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  const page=await browser.newPage();
  try {
    await page.emulateMedia({media:'print'});
    const labels=['CEO','TOE (Review)','PM','CFO','TOM'];
    const PX=96/25.4;
    for(const locale of ['en','ar']) {
      const people=labels.map((title,i)=>({side:'company',name:i===1?'Mariam Abdelrahman':'',title}));
      const roles=['CEO','Project management and technical review','مدير المشروع'];
      const rolesBlock=(group,line)=>'<div class="'+group+'">'+roles.map(role=>
        '<div><strong>'+role+'</strong><div class="'+line+'"></div><bdi>Reviewer</bdi></div>').join('')+'</div>';
      const body='<div class="signatories">'+labels.map(label=>'<div class="signatory"><bdi>'+label+'</bdi></div>').join('')+'</div>'+
        commercial(people,locale)+loading(people,locale)+rolesBlock('inspection-signatures','sign-space')+
        rolesBlock('approval-signatures','approval-sign-line');
      await page.setContent(wrap({locale,branding:{},body,title:'Signatures'}));
      await page.addStyleTag({content:'.signatories{font:bold 9pt Arial}.sign-space,.approval-sign-line{border-bottom:1px solid gray}body{width:242mm}'});
      await prepareReportSignatures({executeJavaScript:script=>page.evaluate(script)},false);
      const read=()=>page.locator('.signatories,.signatures,.inspection-signatures,.approval-signatures').evaluateAll(groups=>
        groups.map(group=>[...group.children].map(child=>{
          const line=child.querySelector('.sign-space,.approval-sign-line')||child;
          const {width,top,left,right}=line.getBoundingClientRect(),rect=group.getBoundingClientRect();
          return {width,top,left,right,inside:left>=rect.left-.1&&right<=rect.right+.1&&child.scrollWidth<=child.clientWidth+1};
        })));
      function check(groups) {
        assert.equal(groups.length,5);
        for (const items of groups) {
          const widths=items.map(i=>i.width);
          assert.ok(Math.max(...widths)-Math.min(...widths)<.1);
          assert.ok(items.every(i=>i.inside&&i.width>0));
          for(const i of items)for(const j of items){
            if(i!==j&&i.top===j.top)assert.ok(Math.max(i.left,j.left)-Math.min(i.right,j.right)>=5*PX-.1);
          }
        }
      }
      const full=await read();
      check(full);
      for(const group of full)assert.equal(new Set(group.map(s=>s.top)).size,1);
      assert.equal(full[0][0].width,Math.ceil(35*PX));
      assert.ok(full[1][0].width>full[0][0].width);
      assert.ok(full[2][0].width>full[0][0].width);
      await page.evaluate(fitReportSignatures);
      assert.deepEqual(await read(),full,'Repeating pagination must not grow or shrink lines');
      await page.locator('.signatory bdi').first().evaluate(n=>n.textContent='مراجعة الإدارة الهندسية والمكتب الفني للمشروع');
      await page.evaluate(fitReportSignatures);
      const long=await read();
      check(long);
      assert.ok(Math.abs(long[0][0].width/PX-44.4)<.05);
      await page.evaluate(()=>document.body.style.width='115mm');
      await page.evaluate(fitReportSignatures);
      const narrow=await read();
      check(narrow);
      assert.ok(narrow[0].at(-1).top>narrow[0][0].top);
    }
    console.log('Balanced signatures passed in both directions: 35 mm minimum, longest name, spacing, headers, constrained columns and wrapping.');
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
