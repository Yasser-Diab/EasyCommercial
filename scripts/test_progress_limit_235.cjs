const assert=require('node:assert/strict');
const path=require('node:path');
module.exports=async function testLimit({api,db,archive}){
  const {importLegacyCertificates}=require(path.join(archive,'server/certificates.cjs'));
  const {calculateLine}=require(path.join(archive,'server/certificate-valuation.cjs'));
  const {progressSplit}=require(path.join(archive,'server/certificate-progress.mjs'));
  assert.equal(progressSplit('66.67','33.33','incremental').cumulative,100);
  assert.equal(progressSplit('٦٠','٩٠','incremental').exceeds,true);
  assert.equal(progressSplit('٦٠','٩٠','cumulative').current,30);
  for(const basis of [{mode:'area',dimension_unit:'cm',width:120,height:150,count:2,rate:10},
      {mode:'linear',width:120,dimension_unit:'cm',count:1,rate:10},{mode:'count',count:3,rate:50},
      {mode:'lump',agreed_amount:201},{mode:'direct',quantity:1,unit:'m',rate:0}]){
    const seed={...basis,description:'Work',id:'one'};
    const before=calculateLine({...seed,progress:60},null,{}).line;
    for(const progress of [90,40.01,undefined]){
      const bad=calculateLine({...seed,progress},before,{});
      assert.ok(bad.errors.some(e=>e.code==='CERT_PROGRESS_LIMIT'));
      assert.equal(bad.line.current,0);
      assert.equal(bad.line.cumulative,before.cumulative);
    }
    const good=calculateLine({...seed,progress:40},before,{});
    assert.deepEqual(good.errors,[]);assert.equal(good.line.cumulative_progress,100);
  }
  const penny={description:'Rounding',id:'penny',mode:'count',count:1,rate:1.01,progress:50};
  const fifty=calculateLine(penny,null,{}).line;
  assert.equal(calculateLine(penny,fifty,{}).line.cumulative,1.01);
  const lump={id:'lump',mode:'lump',agreed_amount:6,claim_amount:1,description:'Fixed amount'};
  let previousLump;
  for(let i=1;i<=6;i++)previousLump=calculateLine(lump,previousLump,{}).line;
  assert.equal(previousLump.cumulative_progress,100);
  const {legacyProgress}=require(path.join(archive,'server/certificate-history.cjs'));
  const twins=[1,2].map(id=>({id,description:'Same size',quantity:1,rate:100,mode:'direct',unit:'m²',progress:.6,current:60}));
  const twinHistory={all:()=>[{id:1,legacy_number:'1',snapshot_json:JSON.stringify({lines:twins})}],get:()=>undefined};
  const split=legacyProgress(twinHistory,{id:2,legacy_number:'2'},twins.map(l=>({...l,progress:40,current:40})),new Map());
  assert.deepEqual(split.validation,[]);
  assert.deepEqual(split.lines.map(l=>[l.previous_progress,l.current_progress,l.cumulative_progress]),[[60,40,100],[60,40,100]]);
  const quantities=[175.24,104.07];
  const series=(no,progress)=>({source_id:'work-'+no,project_source_id:'old',source_number:String(no),work_to:'2026-0'+no+'-01',
    lines:quantities.map((quantity,i)=>({description:'Facade',mode:'direct',unit:'م²',rate:'1200.0',quantity,progress:String(progress),
      amount:Number((quantity*1200*progress).toFixed(2)),source_sheet:'works',source_row:10*no+i}))});
  importLegacyCertificates(db,{fingerprint:'f'.repeat(64),source_name:'test.xlsb',customers:[{source_id:'client',name:'Review customer'}],
    projects:[{source_id:'old',customer_source_id:'client',name:'Progress review'}],
    certificates:[series(1,.6),series(2,.9),series(3,.1)],receipts:[]});
  const cert='/certificates', rows=db.all("SELECT id,snapshot_json FROM cert_revisions WHERE status='historical' ORDER BY id");
  const second=cert+'/'+rows[1].id;
  const bad=await api(second);
  assert.equal(bad.validation.filter(e=>e.code==='CERT_PROGRESS_LIMIT').length,2);
  assert.equal(bad.totals.current,0);
  assert.equal(bad.lines[0].current_progress,null);
  assert.equal(bad.lines[0].previous_progress,60);
  assert.equal(bad.lines[1].cumulative_progress,null);
  for(const endpoint of ['/preview','/xlsx','/iso-ipc/preview','/iso-ipc/xlsx'])await api(second+endpoint,'GET',undefined,422);
  await api(second+'/action','POST',{action:'approve',version:bad.version},422);
  await api(second,'PUT',{version:bad.version,lines:bad.lines.map(r=>({...r,recognition:'incremental'}))},422);
  assert.equal((await api(second)).version,bad.version);
  const good=await api(second,'PUT',{version:bad.version,lines:bad.lines.map(r=>({...r,recognition:'cumulative'}))});
  assert.deepEqual(good.lines.map(r=>[r.previous_progress,r.current_progress,r.cumulative_progress,r.current,r.cumulative]),
    [[60,30,90,63086.4,189259.2],[60,30,90,37465.2,112395.6]]);
  assert.equal(good.totals.current,100551.6);
  const full=await api(second,'PUT',{version:good.version,lines:good.lines.map(r=>({...r,progress:40,recognition:'incremental'}))});
  assert.deepEqual(full.lines.map(r=>r.cumulative_progress),[100,100]);
  assert.equal(full.totals.current,134068.8);
  const revised=await api(second,'PUT',{version:full.version,lines:good.lines});
  const reopened=await api(second,'PUT',{version:revised.version,lines:revised.lines});
  assert.equal(reopened.totals.current,100551.6);
  const approved=await api(second+'/action','POST',{action:'approve',version:reopened.version});
  assert.equal(approved.totals.cumulative,301654.8);
  assert.equal(db.get('SELECT snapshot_json FROM cert_revisions WHERE id=?',[rows[1].id]).snapshot_json,rows[1].snapshot_json);
  const next=await api(cert+'/'+rows[2].id);
  assert.deepEqual(next.lines.map(r=>[r.previous_progress,r.current_progress,r.cumulative_progress]),[[90,10,100],[90,10,100]]);
  assert.equal(next.totals.cumulative,335172);
  const project=await api(cert+'/projects','POST',{customer_id:bad.project.customer_id,name:'Direct review'},201);
  const row={mode:'direct',quantity:175.24,rate:1200,unit:'m²',identity:'stable',description:'Test',progress:60};
  const body=(month,lines)=>({project_id:project.id,header:{work_to:'2026-0'+month+'-01'},lines});
  const first=await api(cert,'POST',body(1,[row]),201);
  await api(cert+'/'+first.id+'/action','POST',{version:first.version,action:'approve'});
  assert.equal(first.lines[0].recognition,'cumulative');
  const cumulative=await api(cert,'POST',body(2,[{...row,progress:90}]),201);
  assert.deepEqual([cumulative.lines[0].previous_progress,cumulative.lines[0].current_progress,cumulative.lines[0].cumulative_progress],[60,30,90]);
  const period=await api(cert+'/'+cumulative.id,'PUT',{version:cumulative.version,lines:[{...row,progress:30,recognition:'incremental'}]});
  assert.equal(period.totals.current,63086.4);
  const kept=await api(cert+'/'+cumulative.id,'PUT',{version:period.version,lines:[{...row,progress:30}]});
  assert.equal(kept.lines[0].recognition,'incremental');
  assert.equal(kept.lines[0].cumulative_progress,90);
  const rejected={...row,progress:90,recognition:'incremental'};
  await api(cert,'POST',body(2,[rejected]),422);
  const draft=await api(cert,'POST',body(2,[]),201),route=cert+'/'+draft.id;
  await api(route,'PUT',{version:draft.version,lines:[rejected]},422);
  const batch=await api(route+'/import/stage','POST',{rows:[rejected],progress_type:'incremental'});
  await api(route+'/import/commit','POST',{batch_id:batch.batch_id,version:draft.version},422);
  const fixed=await api(route+'/import/stage','POST',{rows:[{...row,progress:90}]});
  assert.equal(fixed.rows[0].line.recognition,'cumulative');
  assert.notEqual(batch.batch_id,fixed.batch_id);
  const accepted=await api(route+'/import/commit','POST',{batch_id:fixed.batch_id,version:draft.version});
  assert.equal(accepted.lines[0].current_progress,30);
  assert.equal(accepted.totals.current,63086.4);
  assert.equal(accepted.totals.cumulative,189259.2);
  assert.equal(db.get('PRAGMA foreign_key_check'),null);
  console.log('Progress limit, 60 + 40, 60 to 90, next period, imports, rollback and export checks passed');
};
