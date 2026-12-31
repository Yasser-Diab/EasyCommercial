import policy from '../server/document-permissions.cjs';
// Never infer ownership from a printed employee name or a legacy author string.
// Called after principal validation and before any write to commercial tables.
const manager=u=>u.role==='manager'||u.role==='admin';
const id=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0||typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(+v)&&+v>0;
const empty=v=>v==null||v===''||v===0||v==='0';
const types=new Map([['price_offer','draft'],['invoice','approved'],['contractor_certificate','approved']]);
const mayUse=(type,user,action)=>types.has(type)&&policy.can(user,policy.commercial[type],action);
const partyRole=type=>type==='contractor_certificate'?'contractor':'customer';
function paymentChange(db,path,method,user,body){
  const row=db.get('SELECT wi.*,d.document_type kind FROM work_items wi LEFT JOIN documents d ON d.id=wi.document_id WHERE wi.id=? AND wi.deleted_at IS NULL AND d.deleted_at IS NULL',[+path.split('/').at(-1)]);
  if(!row||!Number(row.collection_amount)||!policy.within(db,user,row))return false;
  if(method==='DELETE')return policy.can(user,'payments','delete');
  if(method!=='PUT'||!policy.can(user,'payments','edit')||row.kind!=='payment')return false;
  if((body.document_id!=null&&+body.document_id!==row.document_id)||(body.document_type&&body.document_type!=='payment')||
     (body.party_id!=null&&+body.party_id!==row.party_id)||(body.party_role&&body.party_role!==row.party_role))return false;
  const amount=Number(body.collection_amount??body.amount);
  if(!Number.isFinite(amount)||amount<=0||!policy.within(db,user,row,[body]))return false;
  const allowed = ['entry_date','project','building_unit','floor_apartment','collection_note','description','note','work_type'];
  for(const k of Object.keys(body))if(!allowed.includes(k))delete body[k];
  Object.assign(body,{collection_amount:amount,document_id:row.document_id,document_type:'payment',updated_by:user.display_name||user.username});
  return true;
}
function owned(db,n,user){
  if(!id(n))return null;
  return db.get('SELECT d.* FROM documents d JOIN ec_document_owners e ON d.id=e.document WHERE e.employee=? AND d.id=? AND d.deleted_at IS NULL',[user.id,+n]);
}
export function allowChange(db,path,method,user,body){
  const admin=manager(user);
  if(!admin && /^\/api\/entries\/\d+$/.test(path))return paymentChange(db,path,method,user,body);
  if(!admin && method==='DELETE' && /^\/api\/documents\/\d+$/.test(path)){
    const stored=db.get('SELECT * FROM documents WHERE id=? AND deleted_at IS NULL',[+path.split('/').at(-1)]);
    return policy.mayDelete(db,user,stored);
  }
  if(path.startsWith('/api/documents/')&&method==='PUT'&&/^\/api\/documents\/\d+$/.test(path)){
    if(admin)return true;
    const n=+path.split('/').at(-1);
    const doc=owned(db,n,user);
    if(!doc||!mayUse(doc.document_type,user,'edit')||!policy.within(db,user,doc,[body]))return false;
    const type=Object.hasOwn(body,'document_type')?body.document_type:doc.document_type;
    const status=Object.hasOwn(body,'status')?body.status:doc.status;
    if(typeof status!=='string'||status.trim()!==status)return false;
    if(type!==doc.document_type&&!(doc.document_type==='price_offer'&&type==='invoice'&&status==='approved'))return false;
    if(!mayUse(type,user,type===doc.document_type?'edit':'create')||doc.party_role!==partyRole(type)||(body.party_role??doc.party_role)!==doc.party_role)return false;
    if('party_id' in body&&Number(body.party_id)!==Number(doc.party_id))return false;
    if('document_no' in body||'operation_no' in body)return false;
    const approving=doc.document_type==='price_offer'&&status==='approved';
    if(approving&&!user.can_create_invoices)return false;
    return !!user.can_change_status||(!approving&&type===doc.document_type&&status===doc.status);
  }
  if(path!=='/api/entries/batch'||method!=='POST')return admin;
  const author=user.display_name||user.username;
  const rows=body.rows??[];
  if(!Array.isArray(rows))return false;
  for(const item of rows){
    if(!item?.data||typeof item.data!=='object'||Array.isArray(item.data))return false;
    item.data.created_by=item.data.updated_by=author;
  }
  if(admin)return true;
  const deletes=body.delete_ids??[];
  if(!Array.isArray(deletes)||(!rows.length&&!deletes.length))return false;
  const fresh=empty(body.document_id);
  const doc=fresh?null:owned(db,body.document_id,user);
  if(!fresh&&(!doc||doc.party_role!==partyRole(doc.document_type)))return false;
  const type=fresh?rows[0]?.data.document_type:doc.document_type;
  if(!mayUse(type,user,fresh?'create':'edit')||!policy.within(db,user,doc,rows.map(r=>r.data)))return false;
  const status=fresh?types.get(type):doc.status;
  const member=v=>doc&&id(v)&&db.get('SELECT 1 ok FROM work_items WHERE id=? AND document_id=? AND deleted_at IS NULL AND COALESCE(collection_amount,0)=0',[+v,doc.id]);
  if(!deletes.every(member))return false;
  // Removing the entire document must go through its own guarded route.
  if(deletes.length&&!rows.some(r=>empty(r.existing_id))&&
     db.get('SELECT COUNT(*) n FROM work_items WHERE document_id=? AND deleted_at IS NULL',[doc.id]).n<=new Set(deletes.map(Number)).size)return false;
  const removed=new Set(deletes.map(Number));
  for(const {data,existing_id} of rows){
    if(data.document_type!==type||data.party_role!==partyRole(type)||(data.document_status||status)!==status)return false;
    if(!empty(existing_id)&&(removed.has(+existing_id)||!member(existing_id)))return false;
    if(!empty(data.document_id)&&(!doc||!id(data.document_id)||Number(data.document_id)!==doc.id))return false;
    if(!empty(data.collection_amount)&&Number(data.collection_amount)!==0)return false;
    if(!empty(data.id)||data.ops_adjustment_sign)return false;
    data.document_status=status;
  }
  return true;
}
