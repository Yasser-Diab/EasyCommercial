import policy from '../server/document-permissions.cjs';
import {permittedDocument} from './document-access.mjs';
import {connect,exchangeOnce} from './hd.mjs';
import {render} from './render.mjs';
import {attachment,cleanup} from './chat.mjs';
import schema from './company-schema.json';
import {createHash} from 'node:crypto';
import {allowChange} from './entry-access.mjs';
import {CompanyDatabase} from './database.mjs';
import {Company as Importer} from './import.mjs';
import ec from '../server/index.cjs';
const response=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const cacheable=new Set(['/api/lookups','/api/bootstrap']);
function result(){
  const headers=new Headers({'cache-control':'private, no-store'});
  return {headers,statusCode:200,headersSent:false,
    setHeader(k,v){headers.set(k,String(v));return this},
    getHeader(k){return headers.get(k)},
    get(k){return this.getHeader(k)},
    set(k,v){if(typeof k==='string')return this.setHeader(k,v);for(const [a,b] of Object.entries(k))this.setHeader(a,b);return this},
    status(s){this.statusCode=s;return this},type(t){return this.setHeader('Content-Type',({html:'text/html; charset=utf-8',pdf:'application/pdf',json:'application/json'})[t]||t)},
    attachment(n){return this.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(n))},
    writeHead(){this.headersSent=true},
    sendStatus(s){return this.status(s).end()},
    json(o){return this.type('json').end(JSON.stringify(o))},
    send(o){return typeof o==='object'&&!ArrayBuffer.isView(o)?this.json(o):this.end(o)},
    end(body=null){this.writeHead();this.body=body;return this}
  }
}
function permitted(path,method,user,companyAdmin){
  const admin=['admin','manager'].includes(user.role);
  if(!/^\/api\/[a-zA-Z0-9._/-]+$/.test(path)||path.includes('//'))return false;
  const group=path.split('/')[2];
  if(group==='users'&&admin&&companyAdmin&&((method==='POST'&&path==='/api/users')||(method==='PUT'&&/^\/api\/users\/\d+$/.test(path)&&Number(path.split('/')[3])!==user.id)))return true;
  if(group==='users')return method==='GET'&&path==='/api/users'||(method==='POST'&&path==='/api/users/'+user.id+'/presence');
  if(group==='company')return path==='/api/company/profile'&&(method==='GET'||admin||user.can_edit_company_settings);
  if(group==='settings')return /^\/api\/settings\/(terms|report-branding)(\/|$)/.test(path)&&(method==='GET'||method==='PUT');
  if(group==='payments')return path==='/api/payments'&&(method==='GET'||(method==='POST'&&(admin||user.can_create_payments)));
  if(group==='attachments')return method==='GET';
  if(group==='chat'&&path.startsWith('/api/chat/attachments/'))return method==='POST';
  if(group==='chat')return /^\/api\/chat\/(read|messages(?:\/\d+(?:\/reactions)?)?)$/.test(path);
  if(group==='update')return path==='/api/update/latest'&&method==='GET'||path==='/api/update/device'&&method==='POST'||path==='/api/update/fleet'&&admin;
  if(group==='documents'&&path.includes('/export'))return false; // Legacy server-directory write, replaced with file downloads.
  if(['certificates','project-operations','report-studio','report-signers','report-logos'].includes(group))return true;
  if(method==='GET')return ['desktop','dashboard','lookups','bootstrap','entry-suggestions','events','next-document-no','next-certificate-no','health','commercial-projects','parties','party-related','customer-overview','documents','payment-customers','productive-quantities','entries'].includes(group);
  if(group==='parties')return admin||user.can_edit_company_settings;
  if(group==='documents')return admin||['PUT','DELETE'].includes(method)&&/^\/api\/documents\/\d+$/.test(path);
  if(group==='entries')return admin||method==='POST'&&path==='/api/entries/batch'||['PUT','DELETE'].includes(method)&&/^\/api\/entries\/\d+$/.test(path);
  return false;
}
export class Company extends Importer {
  async fetch(){return new Response(null,{status:404})}
  async migrationOwner(expected){
    const s=this.state();
    if(this.ctx.id.toString()!==this.env.COMPANIES.idFromName('initial:HGAD:'+this.env.SNAPSHOT_SHA).toString()||
        !expected||s?.phase!=='verified'||s.head!==expected||s.audited!==expected)return null;
    const user=this.sql.exec("SELECT username FROM users WHERE id=11 AND is_active=1 AND role='manager'").toArray()[0];
    return user?.username||null;
  }
  // This private RPC only creates an empty, independently named store. Never
  // initialize a migrated tenant or reuse a company after an identity change.
  provision(company,account,username,name){
    const objectKey='new:'+company;
    if(this.ctx.id.toString()!==this.env.COMPANIES.idFromName(objectKey).toString())throw Error('Wrong company object');
    const stamp=createHash('sha256').update(JSON.stringify([objectKey,account])).digest('hex');
    const old=this.state();
    if(old){
      if(old.snapshot!==stamp||old.phase!=='verified'||old.audited!==stamp||old.tenant!==company)throw Error('Different company');
      return stamp;
    }
    this.ctx.storage.transactionSync(()=>{
      for(const ddl of [...Object.values(schema.tables),...schema.indexes,...schema.finish])this.sql.exec(ddl);
      this.sql.exec("INSERT INTO users(id,username,display_name,role,can_create_invoices,can_create_payments,can_change_status,can_edit_terms,can_edit_company_settings,can_edit_table_styles) VALUES(1,?,?,'manager',1,1,1,1,1,1)",username,username);
      this.sql.exec("INSERT INTO app_settings(key,value) VALUES('company_profile',?)",JSON.stringify({company_name:name}));
      if(this.sql.exec('PRAGMA foreign_key_check').toArray().length)throw Error('Invalid schema');
      this.save({phase:'verified',tenant:company,snapshot:stamp,audited:stamp});
    });
    return stamp;
  }
  async members(actor,expected){
    const s=this.state();
    if(!expected||s?.phase!=='verified'||s.audited!==expected||(s.head||s.snapshot)!==expected)return null;
    await this.runtime();
    const me=this.db.get("SELECT role FROM users WHERE id=? AND is_active=1",[actor]);
    if(!me||!['admin','manager'].includes(me.role))return null;
    return this.db.all("SELECT id,username,display_name,role FROM users WHERE is_active=1 AND (role='user' OR (?=1 AND role IN ('manager','admin'))) AND id<>? ORDER BY role='user' DESC,display_name",[Number(me.role==='manager'),actor])
      .map(u=>({...u,username:u.username.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()}));
  }
  async alarm(){
    if(this.state()?.phase!=='verified')return super.alarm();
    if(this.env.EC_LIVE==='yes'&&this.env.HD_SYNC==='yes'){
      await this.runtime();
      await exchangeOnce(this);
    }
  }
  async runtime(){
    if(!this.application){
      this.db=new CompanyDatabase(this.ctx.storage);
      connect(this);
      this.db.exec('CREATE TABLE IF NOT EXISTS ec_senders(message INTEGER PRIMARY KEY REFERENCES chat_messages(id) ON DELETE CASCADE,employee INTEGER NOT NULL REFERENCES users(id))');
      if(this.env.BROWSER){
        this.db.cloudPrint=(html,options)=>render(this.env.BROWSER,html,options);
        this.db.keepAlive=task=>this.ctx.waitUntil(task);
      }

      this.application=ec.createServer({dataDir:'/tmp',dbPath:'cloud',cloudRuntime:{database:this.db}});
    }
    return this.application;
  }
  // Private binding only. The public gateway supplies a trusted identity from
  // the authenticated company's immutable employee mapping, never a request field.
  async business(request,actor,expected,account,nonce,companyAdmin=false){
    const loaded=this.state();
    if(!expected || (loaded?.head||loaded?.snapshot)!==expected || loaded?.phase!=='verified'||(loaded.audited!==expected&&(this.env.EC_LOCAL_TEST!=='yes'||this.env.DELTA_SHA)))return response({error:'Import incomplete'},503);
    const {app,publicUser}=await this.runtime();
    const db=this.db;
    const user=db.get('SELECT * FROM users WHERE id=? AND is_active=1',[actor]);
    if(!user)return response({error:'Membership inactive'},403);
    policy.attach(db,user);
    user.certificateClaims={uid:user.id,account,nonce};
    if(db.hd&&this.env.EC_LIVE==='yes'&&this.env.HD_SYNC==='yes'&&!await this.ctx.storage.getAlarm())
      await this.ctx.storage.setAlarm(Date.now()+5000);
    const url=new URL(request.url),path=url.pathname,method=request.method;
    if(path==='/api/cloud/session'&&method==='GET')return response({user:publicUser(user)});
    if(!permitted(path,method,user,companyAdmin))return response({error:'Access denied'},403);
    let body={};
    if(!['GET','HEAD'].includes(method)){
      const raw=await request.text();
      if(raw.length>8000000)return response({error:'Request too large'},413);
      try{body=raw?JSON.parse(raw):{}}catch{return response({error:'Expected JSON'},400)}
      if(!body||typeof body!=='object')return response({error:'Expected object'},400);
    }
    const query=Object.fromEntries(url.searchParams);
    if(!permittedDocument(db,path,method,user,body,query))return response({error:'Document access denied'},403);
    if(path.startsWith('/api/users')&&method!=='GET'){
      if(body.password)return response({error:'Change passwords from the account page'},400);
      if(method==='PUT'){
        const prior=db.get('SELECT username FROM users WHERE id=?',[Number(path.split('/')[3])]);
        if(body.username&&body.username!==prior?.username)return response({error:'Keep the original account login name'},409);
      }
    }
    if(!db.cloudPrint&&path.startsWith('/api/certificates/')&&body.action==='issue')return response({error:'Certificate archival rendering unavailable'},409);
    const download=await attachment(this,path,method,user.id,body);
    if(download)return download;
    const deletion=method==='DELETE'&&path.match(/^\/api\/chat\/messages\/(\d+)$/);
    if(deletion&&!db.get('SELECT 1 ok FROM ec_senders WHERE employee=? AND message=?',[user.id,+deletion[1]]))
      return response({error:'Only the original employee can remove a message'},403);
    if(path==='/api/chat/messages'&&method==='POST'){
      if(body.attachment)return response({error:'Use the file uploader'},400);
      if(body.attachment_ids&&(!Array.isArray(body.attachment_ids)||body.attachment_ids.length>1||
        body.attachment_ids.some(id=>!db.get("SELECT id FROM message_attachments WHERE id=? AND created_by=? AND message_id IS NULL AND status='available' AND deleted_at IS NULL",[id,String(user.id)]))))
        return response({error:'Attachment is unavailable'},403);
    }
    for(const payload of [body,query]){
      for(const key of ['requester_user_id','actor_id','created_by_user_id'])if(key in payload&&Number(payload[key])!==user.id)return response({error:'Actor mismatch'},403);
      if(path.startsWith('/api/chat/'))payload.sender=payload.user_name=user.display_name||user.username;
      if(!path.startsWith('/api/certificates/')&&!path.startsWith('/api/project-operations/')){
        if('user_id' in payload&&Number(payload.user_id)!==user.id)return response({error:'Actor mismatch'},403);
        if(method!=='GET')payload.requester_user_id=user.id;
      }
      if(path.startsWith('/api/chat/')||path.startsWith('/api/events')){
        payload.user_id=user.id;payload.user_key=String(user.id);payload.username=user.username;
      }
    }
    if(method!=='GET'&&/^\/api\/(documents|entries)(\/|$)/.test(path)&&!allowChange(db,path,method,user,body))return response({error:'Access denied'},403);
    const req={body,query,path,method,url:path+url.search,originalUrl:path+url.search,headers:Object.fromEntries(request.headers),socket:{},get:k=>request.headers.get(k)};
    db.bindPrincipal(req,user);
    const cached=method==='GET'&&cacheable.has(path)&&!url.search&&policy.allCommercial(user)&&policy.can(user,'analytics');
    const prior=cached&&db.projection(path);
    if(prior)return new Response(prior,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'}});
    const revision=db.searchRevision;
    const res=result(),meter=db.read;
    await app.handle(req,res,e=>res.status(e?.status||404).json({error:'Request failed'}));
    if(this.env.EC_LOCAL_TEST==='yes'&&db.read-meter>1000)console.log('rows read',path,db.read-meter);
    if(this.env.EC_LOCAL_TEST==='yes'&&res.statusCode>=500) console.log('test only',String(res.body).slice(0,180));
    if(!res.headersSent||res.statusCode>=500)return response({error:'Cloud action unavailable'},503);
    if(deletion&&res.statusCode===200)
      for(const a of db.all('SELECT id FROM message_attachments WHERE message_id=?',[+deletion[1]]))cleanup(this,a.id);
    if(cached&&res.statusCode===200&&revision===db.searchRevision)db.remember(path,res.body);
    return new Response(res.body,{status:res.statusCode,headers:res.headers});
  }
}
