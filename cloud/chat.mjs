import {Buffer} from 'node:buffer';
import {randomUUID} from 'node:crypto';
const partSize=5*1024*1024,maximum=1500000000;
const json=data=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
const bad=(msg='Invalid file request',status=400)=>Response.json({error:msg},{status});
const key=(owner,id,file)=>owner.ctx.id.toString()+'/'+id+'/'+file;
const cleanName=s=>typeof s==='string'&&s.trim()&&s.length<=240&&!/[\\/:*?"<>|\x00-\x1f]/.test(s)&&!['.','..'].includes(s);
async function purge(owner,id){
  const {env,db}=owner;
  const entries=db.all('SELECT id,storage_key FROM attachment_entries WHERE attachment_id=?',[id]);
  for(const file of entries){
    const k=key(owner,id,file.id);
    if(file.storage_key)await env.FILES.resumeMultipartUpload(k,file.storage_key).abort().catch(()=>{});
    await env.FILES.delete(k);
  }
  await env.PLATFORM.prepare('DELETE FROM ec_file_reservations WHERE file=? AND tenant=?').bind(id,owner.ctx.id.toString()).run();
}
export function cleanup(owner,id){
  owner.db.run('UPDATE message_attachments SET deleted_at=CURRENT_TIMESTAMP WHERE id=?',[id]);
  owner.ctx.waitUntil(purge(owner,id));
}
export async function attachment(owner,path,method,actor,body){
  const {db,env}=owner;
  const base='/api/chat/attachments/',read='/api/attachments/';
  const uploaded=path.startsWith(base);
  if(!uploaded&&!path.startsWith(read))return;
  const [id,op,entry,command,...rest]=path.slice(uploaded?base.length:read.length).split('/');
  if(rest.length||method!==(uploaded?'POST':'GET'))return bad();
  if(id==='sessions'&&uploaded&&!op){
    const list=body.entries;
    if(!['file','multiple_files'].includes(body.attachment_type)||!Array.isArray(list)||!list.length||list.length>100||
      list.some(x=>!x||!Number.isSafeInteger(x.size_bytes)||x.size_bytes<0||!cleanName(x.display_name)||x.relative_path!==x.display_name))
      return bad('Choose individual files only');
    const size=list.reduce((v,x)=>v+x.size_bytes,0);
    if(size!==body.total_size||size>maximum)return bad('Attachments are limited to 1.5 GB per send',413);
    const uuid=randomUUID(),name=list.length===1?list[0].display_name:list.length+' files';
    for(const x of db.all("SELECT id FROM message_attachments WHERE message_id IS NULL AND deleted_at IS NULL AND created_at<datetime('now','-1 day') LIMIT 10"))cleanup(owner,x.id);
    // Reserve capacity atomically across companies, leaving space for other uses.
    const reservation=await env.PLATFORM.prepare('INSERT INTO ec_file_reservations SELECT ?,?,?,? WHERE (SELECT coalesce(sum(bytes),0) FROM ec_file_reservations)+?<=8000000000')
      .bind(uuid,owner.ctx.id.toString(),size,Date.now(),size).run();
    if(!reservation.meta.changes)return bad('Chat storage is full. Remove unused files first.',409);
    try{
      const entries=db.transaction(()=>{
        db.run("INSERT INTO message_attachments(id,created_by,attachment_type,display_name,storage_key,total_size,file_count,mime_type,status) VALUES(?,?,?,?,?,?,?,?,'uploading')",
          [uuid,String(actor),list.length===1?'file':'multiple_files',name,uuid,size,list.length,String(list[0].mime_type||'').slice(0,120)]);
        return list.map(x=>{
          const eid=randomUUID();
          db.run("INSERT INTO attachment_entries(id,attachment_id,entry_type,relative_path,display_name,storage_key,size_bytes,mime_type) VALUES(?,?,'file',?,?,'',?,?)",
            [eid,uuid,x.display_name,x.display_name,x.size_bytes,String(x.mime_type||'').slice(0,120)]);
          return {id:eid,client_id:x.client_id,relative_path:x.display_name};
        });
      });
      return json({attachment:{id:uuid},entries});
    }catch(e){cleanup(owner,uuid);throw e}
  }
  const a=db.get('SELECT * FROM message_attachments WHERE id=? AND deleted_at IS NULL',[id]);
  if(!a)return bad('File unavailable',404);
  if(uploaded){
    if(a.message_id||a.created_by!==String(actor))return bad('File unavailable',403);
    if(op==='cancel'){cleanup(owner,id);return json({ok:true})}
    if(op==='complete'){
      if(a.total_size!==a.uploaded_size)return bad('Upload incomplete',409);
      for(const file of db.all('SELECT * FROM attachment_entries WHERE attachment_id=?',[id])){
        const k=key(owner,id,file.id);
        if(!file.size_bytes)await env.FILES.put(k,new Uint8Array());
        if(file.storage_key){
          const upload=env.FILES.resumeMultipartUpload(k,file.storage_key);
          if(!(await env.FILES.head(k)))await upload.complete(JSON.parse(file.sha256));
          db.run("UPDATE attachment_entries SET storage_key='',sha256=NULL WHERE id=?",[file.id]);
        }
        if((await env.FILES.head(k))?.size!==file.size_bytes)return bad('Upload incomplete',409);
      }
      db.run("UPDATE message_attachments SET status='available',completed_at=CURRENT_TIMESTAMP WHERE id=? AND deleted_at IS NULL",[id]);
      return json({attachment:{id}});
    }
    if(op!=='entries'||!entry||command!=='chunk'||a.status!=='uploading')return bad();
    const file=db.get('SELECT * FROM attachment_entries WHERE id=? AND attachment_id=?',[entry,id]);
    const pos=body.offset;
    if(!file||!Number.isSafeInteger(pos)||pos<0||pos%partSize||pos>file.uploaded_bytes||pos>=file.size_bytes||typeof body.data!=='string'||body.data.length>7000000)return bad();
    if(pos<file.uploaded_bytes)return json({uploaded_bytes:file.uploaded_bytes});
    const data=Buffer.from(body.data,'base64');
    if(data.length!==Math.min(file.size_bytes-pos,partSize))return bad('Invalid chunk',409);
    const k=key(owner,id,entry);
    let uploadId='',parts=null;
    if(file.size_bytes<=partSize)await env.FILES.put(k,data);
    else{
      const upload=file.storage_key?env.FILES.resumeMultipartUpload(k,file.storage_key):await env.FILES.createMultipartUpload(k);
      uploadId=upload.uploadId;
      const uploadedPart=await upload.uploadPart(1+pos/partSize,data);
      parts=JSON.stringify([...JSON.parse(file.sha256||'[]'),uploadedPart]);
    }
    const n=db.transaction(()=>{
      if(db.run('UPDATE attachment_entries SET storage_key=?,sha256=?,uploaded_bytes=? WHERE id=? AND uploaded_bytes=?',[uploadId,parts,pos+data.length,entry,pos]).modified)
        db.run('UPDATE message_attachments SET uploaded_size=uploaded_size+? WHERE id=?',[data.length,id]);
      return db.get('SELECT uploaded_bytes FROM attachment_entries WHERE id=?',[entry]).uploaded_bytes;
    });
    return json({uploaded_bytes:n});
  }
  if(a.status!=='available'||!a.message_id||!db.get('SELECT id FROM chat_messages WHERE id=? AND deleted_at IS NULL',[a.message_id]))return bad('File unavailable',404);
  if(op==='entries'&&!entry)return json({attachment:{id,display_name:a.display_name},entries:db.all('SELECT id,display_name,size_bytes,mime_type,entry_type FROM attachment_entries WHERE attachment_id=?',[id])
      .map(e=>({...e,download_url:read+id+'/entries/'+e.id+'/download'}))});
  if(!(op==='download'&&a.file_count===1)&&!(op==='entries'&&entry&&command==='download'))return bad();
  const file=db.get('SELECT * FROM attachment_entries WHERE attachment_id=?'+(entry?' AND id=?':''),entry?[id,entry]:[id]);
  if(!file)return bad('File unavailable',404);
  const object=await env.FILES.get(key(owner,id,file.id));
  if(!object)return bad('File unavailable',404);
  return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.display_name)}});
}
