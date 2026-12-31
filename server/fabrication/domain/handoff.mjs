const phases=new Set(['loading','delivery','installation','inspection','certificate']);
const strings=(value,max=120)=>String(value??'').trim().slice(0,max);

export function normalizeIncoming(event, snapshot) {
  if (!event || event.schemaVersion!==1 || !phases.has(event.phase)) throw new Error('Use EasyFab event schema v1 and a known workflow phase');
  if (event.jobId!==snapshot.job.id || event.revision!==snapshot.rev) throw new Error('Event does not match the manufacturing revision');
  const opening=snapshot.results.find(row=>row.opening.id===event.openingId ||
    (event.source&&row.opening.source?.documentId===event.source.documentId&&row.opening.source?.lineId===event.source.lineId));
  if(!opening)throw new Error('Event opening does not exist on this revision');
  const eventId=strings(event.eventId),documentRef=strings(event.documentRef);
  const updatedAt=strings(event.occurredAt);
  const count=event.count==null?null:Number(event.count);
  if(!eventId||!documentRef||!updatedAt||!Number.isFinite(Date.parse(updatedAt)))throw new Error('Enter a stable event ID, source document and date');
  if(count!==null&&(!Number.isInteger(count)||count<0||count>opening.opening.quantity))throw new Error('Event piece count exceeds the issued opening quantity');
  return {schemaVersion:1,eventId,jobId:snapshot.job.id,revision:snapshot.rev,openingId:opening.opening.id,tag:opening.opening.tag,
    phase:event.phase,documentRef,occurredAt:new Date(updatedAt).toISOString(),count,summary:strings(event.summary,500)};
}
