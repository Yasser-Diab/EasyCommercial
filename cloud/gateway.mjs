// The business runtime is separate from the updater and gated off by default.
// Never use the local test harness as a Worker entry point.
import {DurableObject} from 'cloudflare:workers';
import {createHash,randomBytes} from 'node:crypto';
import {invitations} from './invitations.mjs';
import {platformRequest} from './platform.mjs';
export {Company} from './business.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const deny=(status=403)=>json({error:status===401?'Sign in again':'Company unavailable'},status);
const session=req=>req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
// Slow password verification belongs inside the object, off the HTTP worker.
export class Identity extends DurableObject {
  async fetch(req){return platformRequest(req,this.env,true)}
}
const principal='SELECT a.id AS account,c.id AS company,c.name,c.expires,c.grace_until,c.plan,c.seat_limit,'+
  'm.role,l.employee,t.object_key,t.verified_digest FROM sessions s '+
  'JOIN accounts a ON a.id=s.account AND a.verified_at IS NOT NULL '+
  'JOIN memberships m ON m.account=a.id AND m.enabled=1 '+
  'JOIN companies c ON c.id=m.company AND c.state=\'active\' '+
  'JOIN ec_employees l ON l.account=m.account AND l.company=m.company '+
  'JOIN ec_tenants t ON t.company=c.id AND t.state=\'live\' ';
