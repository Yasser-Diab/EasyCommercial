'use strict';
const {fail}=require('../certificate-access.cjs');
const {record}=require('../project-operations/core.cjs');
const {lookup,publish}=require('./ticket-identities.cjs');
const {emit}=require('../integrations/hendasa/index.cjs');
const production=require('../project-operations/production.cjs');
function initialize(db){
 db.exec(`
  CREATE TABLE IF NOT EXISTS ops_ticket_allocations(
   item INTEGER NOT NULL REFERENCES ops_order_items(id) ON DELETE CASCADE,unit INTEGER NOT NULL,kind TEXT NOT NULL,
   member INTEGER NOT NULL, code TEXT NOT NULL, owner INTEGER NOT NULL, session TEXT NOT NULL, expires INTEGER,
   load_id INTEGER REFERENCES ops_loads(id) ON DELETE CASCADE, PRIMARY KEY(item,unit,kind,member));
  CREATE INDEX IF NOT EXISTS ops_ticket_load ON ops_ticket_allocations(load_id);
  CREATE INDEX IF NOT EXISTS ops_ticket_session ON ops_ticket_allocations(session);
  CREATE TABLE IF NOT EXISTS ops_ticket_reviews(
   id INTEGER PRIMARY KEY,item INTEGER NOT NULL REFERENCES ops_order_items(id) ON DELETE CASCADE,
   unit INTEGER NOT NULL,revision INTEGER NOT NULL,actor INTEGER NOT NULL,decision TEXT NOT NULL,
   note TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 `);
}
function resolve(db,o,code,cache={}){
 const ticket=lookup(db,String(code).trim());
 if(ticket.standalone_id||ticket.order_id!==o.id||ticket.project_id!==o.project_id)fail(409,'Ticket belongs to another order');
 cache.items??=new Map(production.orderItems(db,o.id).map(row=>[String(row.id),row]));
 const item=cache.items.get(String(ticket.opening_id));
 if(!item||item.item_id!==ticket.source_item_id||!(ticket.unit>=1&&ticket.unit<=item.quantity))fail(409,'Cannot verify the opening on this ticket');
 const latest=cache.latest??=db.get(`SELECT revision, json_extract(data,'$.order_snapshot.items') items
   FROM ops_fabrication_revisions WHERE order_id=? ORDER BY revision DESC LIMIT 1`,[o.id]);
 if(ticket.draft||!ticket.revision||ticket.revision!==latest?.revision)fail(409,'Draft or superseded ticket');
 cache.issued??=new Map(JSON.parse(latest.items||'[]').map(row=>[row.id,row]));
 const issued=cache.issued.get(item.id);
 if(!issued||issued.item_id!==item.item_id||issued.quantity!==item.quantity||
    issued.specification?.version!==item.specification.version)fail(409,'Order changed. Review the issued fabrication revision.');
 const review=db.get('SELECT decision,note FROM ops_ticket_reviews WHERE item=? AND unit=? ORDER BY id DESC LIMIT 1',[item.id,ticket.unit]);
 return {ticket,item,review};
}
function session(body,access){
 const id=body.session;
 if(typeof id!=='string'||!id||id.length>100)fail(400,'Missing vehicle session');
 return [id,access.user.id];
}
function allocated(db,id,owner,o){
 return db.all(`SELECT a.*,a.item||':'||a.kind part_id FROM ops_ticket_allocations a JOIN ops_order_items i ON i.id=a.item
   WHERE i.order_id=? AND session=? AND owner=? AND load_id IS NULL AND expires>?`,[o.id,id,owner,Date.now()]);
}
function reserve(db,o,body,access){
 const [id,owner]=session(body,access),now=Date.now();
 db.run('DELETE FROM ops_ticket_allocations WHERE load_id IS NULL AND expires<=?',[now]);
 if(body.clear===true){
   db.run('DELETE FROM ops_ticket_allocations WHERE owner=? AND session=? AND load_id IS NULL AND item IN (SELECT id FROM ops_order_items WHERE order_id=?)',[owner,id,o.id]);
 }else if(body.undo){
   db.run('DELETE FROM ops_ticket_allocations WHERE code=? AND owner=? AND session=? AND load_id IS NULL AND item IN (SELECT id FROM ops_order_items WHERE order_id=?)',[body.undo,owner,id,o.id]);
 }else if(body.code){
   if(o.status!=='released')fail(409,'This order is not open for shipment');
   const {ticket:t,item,review}=resolve(db,o,body.code);
   if(review?.decision==='hold')fail(409,'Opening is on hold');
   production.verifyShipment(db,o.id,[item.id]);
   const kinds={frame:'frames',leaf:item.quantities.sliding&&item.quantities.hinged?null:item.quantities.sliding?'sliding':'hinged',screen:'screens',fixed:'fixed',blade:'sliding_blades',subframe:'subframe'};
   if(!t.scope)fail(409,'Legacy ticket scope is ambiguous. Use the current issued reprint.');
   const all=t.scope==='opening',kind=kinds[t.kind];
   const balances=production.loadingParts(db,o).filter(b=>b.order_item_id===item.id&&!b.custom&&b.required>0&&
     (all?['frames','sliding','hinged','screens','sliding_blades','fixed','subframe'].includes(b.kind):b.kind===kind));
   let added=0;
   for(const b of balances){
     const count=b.required/item.quantity;
     if(!Number.isSafeInteger(count)||count<1||count>1000)fail(409,'Verify the physical component count first');
     const known=db.all('SELECT * FROM ops_ticket_allocations WHERE item=? AND kind=?',[item.id,b.kind]);
     if(!b.remaining)continue;
     if(known.filter(r=>r.load_id).length!==b.loaded)fail(409,'Earlier manual quantities have no unit IDs. Review the remaining pieces manually.');
     const slots=all?Array.from({length:count},(_,i)=>i+1):[Number(t.member||1)];
     for(const n of slots){
       if(!Number.isInteger(n)||n<1||n>count)fail(409,'Component outside the approved scope');
       const old=known.find(a=>a.unit===t.unit&&a.member===n);
       if(old?.load_id||old?.session===id&&old?.owner===owner)continue;
       if(old)fail(409,'This piece is reserved for another vehicle');
       db.run('INSERT INTO ops_ticket_allocations VALUES(?,?,?,?,?,?,?,?,NULL)',[item.id,t.unit,b.kind,n,t.code,owner,id,now+900000]);added++;
     }
   }
   if(!added)fail(409,'Already scanned, shipped or unavailable for this load');
   publish(db,t.code,t);
 }
 db.run('UPDATE ops_ticket_allocations SET expires=? WHERE session=? AND owner=? AND load_id IS NULL',[now+900000,id,owner]);
 return {allocations:allocated(db,id,owner,o)};
}
function verifyLoad(db,o,input,user,lines){
 const reservations=db.all(`SELECT a.* FROM ops_ticket_allocations a JOIN ops_order_items i ON i.id=a.item
  WHERE i.order_id=? AND load_id IS NULL AND expires>?`,[o.id,Date.now()]);
 const submitted=input.scan_codes||[];
 if(!Array.isArray(submitted))fail(400,'Invalid ticket list');
 const own=reservations.filter(r=>r.owner===user.id&&r.session===input.scan_session);
 if(JSON.stringify([...new Set(own.map(r=>r.code))].sort())!==JSON.stringify([...submitted].sort()))fail(409,'Scans changed or expired. Rescan the vehicle.');
 const cache={};
 for(const code of submitted){
   const {review}=resolve(db,o,code,cache);if(review?.decision==='hold')fail(409,'Scanned opening on hold');
 }
 for(const r of own)if(!lines.some(l=>l.order_item_id===r.item&&l.kind===r.kind))fail(409,'Missing scanned component');
 for(const l of lines){
   const match=r=>r.item===l.order_item_id&&r.kind===l.kind;
   const count=own.filter(match).length;
   if(count&&l.quantity!==count)fail(409,'Undo a scan or scan each additional piece for this component');
   if(reservations.filter(match).length-count+l.quantity>l.remaining+1e-8)fail(409,'Pieces reserved on another vehicle');
   if(l.order_item_id&&!count&&db.get("SELECT 1 FROM ops_ticket_reviews WHERE item=? AND decision='hold' AND id IN(SELECT max(id) FROM ops_ticket_reviews WHERE item=? GROUP BY unit)",[l.order_item_id,l.order_item_id]))
     fail(409,'An opening is on hold. Scan each eligible unit.');
 }
 return own;
}
function commit(db,o,id,rows,reference,date){
 if(!rows.length)return;
 for(const r of rows)db.run('UPDATE ops_ticket_allocations SET load_id=?,expires=NULL WHERE item=? AND unit=? AND kind=? AND member=?',[id,r.item,r.unit,r.kind,r.member]);
 if(reference)notifyLoad(db,o,id,reference,date);
}
function notifyLoad(db,o,id,reference,date,type='shipment.confirmed'){
 const pieces=db.all(`SELECT code,cast(item as text) opening,unit,kind component,member
   FROM ops_ticket_allocations WHERE load_id=? ORDER BY item,unit,kind,member`,[id]);
 // HD requires a fabrication revision even for a delivery reversal.
 const groups=new Map();
 for(const piece of pieces){
   const revision=lookup(db,piece.code).revision;
   if(!groups.has(revision))groups.set(revision,[]);
   groups.get(revision).push(piece);
 }
 for(const [revision,items] of groups){
   const codes=[...new Set(items.map(r=>r.code))];
   const parts=[];
   for(let i=0;i<items.length;i+=1000)parts.push(items.slice(i,i+1000));
   for(const [i,chunk] of parts.entries())emit(db,o.project_id,type,{
     order:String(o.id),revision,reference,date,part:i+1,parts:parts.length,
     codes:parts.length===1?codes:[...new Set(chunk.map(r=>r.code))],pieces:chunk
   });
 }
}
function verifyEdit(db,id,lines){
 for(const row of db.all('SELECT item,kind,count(*) qty FROM ops_ticket_allocations WHERE load_id=? GROUP BY item,kind',[id])){
  if(lines.find(l=>l.order_item_id===row.item&&l.kind===row.kind)?.quantity!==row.qty)fail(409,'Scanned quantity differs from the physical tickets. Reverse this load before changing scanned quantities.');
 }
}
function register({db,post,get,base,order}){
 const path=base+'/orders/:orderId/tickets';
 post(path+'/reserve','ops_load',(req,access,p)=>reserve(db,order(req,p),req.body,access));
 get(path+'/:code',(req,access,p)=>{
   const o=order(req,p),{ticket,item,review}=resolve(db,o,req.params.code);
   const history=db.all('SELECT DISTINCT l.reference,l.loading_date,a.kind FROM ops_ticket_allocations a JOIN ops_loads l ON l.id=a.load_id WHERE a.item=? AND a.unit=?',[item.id,ticket.unit]);
   return {ticket,review,history};
 });
 post(path+'/:code/review','ops_qc',(req,access,p)=>{
   const o=order(req,p),{ticket,item}=resolve(db,o,req.params.code),decision=req.body.decision,note=String(req.body.note||'').trim().slice(0,1000);
   if(o.status!=='released'||!['approved','hold'].includes(decision)||decision==='hold'&&!note)fail(422,'Check the status and add a reason for a hold');
   if(decision==='approved'&&!access.capabilities.includes('ops_release'))fail(403,'Release permission required');
   if(db.get('SELECT 1 FROM ops_ticket_allocations WHERE item=? AND unit=? AND load_id IS NOT NULL',[item.id,ticket.unit]))fail(409,'Already shipped. Record a linked correction.');
   db.run('INSERT INTO ops_ticket_reviews(item,unit,revision,actor,decision,note) VALUES(?,?,?,?,?,?)',[item.id,ticket.unit,ticket.revision,access.user.id,decision,note]);
   record(db,access.user,p,'ticket_review',item.id,{code:ticket.code,decision,note});
   publish(db,ticket.code,ticket);
   emit(db,p,'ticket.reviewed',{order:String(o.id),revision:ticket.revision,code:ticket.code,decision});return {decision,note};
 });
}
module.exports={initialize,register,reserve,verifyLoad,verifyEdit,commit,notifyLoad,resolve};
