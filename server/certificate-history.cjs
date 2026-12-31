const {lookup, parse} = require("./certificate-access.cjs");
const {allocationLedger} = require("./certificate-ledger.cjs");
const {customerReceipts} = require("./commercial-ledger.cjs");
const {getProfile, getProject, getCustomer, projectLocations} = require("./certificate-projects.cjs");
const {progressSplit,progressIssue}=require('./certificate-progress.mjs');
const {money, toMinor, fullValueMinor} = require("./certificate-valuation.cjs");
const {certificateLocationFields} = require("./document-locations.cjs");

function legacySnapshot(database, row, useEdits = false) {
  const source = parse(row.snapshot_json);
  const workflow = database.get("SELECT edited_json,approved_at FROM cert_legacy_workflow WHERE revision_id=?", [row.id]);
  const edited = workflow?.edited_json && (useEdits || workflow.approved_at) ? parse(workflow.edited_json) : null;
  return {...source, ...edited, approval_at:workflow?.approved_at ?? null};
}

function legacyLines(snapshot, locations) {
  return snapshot.lines.map((line) => {
    const progress = line.progress === "" || line.progress == null ? 100 : Number(line.progress);
    const location = locations.get(lookup(line.location));
    return {
      ...line,
      progress: !Number.isFinite(progress) ? 100 : !snapshot.edited && progress >= 0 && progress <= 1 ? progress * 100 : progress,
      location_id:line.location_id ?? location?.id ?? null,
      dimension_unit:line.dimension_unit || (["area","linear"].includes(line.mode) ? "cm" : ""),
      agreed_amount:line.agreed_amount ?? (line.mode === "lump" ? money(toMinor(Number(line.quantity || 1) * Number(line.rate || 0))) : null),
    };
  });
}

const workKey = (line) => JSON.stringify([
  ...Object.values(certificateLocationFields(line)).map(lookup), lookup(line.work_type), lookup(line.work_item), lookup(line.description),
  lookup(line.unit), Number(line.rate ?? line.agreed_amount ?? 0), Number(line.billed_quantity ?? line.quantity ?? 0),
]);

// The source sheet can contain several identical openings. Match each
// occurrence once per certificate instead of summing them onto the first one.
function legacyKeys(lines) {
  const counts=new Map();
  return lines.map(line=>{
    const base=workKey(line), occurrence=counts.get(base)||0;
    counts.set(base,occurrence+1);
    return [base+'#'+occurrence,line];
  });
}

