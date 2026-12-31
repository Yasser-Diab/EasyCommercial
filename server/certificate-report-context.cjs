const {parse, audit, date, str, fail} = require('./certificate-access.cjs');
const {createHash} = require('node:crypto');
const {toMinor, fullValueMinor} = require('./certificate-valuation.cjs');

// Allocate once per project, independently of row position, print filters and certificate number.
function assignReferences(db, revisionId) {
  db.run(`WITH missing AS (
    SELECT r.project_id,l.identity,MIN(r.id) first_revision,MIN(l.position) first_position
    FROM cert_lines l JOIN cert_revisions r ON r.id=l.revision_id
    LEFT JOIN cert_opening_refs x ON x.project_id=r.project_id AND x.identity=l.identity
    WHERE x.identity IS NULL ${revisionId ? 'AND r.id=?' : ''}
    GROUP BY r.project_id,l.identity
  )
  INSERT INTO cert_opening_refs(project_id,identity,number)
  SELECT project_id,identity,
    COALESCE((SELECT MAX(number) FROM cert_opening_refs x WHERE x.project_id=missing.project_id),0)
    + ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY first_revision,first_position,identity)
  FROM missing`, revisionId ? [revisionId] : []);
}
function references(db, input) {
  const refs = new Map(db.all('SELECT identity,number FROM cert_opening_refs WHERE project_id=?',[input.project_id])
    .map(row=>[row.identity,'W'+String(row.number).padStart(3,'0')]));
  return input.lines.map(line => {
    const key = line.identity || line.id;
    if (!key || (!['area','count'].includes(line.mode) && !line.ops_item_id)) return line;
    // Imported records without cert_lines have stable source identities.
    const reference = refs.get(key) || 'L-'+createHash('sha256').update(JSON.stringify([input.project_id,key])).digest('hex').slice(0,10).toUpperCase();
    return {...line,opening_ref:reference};
  });
}

// Only an explicit, dated record is evidence of an external decision. A new
// internal approval after an edit supersedes the previous external status.
function externalStatus(db,id) {
  const last=db.get(`SELECT id,action,details_json FROM cert_audit WHERE revision_id=?
    AND action IN ('approve','certificate_status') ORDER BY id DESC LIMIT 1`,[id]);
  return last?.action==='certificate_status' ? {...parse(last.details_json),event_id:last.id} : null;
}
function recordStatus(db,row,user,body) {
  const current = require('./certificate-revisions.cjs').certificateDocumentInput(db,row);
  if (!['approved','issued'].includes(current.status)) fail(409,'Internal approval is required first');
  if (Number(body.version)!==row.version || (externalStatus(db,row.id)?.event_id||0)!==Number(body.event_id||0))
    fail(409,'Certificate status changed. Reload before recording another decision');
  const status=body.status;
  if (!['internal','submitted','consultant','client','paid'].includes(status)) fail(400,'Choose a valid status');
  if (status==='paid' && toMinor(current.totals?.cumulative_payable)!==0) fail(409,'A balance remains on this certificate');
  const details={status,date:date(body.date),reference:str(body.reference,100)};
  if (status!=='internal' && !details.reference) fail(400,'Enter the authority or document reference');
  audit(db,user,'certificate_status',{projectId:row.project_id,revisionId:row.id,details});
  return externalStatus(db,row.id);
}

// Read the actual rounded movements of the baseline chain. A rate change must
// never revalue earlier VAT or combine deductions on different bases.
function reportContext(db, input) {
  const seen=new Set([input.id]), history=[], bases=new Map();
  let id=input.baseline?.id, priorPayable=null;
  while (id && !seen.has(id)) {
    seen.add(id);
    const row=db.get('SELECT * FROM cert_revisions WHERE id=? AND project_id=?',[id,input.project_id]);
    if (!row) break;
    const doc=require('./certificate-revisions.cjs').certificateDocumentInput(db,row);
    if (!history.length) priorPayable=doc.totals?.cumulative_payable;
    history.push(doc.totals?.components||[]);
    for (const line of doc.lines||[]) {
      if (line.mode!=='adjustment' && !bases.has(line.identity)) bases.set(line.identity,fullValueMinor(line));
    }
    id=doc.baseline?.id;
  }
  const lines=references(db,input).map(line=>line.mode==='adjustment'?{...line,scope_minor:bases.get(line.identity)}:line);
  const approval_at=input.approval_at || db.get(
    "SELECT created_at FROM cert_audit WHERE revision_id=? AND action='approve' ORDER BY id DESC LIMIT 1",[input.id])?.created_at;
  return {...input, approval_at, lines, prior_payable:priorPayable, component_history:history, external_status:externalStatus(db,input.id)};
}
module.exports={assignReferences,references,externalStatus,recordStatus,reportContext};
