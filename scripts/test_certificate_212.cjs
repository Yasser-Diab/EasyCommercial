const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');

// Run against an isolated source or packaged server. Keep the two certificates
// independent so rounding a single cumulative VAT base would fail by a cent.
module.exports = async function checkCertificates({api,db,origin,user}) {
  const customer = await api('/certificates/customers','POST',{name:'Schedule test client 212'},201);
  const project = await api('/certificates/projects','POST',{
    customer_id:customer.id,name:'Schedule test 212',contract_ref:'C-212',address:'Palm City - Caro',
  },201);
  const scope='/certificates/projects/'+project.id;
  const execution_stages=[{id:'a',name:'Supply',percent:40},{id:'b',name:'Fit',percent:70},{id:'c',name:'Handover',percent:100}];
  await api(scope+'/settings','PUT',{expected_version:0,effective_at:'2026-01-01',
    settings:{execution_stages,minimum_area:1,quantity_precision:2,percentage_precision:2},rules:[{category:'vat',rate:14}]});
  await api(scope+'/collections','POST',{kind:'receipt',amount:200000,received_at:'2026-08-12'},201);
  const item=(id,rate,contract_stage)=>({id,mode:'area',width:56,height:82.5,dimension_unit:'cm',count:1,
    rate,contract_stage,building_unit:'Block',floor_apartment:'Room',work_type:'Aluminium',description:'Tilt window'});
  async function save(work_to,lines) {
    const draft=await api('/certificates','POST',{project_id:project.id,
      header:{locale:'ar',work_to,collection_cutoff:work_to,payment_due:'2026-12-31'},lines},201);
    assert.deepEqual(draft.validation||[],[]);
    return api('/certificates/'+draft.id+'/action','POST',{version:draft.version,action:'approve'});
  }
  const first=await save('2026-11-30',[item('first',523870.55,'c')]);
  const second=await save('2026-12-09',[item('repeat1',6000,'b'),item('repeat2',6000,'b'),
    item('supply',143727,'a'),item('finish',93301.45,'c')]);
  assert.equal(first.totals.cumulative_payable,397212.43);
  assert.equal(second.totals.cumulative_payable,578691.60);
  assert.equal(second.totals.current_earned,181479.17);
  const base='/certificates/'+second.id, statusRoute=base+'/report-status';
  const saved=await api(base);
  assert.equal(saved.header.payment_due,'2026-12-31');
  assert.equal(saved.lines.length,5);
  const refs=saved.lines.map(line=>line.opening_ref);
  assert.equal(new Set(refs).size,5);
  assert.ok(refs.every(ref=>/^W\d+$/.test(ref)));
  assert.ok(refs.includes((await api('/certificates/'+first.id)).lines[0].opening_ref));
  const snapshot=()=>db.get('SELECT snapshot_json FROM cert_revisions WHERE id=?',[second.id]).snapshot_json;
  const original=snapshot();
  async function workbook(schedule,extra='',record=base) {
    const response=await fetch(origin+'/api'+record+'/xlsx?language=en&fresh=1&receipts=1&schedule='+schedule+extra,
      {headers:{Authorization:'Bearer '+user.certificate_session}});
    if(!response.ok)throw Error(await response.text());
    const book=new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
    return book.worksheets.flatMap(sheet=>sheet.getSheetValues().filter(Boolean).map(row=>row.slice(1)));
  }
  const cumulative=await workbook('cumulative');
  const ids=rows=>rows.flat().filter(id=>refs.includes(id));
  const measurements=rows=>rows.filter(row=>row.some(value=>String(value).startsWith('Tilt window')));
  assert.deepEqual(ids(cumulative),[]);
  assert.equal(measurements(cumulative).length,5);
  assert.ok(cumulative.some(row=>row.includes('Area')));
  assert.doesNotMatch(JSON.stringify(cumulative),/Actual area|Chargeable area|minimum per opening/i);
  const both=await workbook('cumulative','&areas=both');
  assert.ok(both.some(row=>row.includes('Actual area (m²)')&&row.includes('Chargeable area')));
  assert.ok(measurements(both).every(row=>row.includes(0.462)));
  assert.deepEqual(ids(both),[]);
  const all=JSON.stringify(cumulative);
  for(const check of ['Internally Approved','C-212','2026-12-31','Palm City - Cairo','Supply','772899'])assert.ok(all.includes(check),check);
  assert.ok(!all.includes('89836.2'));
  const withRemaining=await workbook('cumulative','&remaining_work=1');
  assert.ok(withRemaining.flat().includes(89836.2));
  assert.ok(withRemaining.some(row=>row.includes(397212.43)&&row.includes(181479.17)&&row.includes(578691.6)));
  const vat=cumulative.find(row=>/14.*VAT/i.test(row[0]));
  assert.deepEqual(vat?.slice(3),[73341.88,22286.92,95628.80]);
  assert.ok(!all.includes('Other recorded adjustments'));
  assert.ok(cumulative.some(row=>row.includes(397212.43)&&row.includes(181479.17)&&row.includes(578691.6)));
  const decision={date:'2026-12-09',version:saved.version,status:'consultant'};
  await api(statusRoute,'PUT',decision,400);
  await api(statusRoute,'PUT',{...decision,status:'paid',reference:'Test'},409);
  const event=await api(statusRoute,'PUT',{...decision,reference:'Approval 212'});
  await api(statusRoute,'PUT',{...decision,status:'client',reference:'Stale'},409);
  assert.equal((await api(base)).external_status.event_id,event.event_id);
  const current=await workbook('current');
  assert.deepEqual(ids(current),[]);
  assert.equal(measurements(current).length,4);
  assert.ok(JSON.stringify(current).includes('CONSULTANT APPROVED'));
  const full=await workbook('full','&last_period=1');
  assert.deepEqual(ids(full),[]);
  assert.equal(measurements(full).length,9);
  assert.ok(full.some(row=>row.includes(578691.60)));
  assert.equal(snapshot(),original);
  assert.ok(!all.includes('Last certificate only'));
  assert.ok(JSON.stringify(full).includes('Last certificate only'));
  // Changing the rate must leave both previously rounded periods intact.
  await api(scope+'/settings','PUT',{expected_version:1,effective_at:'2026-12-10',
    settings:{execution_stages,minimum_area:1,quantity_precision:2,percentage_precision:2},
    rules:[{category:'vat',rate:10},{category:'advance_recovery',rate:25}]});
  await api(scope+'/collections','POST',{kind:'advance',amount:1000,received_at:'2026-12-10'},201);
  await api(scope+'/collections','POST',{kind:'receipt',amount:500,received_at:'2026-12-10'},201);
  const third=await save('2026-12-11',[item('repeat1',6000,'c')]);
  assert.equal(third.totals.current,1800);
  assert.equal(third.totals.advance_recovery,450);
  assert.equal(third.totals.current_earned,1530);
  assert.equal(third.totals.cumulative_payable,579721.6);
  const changed=await workbook('current','','/certificates/'+third.id);
  assert.deepEqual(ids(changed),[]);
  assert.equal(measurements(changed).length,1);
  assert.equal((await api('/certificates/'+third.id)).lines.find(row=>row.id==='repeat1').opening_ref,saved.lines.find(row=>row.id==='repeat1').opening_ref);
  assert.deepEqual(changed.find(row=>/14.*VAT/i.test(row[0])).slice(3),[95628.8,0,95628.8]);
  assert.deepEqual(changed.find(row=>/10.*VAT/i.test(row[0])).slice(3),[0,180,180]);
  assert.ok(changed.some(row=>row.includes('Advance remaining')&&row.includes(550)));
  assert.ok(changed.some(row=>row.includes('Period collections')&&row.includes(-500)));
  assert.ok(!JSON.stringify(changed).includes('Other recorded adjustments'));
  assert.equal(snapshot(),original);
  if(process.env.AM_CERT_212_UI==='1')await checkPreview(origin,user,second.id);
  console.log('Normal certificate 2.1.2 passed: staged valuation, rounded VAT history, reconciliation, stable IDs, status records and three schedules.');
};