function legacyProgress(database,row,current,locations,initialErrors=[]) {
  const number = Number(row.legacy_number);
  const numbered = /^\d+$/.test(row.legacy_number || "");
  const previous = database.all(`SELECT r.*,w.approved_json AS frozen_json FROM cert_revisions r
    LEFT JOIN cert_legacy_workflow w ON w.revision_id=r.id WHERE r.project_id=? AND r.series_key=? AND r.status='historical' AND r.id<>?
    ORDER BY work_to,id`,[row.project_id,row.series_key,row.id]).filter((candidate) =>
    numbered && /^\d+$/.test(candidate.legacy_number || "") ? Number(candidate.legacy_number) < number :
      candidate.work_to < row.work_to || (candidate.work_to === row.work_to && candidate.id < row.id));
  const latest = previous.reduce((best, candidate) => !best || (numbered ?
    Number(candidate.legacy_number) > Number(best.legacy_number) : candidate.work_to >= best.work_to) ? candidate : best, null);
  const prior=new Map(), validation=[...initialErrors];
  const comparable=Boolean(latest);
  previous.sort((a,b)=>numbered && /^\d+$/.test(a.legacy_number) && /^\d+$/.test(b.legacy_number)
    ? Number(a.legacy_number)-Number(b.legacy_number) : String(a.work_to).localeCompare(String(b.work_to)) || a.id-b.id);
  function periodLine(key,line,periodId,frozen=false){
    const before=prior.get(key);
    const previous=before?.cumulative??0, previousProgress=before?.cumulative_progress??0;
    const target=line.recognition==='cumulative';
    const split=progressSplit(previousProgress,frozen ? line.current_progress??line.progress : line.progress,
      frozen?'incremental':line.recognition);
    // An edited cumulative row stores its target separately. All ledger
    // consumers continue to receive only this certificate's movement.
    const previousMinor=toMinor(previous)||0;
    const inputMinor=line.legacy_target_minor??toMinor(line.current)??0;
    let movement=target&&!frozen ? inputMinor-previousMinor : toMinor(line.current)||0;
    const full=fullValueMinor(line);
    if(!frozen && !target && split?.cumulative===100 && full!=null && previousMinor<=full &&
        Math.abs(previousMinor+movement-full)<=1) movement=full-previousMinor;
    const problem=!frozen && (split?.exceeds || (full!=null && full>=0 && previousMinor+movement>full));
    const decreasing=!frozen && target && (movement<0 || split?.current<0);
    if(problem || decreasing) {
      const issue=problem?progressIssue(line,split):{line_id:line.id,field:'recognition',code:'CERT_PROGRESS_DECREASE',
        message:'A lower cumulative target requires an approved adjustment'};
      if(periodId!==row.id)validation.push({...issue,code:'CERT_PROGRESS_BASELINE',message:'Resolve progress in an earlier certificate before continuing.'});
      else validation.push(issue);
      movement=0;
    }
    return {...line,...(target&&!frozen?{legacy_target_minor:inputMinor}:{}),
      previous,previous_progress:previousProgress,
      last_current:comparable?(before?._period===latest.id?before.current:0):null,
      current_progress:problem||decreasing?null:split?.current??line.progress,
      cumulative_progress:problem||decreasing?null:split?.cumulative??null,
      current:money(movement),cumulative:money(previousMinor+movement)};
  }
  for(const period of previous){
    const approved=parse(period.frozen_json,null);
    const source=approved?.lines?.filter(l=>!l.carried_forward)??legacyLines(legacySnapshot(database,period),locations);
    for(const [key,line] of legacyKeys(source)) {
      const result=periodLine(key,line,period.id,!!approved);
      prior.set(key,{...result,_period:period.id});
    }
  }
  const lines=legacyKeys(current).map(([key,line])=>{
    const result=periodLine(key,line,row.id);
    prior.delete(key);
    return result;
  });
  for(const {_period,...before} of prior.values())lines.push({...before,carried_forward:true,
    last_current:_period===latest.id?before.current:0,previous:before.cumulative,previous_progress:before.cumulative_progress,
    progress:0,current_progress:0,current:0});
  return {lines,validation,number,numbered,latest,comparable};
}