const paid=' AND s.expires>? AND (c.expires>? OR c.grace_until>?)';
async function access(db,digest,company){
  const now=Date.now();
  const byParent=company!==undefined;
  const sql=principal+(byParent?'WHERE s.digest=? AND c.id=?':'JOIN ec_workspaces w ON w.parent=s.digest AND w.company=c.id WHERE w.digest=?')+paid;
  return db.prepare(sql).bind(digest,...(byParent?[company]:[]),now,now,now).first();
}
async function provisionNew(env,parent,company){
  const db=env.PLATFORM,now=Date.now();
  const row=await db.prepare(`SELECT a.id,c.name,m.username FROM sessions s
    JOIN accounts a ON a.id=s.account AND a.verified_at IS NOT NULL
    JOIN companies c ON c.applicant=a.id AND c.state='active' AND c.seat_limit>=1
    JOIN memberships m ON m.account=a.id AND m.company=c.id AND m.enabled=1 AND m.role='company_admin'
    WHERE s.digest=? AND c.id=? AND s.expires>? AND (c.expires>? OR c.grace_until>?)
      AND EXISTS(SELECT 1 FROM subscription_events e WHERE e.company=c.id AND e.action='approve')
      AND NOT EXISTS(SELECT 1 FROM company_imports i WHERE i.lookup=c.lookup OR i.linked_company=c.id)
      AND NOT EXISTS(SELECT 1 FROM ec_tenants t WHERE t.company=c.id)
      AND NOT EXISTS(SELECT 1 FROM ec_employees l WHERE l.company=c.id)`)
    .bind(parent,company,now,now,now).first();
  if(!row)return null;
  const key='new:'+company;
  const obj=env.COMPANIES.get(env.COMPANIES.idFromName(key));
  const stamp=await obj.provision(company,row.id,row.username,row.name);
  // Both links must commit together, including on two concurrent first logins.
  try{
    await db.batch([
      db.prepare("INSERT INTO ec_tenants VALUES(?,?,?,'live')").bind(company,key,stamp),
      db.prepare("INSERT INTO ec_employees VALUES(?,?,1)").bind(company,row.id)
    ]);
  }catch(e){if(!/UNIQUE constraint/i.test(e.message))throw e}
  return access(db,parent,company);
}
async function business(req,env,grant){
  const stub=env.COMPANIES.get(env.COMPANIES.idFromName(grant.object_key));
  // Strip the session token and untrusted identity headers at the gateway.
  const headers=new Headers();
  for(const [key,value] of req.headers){
    if(['content-type','accept','if-match','if-none-match','idempotency-key'].includes(key)||key.startsWith('x-report-'))headers.set(key,value);
  }
  return stub.business(new Request(req,{headers}),grant.employee,grant.verified_digest,grant.account,digest(session(req)||''),grant.role==='company_admin');
}
async function dispatch(req,env) {
  const url=new URL(req.url),path=url.pathname,db=env.PLATFORM;
  const local=env.EC_LOCAL_TEST==='yes'&&url.hostname==='localhost';
  if(!local&&(env.EC_LIVE!=='yes'||url.protocol!=='https:'||url.hostname!==env.EC_HOST||!env.AUTH_LIMIT))return deny(503);
  if(path==='/api/health'&&req.method==='GET')return json({ok:true,app:'Easy Commercial',backend:'cloudflare',version:process.env.AM_BUILD_VERSION});
  if(Number(req.headers.get('content-length'))>8000000)return deny(413);
  const token=session(req);
  if(path.startsWith('/platform/')){
    const route=path.slice('/platform'.length);
    if(['/login','/register','/activate'].includes(route)){
      if(req.method!=='POST'||Number(req.headers.get('content-length'))>8192)return deny(400);
      if(!local&&!(await env.AUTH_LIMIT.limit({key:req.headers.get('cf-connecting-ip')||'unknown'})).success)return deny(429);
    }else if(!token)return deny(401);
    if(route==='/resume'&&(req.method!=='POST'||Number(req.headers.get('content-length'))>8192))return deny(400);
    if(route==='/open'){
      if(req.method!=='POST'||Number(req.headers.get('content-length'))>8192)return deny(400);
      const id=(await req.json().catch(()=>null))?.id;
      if(typeof id!=='string'||!id.trim()||id.length>120)return deny(400);
      const parent=digest(token),grant=await access(db,parent,id)||await provisionNew(env,parent,id);
      if(!grant)return deny();
      const result=await business(new Request(new URL('/api/cloud/session',url)),env,grant);
      if(!result.ok)return deny(result.status);
      const {user}=await result.json();
      const workspace=randomBytes(32).toString('hex');
      await db.prepare('INSERT INTO ec_workspaces VALUES(?,?,?,?)').bind(digest(workspace),parent,id,Date.now()).run();
      return json({company:id,name:grant.name,user:{...user,company_admin:grant.role==='company_admin',certificate_session:workspace}});
    }
    url.pathname=route;
    const auth=env.IDENTITY.get(env.IDENTITY.idFromName('ec-platform'));
    return auth.fetch(new Request(url,req));
  }
  if(!path.startsWith('/api/')||!token)return deny(401);
  const key=digest(token);
  if(req.method==='POST'&&path==='/api/auth/logout'){
    await db.prepare('DELETE FROM sessions WHERE digest=(SELECT parent FROM ec_workspaces WHERE digest=?)').bind(key).run();
    return json({ok:true});
  }
  const grant=await access(db,key);
  if(!grant)return deny(401);
  if(path==='/api/cloud/invitations')return invitations(req,env,grant);
  if(path==='/api/subscription/status'&&req.method==='GET'){
    return json({company_name:grant.name,can_use_app:true,has_access:true,status:grant.expires>Date.now()?'active':'grace',
      expires_at:new Date(grant.expires).toISOString(),plan_id:grant.plan,max_users:grant.seat_limit});
  }
  if(path==='/api/subscription/plans'&&req.method==='GET'){
    const {results}=await db.prepare('SELECT * FROM plans WHERE enabled=1 ORDER BY seats,id LIMIT 100').all();
    return json({plans:results});
  }
  return business(req,env,grant);
}
export default {async fetch(req,env){
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin&&!(env.EC_CLIENT_ORIGINS||'').split(',').includes(origin))return deny();
  let res;
  try{res=req.method==='OPTIONS'?new Response(null,{status:204}):await dispatch(req,env)}
  catch{res=json({error:'Please retry later'},503)}
  if(!origin)return res;
  const out=new Response(res.body,res);
  out.headers.set('Access-Control-Allow-Origin',origin);
  out.headers.set('Vary','Origin');
  out.headers.set('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, PATCH, OPTIONS');
  out.headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, If-Match, Idempotency-Key, X-Report-Page-Setup, X-Report-Native');
  out.headers.set('Access-Control-Expose-Headers','Content-Disposition, X-Project-Export, X-Report-Page-Setup, X-Certificate-Page-Count, X-Certificate-Detail-Pages, X-Certificate-Has-Cover');
  return out;
}};