async function checkPreview(origin,user,id) {
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1620,height:1040}});
  try {
    const errors=[];
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(({origin,user})=>{
      if(location.origin!==origin||window.top!==window)return;
      localStorage.setItem('priceOfferUser',JSON.stringify(user));
      localStorage.setItem('priceOfferApiBase',origin);
      localStorage.setItem('easyCommercialUiLanguage','en');
    },{origin,user});
    await page.goto(origin+'/project-operations');
    await page.locator('.terms-gate,[data-nav-id=project-operations]').first().waitFor();
    const terms=page.getByRole('checkbox',{name:'I agree to the service terms and cookie notice.'});
    if(await terms.isVisible()){
      await terms.check();
      await page.getByRole('button',{name:'Continue',exact:true}).click();
    }
    await page.goto(origin+'/progress-certificates?id='+id);
    const open=page.getByRole('button',{name:'Preview and export',exact:true});
    await open.waitFor();
    await page.locator('summary').filter({hasText:'Certificate status'}).click();
    assert.equal(await page.getByLabel('Recorded status').inputValue(),'consultant');
    await open.click();
    const dialog=page.getByRole('dialog',{name:'Certificate preview',exact:true});
    const mode=dialog.getByLabel('Work schedule');
    assert.equal(await mode.inputValue(),'cumulative');
    const history=dialog.getByLabel('Show last certificate alone in an extra column');
    assert.equal(await history.isChecked(),false);
    for(const schedule of ['current','full']) {
      const pdf=page.waitForResponse(r=>r.url().includes('/certificates/'+id+'/')&&
        r.url().includes('schedule='+schedule)&&r.headers()['content-type']?.includes('pdf'));
      await mode.selectOption(schedule);
      assert.equal((await pdf).status(),200);
    }
    const updated=page.waitForResponse(r=>r.url().includes('/certificates/'+id+'/')&&
      r.url().includes('last_period=1')&&r.headers()['content-type']?.includes('pdf'));
    await history.check();
    assert.equal((await updated).status(),200);
    assert.equal(await history.isChecked(),true);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
