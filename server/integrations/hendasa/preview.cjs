'use strict';
const production=require('../../project-operations/production.cjs');
const {fail}=require('../../certificate-access.cjs');
const {hash}=require('./transport.cjs');
const review=require('./review.cjs');
const caseId='ps-mini-2-sliding-separate-bar';
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s.]/g,'');
const valid=value=>/^\d{1,6}(\.\d{1,6})?$/.test(String(value))&&Number(value)>0;
function build(db,order,selection,worksheet=''){
  const issues=[],rows=[],all=production.orderItems(db,order.id);
  // Standalone EC products never enter HD. A Studio worksheet can only take its own approved rows.
  const split=selection===review.mode&&all.some(row=>row.specification.technical?.hd_selection);
  const details=split?all.filter(row=>{
    const t=row.specification.technical||{};
    if(t.hd_selection)return !worksheet||t.hd_selection.worksheet===worksheet;
    return !['shutter','handrail','flyscreen'].includes(t.product_kind);
  }):all;
  const excluded=all.length-details.length;
  const manual=selection===review.mode?review.context(db,order):null;
  const project=db.get('SELECT name,code FROM cert_projects WHERE id=?',[order.project_id]);
  const metadata={workOrderNumber:order.reference,projectName:[project?.name,project?.code].filter(Boolean).join(' · ').slice(0,200)};
  if(order.kind!=='manufacturing'||(!manual&&(order.batch_type!=='base'||order.parent_order_id))||order.status!=='released')
    issues.push('base_order');
  if(!details.length||details.length>1000||details.reduce((n,r)=>n+r.quantity,0)>20000)issues.push('scope');
  if(require('../../project-operations/order-batches.cjs').physicalStarted(db,order))issues.push('started');
  const stages=production.stageApprovals(db,order);
  if(stages.some(s=>s.stage!=='pre_shipment'&&!s.approved))issues.push('approvals');
  const proof=[],display=[];
  const set=selection&&db.get("SELECT data FROM hd_catalogue WHERE project=? AND id=? AND kind='set' AND active=1",[order.project_id,String(selection)]);
  const linked=set&&JSON.parse(set.data),spec=linked?.spec;
  const lookup=(id,kind,role)=>{
    if(!id)return null;
    const item=db.get('SELECT data FROM hd_catalogue WHERE project=? AND id=? AND kind=? AND active=1',[order.project_id,String(id),kind]);
    const entry=item&&JSON.parse(item.data);
    return entry&&(!role||entry.role===role)?entry:null;
  };
  const frame=lookup(spec?.frame,'profile','frame'),leaf=lookup(spec?.leaf,'profile','leaf'),recipe=lookup(spec?.recipe,'recipe');
  const accessories=Array.isArray(spec?.accessories)?spec.accessories.map(id=>lookup(id,'accessory')):[];
  const glass=Array.isArray(recipe?.spec?.layers)?recipe.spec.layers.map(layer=>lookup(layer?.glass,'glass')):[];
  const slots=Object.values(spec?.slotBindings||{}).map(slot=>lookup(slot.id,'profile'));
  const approved=[linked,frame,leaf,recipe,...accessories,...glass,...slots].filter(Boolean);
  const wrongRevision=approved.some(r=>[linked,recipe].some(a=>a?.dependencyVersions?.[r.id]!=null&&a.dependencyVersions[r.id]!==r.revision));
  const unique=new Map(approved.map(r=>[r.id,r]));
  const names=[linked?.system,frame?.system,frame?.code,...(frame?.aliases||[]),...(Array.isArray(spec?.ecProfileAliases)?spec.ecProfileAliases:[])].filter(Boolean).map(norm);
  for(const row of details){
    const s=row.specification,t=s.technical||{},problems=[],version=s.version;
    const evidence=db.get("SELECT reference,id,record FROM ops_inspections WHERE order_item_id=? AND stage='survey' ORDER BY id DESC LIMIT 1",[row.id]);
    const survey=evidence&&JSON.parse(evidence.record);
    const reviews=db.all('SELECT stage,actor_id,approved,updated_at FROM ops_order_reviews WHERE order_item_id=? AND item_version=? ORDER BY stage',[row.id,version]);
    const latest=db.get('SELECT version FROM ops_items WHERE id=?',[row.item_id]);
    if(survey?.release!=='approved'||survey.item_version!==version||latest?.version!==version||
      !reviews.some(a=>a.stage==='manufacturing'&&a.approved===1))problems.push('approvals');
    const sides=Object.entries(t.subframe?.sides||{});
    const rawFrame=manual&&t.subframe?.status==='not_deducted'&&sides.length&&
      sides.every(([direction,side])=>['left','right','top','bottom'].includes(direction)&&
        ['width','depth','deduction'].every(key=>valid(side?.[key])))&&
      require('../../project-operations/specifications.cjs').dimensions(t);
    if(t.subframe&&!rawFrame||t.deductions_applied||t.deducted||t.adjusted||t.survey_basis&&t.survey_basis!=='site_opening')problems.push('subframe');
    if(t.integrated||!manual&&(t.panel_measurement_basis||t.leaf_width_mm||t.leaf_height_mm||t.frames_per_opening!=null&&Number(t.frames_per_opening)!==1))problems.push('case');
    if(!valid(t.width_mm)||!valid(t.height_mm))problems.push('dimensions');
    if(!Number.isSafeInteger(row.quantity)||row.quantity<=0||row.quantity>10000)problems.push('quantity');
    if(!manual&&t.hd_selection)problems.push('mapping');
    if(manual&&!['windows','doors'].includes(s.category))problems.push('case');
    if(!manual&&(s.category!=='windows'||Number(t.leaves)!==2||row.quantities.sliding!==2*row.quantity||
      row.quantities.hinged||row.quantities.other||row.quantities.fixed||row.quantities.screens||
      Number(t.screen_leaves)||Object.entries(t).some(([key,v])=>/fixed|arch|divider|mullion|transom|vent|screen_|built_in|integrated|bar_height/i.test(key)&&v&&v!=='0'&&v!=='none'))) problems.push('case');
    display.push({row:String(row.id),system:s.system,profile:String(t.profile||''),glass:String(t.infill||t.glass_type||''),locks:[t.lock_left,t.lock_right].filter(Boolean).join(' / ')});
    const reviewRow=manual?.assign(row,display.at(-1),problems);
    if(!manual&&(!frame||!leaf||!recipe||!glass.length||accessories.some(a=>!a)||glass.some(g=>!g)||wrongRevision||
        !frame.system||frame.system!==leaf.system||slots.some(r=>!r||r.system!==frame.system)||
        frame.spec?.integratedBar===true||leaf.spec?.integratedBar===true||spec?.integratedBar!==false||
        frame.spec?.family!=='sliding'||leaf.spec?.family!=='sliding'||spec?.systemId!=='excel-28e9ae56aae8'||
        spec?.orderCase!=='أوردر جرار(Sliding) ببار منفصل'||
        !['psmini','psmini/6600','ps6600'].includes(norm(linked?.system))||
        (t.profile&&!names.includes(norm(t.profile)))||
        spec?.caseId!==caseId||!Array.isArray(spec?.ecSystems)||!spec.ecSystems.includes(s.system)))problems.push('mapping');
    proof.push([row.id,version,evidence?.id,reviews,hash(JSON.stringify(t))]);
    rows.push({row:String(row.id),sourceItem:String(row.item_id),itemVersion:String(version),tag:String(t.tag||s.code||'').slice(0,80),
      quantity:row.quantity,unitIds:problems.length?[]:Array.from({length:row.quantity},(_,i)=>'o'+order.id+'-r'+row.id+'-u'+(i+1)),
      survey:{basis:'site_opening',unit:'mm',width:String(t.width_mm),height:String(t.height_mm),ref:'survey-'+(evidence?.id||0)},
      location:[t.building,t.floor,t.room].filter(Boolean).join(' · ').slice(0,160),
      caseId,sourceSystem:s.system,subframe:'none',screen:'none',fixedPanels:'none',issues:problems,unreviewedFields:[],...reviewRow});
  }
  const bindings=[...(manual?.materials||unique).values()].map(({id,kind,revision})=>({id,kind,revision}));
  if(bindings.length>500)issues.push('scope');
  const groups=manual?[...manual.groups.values()]:[];
  const batch=manual?'review-'+order.batch_type:'base';
  return {issues,rows,display,bindings,groups,excluded,rowGroups:manual?.rowGroups,metadata,batch,evidence:proof,
    digest:hash(JSON.stringify([order.id,order.project_id,batch,metadata,proof,bindings,rows,issues]))};
}
function queue(db,order,user,body,origin){
  const snapshot=build(db,order,body.setId);
  if(body.confirmed!==true||body.digest!==snapshot.digest||snapshot.issues.length||snapshot.rows.some(r=>r.issues.length))
    fail(409,'Review the current survey, configuration and approvals before sending');
  const latest=db.get('SELECT * FROM hd_previews WHERE order_id=? ORDER BY revision DESC LIMIT 1',[order.id]);
  if(latest?.digest===snapshot.digest&&latest.state!=='stale')return latest.revision;
  const revision=(latest?.revision||0)+1;
  const packet={schema:'ec.hd.pilot.v1',origin,order:String(order.id),batch:snapshot.batch,metadata:snapshot.metadata,revision,
    approvalRef:'ec-'+snapshot.digest.slice(0,30),rows:snapshot.rows};
  const content=JSON.stringify(packet);
  if(Buffer.byteLength(content)>1900000)fail(422,'Preview exceeds the pilot limit');
  db.run('INSERT INTO hd_previews(project,order_id,revision,set_id,digest,content,sha,actor) VALUES(?,?,?,?,?,?,?,?)',
    [order.project_id,order.id,revision,body.setId,snapshot.digest,content,hash(content),user.id]);
  db.run('INSERT INTO hd_preview_evidence(order_id,revision,bindings,evidence) VALUES(?,?,?,?)',
    [order.id,revision,JSON.stringify(snapshot.bindings),JSON.stringify(snapshot.evidence)]);
  return revision;
}
function verify(entry,result){
  const source=JSON.parse(entry.content);
  if(result?.schema!=='hd.ec.pilot-result.v1'||result.manufacturingAllowed!==false||result.inputSha256!==entry.sha||
    result.receiptId!==entry.receipt||!['order','origin','batch','revision','approvalRef'].every(k=>source[k]===result[k])||
    !Array.isArray(result.rows)||result.rows.length!==source.rows.length)throw Error('Invalid HD preview');
  const seen=new Map(source.rows.map(row=>[row.row,row]));
  return result.rows.map(row=>{
    const original=seen.get(row.row);seen.delete(row.row);
    if(!original||!['sourceItem','itemVersion','quantity','unitIds'].every(k=>JSON.stringify(original[k])===JSON.stringify(row[k]))||
      !['geometry_preview','held'].includes(row.state))throw Error('Incorrect HD scope');
    if(!Array.isArray(row.inputIssues)||!Array.isArray(row.releaseIssues??[])||row.state==='geometry_preview'&&(row.inputIssues.length||source.batch!=='base')||
      row.state==='held'&&!row.inputIssues.length||
      !['basis','unit','width','height','ref'].every(k=>row.survey?.[k]===original.survey[k]))throw Error('Unverified HD readings');
    const dimensions={};
    if(row.state==='geometry_preview')for(const k of ['frameWidth','frameHeight','sashWidth','sashHeight','glassWidth','glassHeight']){
      const n=row.dimensionsMmExact?.[k];if(!valid(n)&&!/^[1-9]\d{0,17}\/[1-9]\d{0,17}$/.test(String(n)))throw Error('Invalid HD dimension');dimensions[k]=String(n);
    }
    return {row:row.row,tag:original.tag,state:row.state,dimensions,issues:[...(row.inputIssues||[]),...(row.releaseIssues||[])].map(String)};
  });
}
module.exports={build,queue,verify};
