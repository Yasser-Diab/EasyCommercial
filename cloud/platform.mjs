// Local pilot entry and internal subscription handler. Only the gateway may call the latter.
import {randomBytes, createHash, scryptSync, timingSafeEqual} from 'node:crypto';
import {join} from './invitations.mjs';
import {createSession,resumeSession} from './device-sessions.mjs';
import {Buffer} from 'node:buffer';

const ownerMail='yasserdyabhgad@gmail.com';
const id=()=>crypto.randomUUID();
const normalized=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const digest=s=>createHash('sha256').update(s).digest('hex');
const key=(password,salt)=>scryptSync(password,salt,32,{N:16384,r:8,p:5,maxmem:32*1024*1024});
function hash(password) {
  const salt=randomBytes(16).toString('hex');
  return salt+':'+key(password,salt).toString('hex');
}
function verify(password,credential) {
  const [salt,expected]=credential.split(':');
  return timingSafeEqual(key(password,salt),Buffer.from(expected,'hex'));
}
function requireValue(ok,status,message) { if(!ok) throw Object.assign(new Error(message),{status}); }
function field(value,max=120) {
  requireValue(typeof value==='string' && value.trim() && value.length<=max,400,'Missing or invalid field');
  return value.trim();
}
function minor(n) {
  requireValue(Number.isSafeInteger(n)&&n>=0&&n<=1e12,400,'Use whole minor currency units');
  return n;
}
function email(s) {
  const value=normalized(field(s,254));
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),400,'Invalid email');
  return value;
}
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
function publicCompany(c,now) {
  const status=c.state!=='active'?c.state:c.expires>now?'active':c.grace_until>now?'grace':'expired';
  return {...c,status,allowed:status==='active'||status==='grace'};
}
async function handle(request,env,internal=false) {
  const url=new URL(request.url);
  requireValue(internal || (env.EC_LOCAL_PILOT==='yes' && ['127.0.0.1','localhost'].includes(url.hostname)),403,'Local pilot only');
  const db=env.PLATFORM;
  const stmt=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
  const first=(sql,...args)=>stmt(sql,...args).first();
  const all=async(sql,...args)=>(await stmt(sql,...args).all()).results;
  const now=Date.now();
  const path=request.method+' '+url.pathname;
  let input={};
  if(request.method==='POST') {
    requireValue(request.headers.get('content-type')?.startsWith('application/json'),415,'Expected JSON');
    const raw=await request.text();
    requireValue(raw.length<=8192,413,'Request too large');
    try {input=JSON.parse(raw)}catch{requireValue(false,400,'Invalid JSON')}
    requireValue(input && typeof input==='object',400,'Expected an object');
  }
  const token=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(internal&&path==='POST /resume'){
    return json(await resumeSession(db,token,input.current,now));
  }
  async function signIn(account) {
    if(internal)return json(await createSession(db,account,input.rememberDevice===true,now));
    await stmt('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions WHERE expires<=? LIMIT 50)',now).run();
    const token=randomBytes(32).toString('hex');
    await stmt('INSERT INTO sessions VALUES(?,?,?)',digest(token),account,now+8*3600000).run();
    return json({token});
  }
  function requestCompany(account) {
    const company=id(),name=field(input.company),username=normalized(field(input.username,70));
    return [
      stmt('INSERT INTO companies(id,name,lookup,applicant,contact,created_at) VALUES(?,?,?,?,?,?)',company,name,normalized(name),account,field(input.contact),now),
      stmt('INSERT INTO memberships(account,company,username,role) VALUES(?,?,?,?)',account,company,username,'company_admin')
    ];
  }
  if(internal&&path==='POST /activate') {
    // A verified, out-of-band one-time challenge. The digest is kept in a
    // Worker secret and is never returned to the client or included in source.
    const address=email(input.email);
    const until=Number(env.OWNER_ACTIVATION_UNTIL);
    const challenge=String(input.challenge||'').trim();
    if(address!==ownerMail)return join({db,env,address,password:input.password,challenge,hashPassword:hash,verify,id,now,signIn,requireValue});
    const proof=String(env.OWNER_ACTIVATION_DIGEST||'');
    requireValue(address===ownerMail&&Number.isSafeInteger(until)&&until>now&&until-now<=1800000&&
      /^[a-f0-9]{64}$/.test(challenge)&&/^[a-f0-9]{64}$/.test(proof)&&
      timingSafeEqual(Buffer.from(digest(challenge)),Buffer.from(proof)),403,'Activation unavailable');
    requireValue(typeof input.password==='string'&&input.password.length>=15&&input.password.length<=256,400,'Use 15 to 256 characters');
    requireValue(await first('SELECT 1 AS ok FROM owner_enrollment WHERE singleton=1 AND email=? AND verified_account IS NULL',address),403,'Activation unavailable');
    const account=id();
    // No existing account can be promoted, and concurrent attempts cannot
    // replace the first verified account or reset its password.
    const enroll=[
      stmt('INSERT INTO accounts SELECT ?,email,?,?,? FROM owner_enrollment WHERE singleton=1 AND email=? AND verified_account IS NULL',account,hash(input.password),now,now,address),
      stmt('UPDATE owner_enrollment SET verified_account=?,verified_at=? WHERE singleton=1 AND email=? AND verified_account IS NULL AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND email=?)',account,now,address,account,address)
    ];
    if(env.IMPORT_VERIFIED_HEAD){
      // No registration path can select the HGAD store or employee. Bind
      // the reviewed manager once, atomically with redemption of the challenge.
      const objectKey='initial:HGAD:'+env.SNAPSHOT_SHA,head=env.IMPORT_VERIFIED_HEAD;
      const store=env.COMPANIES.get(env.COMPANIES.idFromName(objectKey));
      const manager=await store.migrationOwner(head);
      requireValue(normalized(manager)==='yasser'&&await first("SELECT 1 ok FROM company_imports WHERE lookup='hgad' AND binding='HGAD' AND status='verified' AND linked_company IS NULL"),403,'Activation unavailable');
      const company=id();
      enroll.push(
        stmt("UPDATE company_imports SET status='retired' WHERE lookup='hgad' AND status='verified' AND linked_company IS NULL"),
        stmt("INSERT INTO companies(id,name,lookup,applicant,contact,state,expires,grace_until,seat_limit,created_at) VALUES(?,'HGAD','hgad',?,?,'active',253402214400000,253402214400000,100000,?)",company,account,address,now),
        stmt("INSERT INTO memberships(company,account,username,role) VALUES(?,?,?,'company_admin')",company,account,normalized(manager)),
        stmt("INSERT INTO ec_employees VALUES(?,?,11)",company,account),
        stmt("INSERT INTO ec_tenants VALUES(?,?,?,'live')",company,objectKey,head),
        stmt("UPDATE company_imports SET status='live',linked_company=?,manifest_digest=?,source_at=? WHERE lookup='hgad' AND status='retired'",company,head,env.IMPORT_SNAPSHOT_AT)
      );
    }
    await db.batch(enroll);
    requireValue(await first('SELECT 1 AS ok FROM owner_enrollment WHERE singleton=1 AND verified_account=? AND email=?',account,address),403,'Activation unavailable');
    return signIn(account);
  }
  if(path==='POST /register') {
    const address=email(input.email),password=input.password;
    requireValue(typeof password==='string' && password.length>=15 && password.length<=256,400,'Use 15 to 256 characters');
    requireValue(address!==ownerMail,409,'Sign in to your existing account');
    const account=id();
    await db.batch([stmt('INSERT INTO accounts(id,email,credential,created_at) VALUES(?,?,?,?)',account,address,hash(password),now),...requestCompany(account)]);
    return signIn(account);
  }
  if(path==='POST /login') {
    const account=input.company ?
      await first('SELECT a.id,a.credential FROM companies c JOIN memberships m ON m.company=c.id JOIN accounts a ON a.id=m.account WHERE c.lookup=? AND m.username=? AND m.enabled=1',normalized(input.company),normalized(input.username)) :
      await first('SELECT id,credential FROM accounts WHERE email=?',email(input.email));
    requireValue(typeof input.password==='string'&&input.password.length<=256&&account&&verify(input.password,account.credential),401,'Check sign-in details');
    return signIn(account.id);
  }
  const account=token&&await first('SELECT a.id,a.email,a.verified_at FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.digest=? AND s.expires>?',digest(token),now);
  requireValue(account,401,'Sign in first');
  const owner=!!(account.verified_at&&account.email===ownerMail&&(internal?
    await first('SELECT 1 AS approved FROM owner_enrollment WHERE singleton=1 AND verified_at IS NOT NULL AND verified_account=? AND email=?',account.id,ownerMail):
    env.OWNER_ID&&account.id===env.OWNER_ID));
  if(internal&&path==='POST /password'){
    const pass=input.password;
    const row=await first('SELECT credential FROM accounts WHERE id=?',account.id);
    requireValue(typeof pass==='string'&&pass.length>=15&&pass.length<=256&&typeof input.current==='string'&&input.current.length<=256&&verify(input.current,row.credential),403,'Check current password and use at least 15 characters');
    await db.batch([stmt('UPDATE accounts SET credential=? WHERE id=? AND credential=?',hash(pass),account.id,row.credential),
      stmt('DELETE FROM sessions WHERE account=?',account.id)]);
    return json({ok:true});
  }
  if(path==='POST /logout') {
    await stmt('DELETE FROM sessions WHERE digest=?',digest(token)).run();
    return json({ok:true});
  }
  if(path==='POST /companies') {
    await db.batch(requestCompany(account.id));
    return json({ok:true});
  }
  if(path==='GET /me') {
    const companies=await all('SELECT c.id,c.name,c.state,c.expires,c.grace_until,c.plan,c.cycle,c.seat_limit,m.username,m.role FROM memberships m JOIN companies c ON c.id=m.company WHERE m.account=? AND m.enabled=1 ORDER BY c.created_at DESC',account.id);
    return json({email:account.email,owner,companies:companies.map(c=>publicCompany(c,now))});
  }
  if(path==='POST /open') {
    const membership=await first('SELECT c.id,c.name,c.state,c.expires,c.grace_until,m.role,m.permissions FROM memberships m JOIN companies c ON c.id=m.company WHERE m.account=? AND m.company=? AND m.enabled=1',account.id,field(input.id));
    requireValue(account.verified_at && membership && publicCompany(membership,now).allowed,403,'Company unavailable');
    return json({company:membership.id,name:membership.name,role:membership.role,permissions:JSON.parse(membership.permissions)});
  }
  requireValue(owner,403,'Owner access required');
  async function ownerPage(list,before) {
    const isEvent=list==='events';
    requireValue(isEvent||list==='companies',400,'Choose companies or events');
    const args=[];
    const time=isEvent?'e.at':'c.created_at',key=isEvent?'e.id':'c.id';
    const source=isEvent?'e.*,c.name company_name FROM subscription_events e JOIN companies c ON c.id=e.company':
      'c.*,a.email FROM companies c JOIN accounts a ON a.id=c.applicant';
    if(before){
      requireValue(Number.isSafeInteger(before.at),400,'Check page cursor');
      args.push(before.at,field(before.id));
    }
    const page=await all('SELECT '+source+(before?' WHERE ('+time+','+key+') < (?,?)':'')+
      ' ORDER BY '+time+' DESC,'+key+' DESC LIMIT 101',...args);
    const more=page.length>100;
    if(more)page.pop();
    const tail=page.at(-1);
    return {rows:isEvent?page:page.map(c=>publicCompany(c,now)),next:more?{at:isEvent?tail.at:tail.created_at,id:tail.id}:null};
  }
  if(path==='POST /owner/page')return json(await ownerPage(input.list,input.before));
  if(path==='GET /owner') {
    const [companies,plans,events]=await Promise.all([
      ownerPage('companies'),all('SELECT * FROM plans ORDER BY name'),ownerPage('events')
    ]);
    return json({companies:companies.rows,plans,events:events.rows,next:{companies:companies.next,events:events.next}});
  }
  if(path==='POST /owner/plan') {
    requireValue(Number.isSafeInteger(input.seats)&&input.seats>0&&input.seats<=100000&&/^[A-Z]{3}$/.test(input.currency),400,'Check seats and currency');
    const plan=input.id?field(input.id):id();
    await stmt('INSERT INTO plans VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,seats=excluded.seats,currency=excluded.currency,monthly_minor=excluded.monthly_minor,annual_minor=excluded.annual_minor,enabled=excluded.enabled',
      plan,field(input.name),input.seats,input.currency,minor(input.monthly_minor),minor(input.annual_minor),input.enabled===false?0:1).run();
    return json({id:plan});
  }
  if(path==='POST /owner/decision') {
    const c=await first('SELECT * FROM companies WHERE id=?',field(input.id));
    requireValue(c&&c.revision===input.revision,409,'Reload this application');
    const action=input.action;
    const allowed={pending:['approve','decline'],declined:['approve'],active:['renew','suspend'],suspended:['resume','renew']};
    requireValue(allowed[c.state].includes(action),409,'Invalid status change');
    let state=({suspend:'suspended',decline:'declined'})[action]||'active';
    let {plan,cycle,expires,grace_until,seat_limit}=c;
    let receipt=null,amount=null,terms={state};
    const writes=[];
    if(action==='approve'||action==='renew') {
      const selected=await first('SELECT * FROM plans WHERE id=? AND enabled=1',field(input.plan));
      requireValue(selected&&['month','year'].includes(input.cycle),400,'Select a current plan');
      requireValue(input.confirmed===true,400,'Confirm contact and payment first');
      expires=input.expires;
      grace_until=input.grace_until??expires;
      requireValue(Number.isSafeInteger(expires)&&expires>Math.max(now,c.expires||0)&&Number.isSafeInteger(grace_until)&&grace_until>=expires&&grace_until<=8640000000000000,400,'Check paid-through and grace dates');
      const n=await first('SELECT count(*) n FROM memberships WHERE company=? AND enabled=1',c.id);
      requireValue(selected.seats>=n.n,409,'Plan has too few seats');
      plan=selected.id; cycle=input.cycle; seat_limit=selected.seats;
      receipt=field(input.receipt);amount=minor(input.amount_minor);
      terms={state,plan:selected,cycle,expires,grace_until};
      writes.push(stmt('UPDATE accounts SET verified_at=COALESCE(verified_at,?) WHERE id=?',now,c.applicant));
    }
    // Unique company revision and receipt roll back the whole batch on replay.
    writes.push(stmt('INSERT INTO subscription_events VALUES(?,?,?,?,?,?,?,?,?)',id(),c.id,c.revision+1,account.id,action,now,JSON.stringify(terms),amount,receipt));
    writes.push(stmt('UPDATE companies SET revision=revision+1,state=?,plan=?,cycle=?,expires=?,grace_until=?,seat_limit=? WHERE id=? AND revision=?',state,plan,cycle,expires,grace_until,seat_limit,c.id,c.revision));
    await db.batch(writes);
    return json({ok:true});
  }
  return json({error:'Unknown route'},404);
}
export async function platformRequest(request,env,internal=false) {
  try {return await handle(request,env,internal)}
  catch(error) {
    if(error.status) return json({error:error.message},error.status);
    if(/UNIQUE constraint/i.test(error.message))return json({error:'Already registered or recorded. Sign in or refresh.'},409);
    return json({error:'Could not complete request'},500);
  }
}
export default {fetch:(request,env)=>platformRequest(request,env)};