function legacyCertificateInput(database, row, {useEdits = true} = {}) {
  const frozen = database.get("SELECT approved_json FROM cert_legacy_workflow WHERE revision_id=?", [row.id])?.approved_json;
  if (frozen) return parse(frozen);
  const snapshot = legacySnapshot(database, row, useEdits);
  const {header} = snapshot;
  const project = getProject(database, row.project_id);
  const customer = getCustomer(database, project.customer_id);
  const locations = new Map(projectLocations(database, project.id).map((location) => [lookup(location.name),location]));
  const {lines,validation,number,numbered,latest,comparable}=legacyProgress(database,row,legacyLines(snapshot,locations),locations,snapshot.validation);
  const rollup = (key) => money(lines.reduce((sum,line) => sum + (toMinor(line[key]) || 0),0));
  const previousWork = rollup("previous");
  const currentWork = rollup("current");
  const totals = {...snapshot.totals, previous:previousWork,current:currentWork,cumulative:rollup("cumulative"),
    last_current:comparable ? rollup("last_current") : null};
  const groups = new Map();
  for (const line of lines) {
    const key = line.work_type || "";
    if (!groups.has(key)) groups.set(key,{work_type:key,previous:0,current:0,cumulative:0,last_current:0});
    const group = groups.get(key);
    for (const field of ["previous","current","cumulative","last_current"])
      group[field] += toMinor(line[field]) || 0;
  }
  totals.groups = [...groups.values()].map(({work_type,...values}) => ({work_type,
    ...Object.fromEntries(Object.entries(values).map(([key,value]) => [key,money(value)]))}));
  const cutoff = header.collection_cutoff || header.work_to;
  if (!cutoff) return {...snapshot,project,customer,lines,totals,validation,legacy:true};

  const linkedNumber = (payment) => /^\d+$/.test(payment.certificate_number ?? "") ? Number(payment.certificate_number) : null;
  const {imported} = customerReceipts(database, project);
  const applicable = (payment) => !numbered || linkedNumber(payment) == null || linkedNumber(payment) <= number;
  const related = imported.filter((payment) => numbered && linkedNumber(payment) != null && applicable(payment));
  const effectiveCutoff = header.collection_cutoff ? cutoff :
    related.reduce((max,payment) => payment.received_at > max ? payment.received_at : max,cutoff);
  const previousCutoff = latest ? legacySnapshot(database,latest).header.work_to : null;
  const previousEffectiveCutoff = previousCutoff && (!header.collection_cutoff ?
    related.filter((payment) => linkedNumber(payment) < number).reduce((max,payment) => payment.received_at > max ? payment.received_at : max,previousCutoff) :
    (previousCutoff < cutoff ? previousCutoff : cutoff));
  const profile = getProfile(database,project.id,cutoff);
  const ledger = allocationLedger(database,project.id,profile,effectiveCutoff,{
    workCutoff:header.work_to,includeImported:applicable,
    includeReceipt:(payment) => payment.source === "historical" && linkedNumber(payment) != null || payment.received_at <= cutoff,
  });
  const preceding = previousEffectiveCutoff && allocationLedger(database,project.id,profile,previousEffectiveCutoff,{
    workCutoff:latest.work_to,
    includeImported:(payment) => !numbered || linkedNumber(payment) == null || linkedNumber(payment) < number,
    includeReceipt:(payment) => payment.source === "historical" && linkedNumber(payment) != null || payment.received_at <= previousCutoff,
  });
  const ordinaryBefore = preceding?.ordinary_minor || 0;
  const advanceBefore = preceding?.advance_principal_minor || 0;
  const advance = ledger.advance_principal_minor;
  const collected = ledger.ordinary_minor;
  Object.assign(totals,{
    previous_earned:money((toMinor(previousWork) || 0) - advanceBefore),
    current_earned:money((toMinor(currentWork) || 0) - (advance - advanceBefore)),
    cumulative_earned:money((toMinor(totals.cumulative) || 0) - advance),
    previous_collections:money(ordinaryBefore),current_collections:money(collected-ordinaryBefore),ordinary_collections:money(collected),
    previous_advance_receipts:money(advanceBefore),current_advance_receipts:money(advance-advanceBefore),advance_receipts:money(advance),
    current_payable:money((toMinor(currentWork) || 0) - (advance-advanceBefore) - (collected-ordinaryBefore)),
    cumulative_payable:money((toMinor(totals.cumulative) || 0) - advance - collected),
  });
  const receipts = ledger.entries.filter((entry) => ledger.recognizedAmounts.has(entry.id)).map((entry) => ({
    id:entry.id, kind:entry.kind, received_at:entry.received_at, status:entry.status,
    amount:money(ledger.recognizedAmounts.get(entry.id)), method:entry.method, reference:entry.reference,
  }));
  return {...snapshot, project, customer, header:{...header, collection_cutoff:effectiveCutoff},
    status:snapshot.approval_at ? "approved" : "unapproved", legacy:true, lines, totals, receipts, validation,
    rule_settings:profile.settings, baseline:latest ? {id:latest.id, official_number:latest.legacy_number, work_to:latest.work_to} : null};
}

module.exports = {legacyProgress, legacySnapshot, legacyLines, legacyCertificateInput};
