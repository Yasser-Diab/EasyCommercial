// Never infer ownership from a printed employee name or a legacy author string.
// Called after principal validation and before any write to commercial tables.
const manager=u=>u.role==='manager'||u.role==='admin';
const id=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0||typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(+v)&&+v>0;
const empty=v=>v==null||v===''||v===0||v==='0';
const types=new Map([['price_offer','draft'],['invoice','approved']]);
const mayUse=(type,user)=>types.has(type)&&(type!=='invoice'||!!user.can_create_invoices);
function owned(db,n,user){
  if(!id(n))return null;
  return db.get('SELECT d.* FROM documents d JOIN ec_document_owners e ON d.id=e.document WHERE e.employee=? AND d.id=? AND d.deleted_at IS NULL',[user.id,+n]);
}
export function allowChange(db,path,method,user,body){
  const admin=manager(user);
  if(path.startsWith('/api/documents/')&&method==='PUT'&&/^\/api\/documents\/\d+$/.test(path)){
    if(admin)return true;
    const n=+path.split('/').at(-1);
    const doc=owned(db,n,user);
    if(!doc||!mayUse(doc.document_type,user))return false;
    const type=body.document_type??doc.document_type,status=body.status??doc.status;
    if(!mayUse(type,user)||doc.party_role!=='customer'||(body.party_role??doc.party_role)!=='customer')return false;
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
  if(!fresh&&(!doc||doc.party_role!=='customer'))return false;
  const type=fresh?rows[0]?.data.document_type:doc.document_type;
  if(!mayUse(type,user))return false;
  const status=fresh?types.get(type):doc.status;
  const member=v=>doc&&id(v)&&db.get('SELECT 1 ok FROM work_items WHERE id=? AND document_id=? AND deleted_at IS NULL AND COALESCE(collection_amount,0)=0',[+v,doc.id]);
  if(!deletes.every(member))return false;
  for(const {data,existing_id} of rows){
    if(data.document_type!==type||data.party_role!=='customer'||(data.document_status||status)!==status)return false;
    if(!empty(existing_id)&&!member(existing_id))return false;
    if(!empty(data.document_id)&&(!doc||!id(data.document_id)||Number(data.document_id)!==doc.id))return false;
    if(!empty(data.collection_amount)&&Number(data.collection_amount)!==0)return false;
    if(!empty(data.id)||data.ops_adjustment_sign)return false;
    data.document_status=status;
  }
  return true;
}
