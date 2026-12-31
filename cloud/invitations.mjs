import {createHash,randomBytes} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const deny=()=>reply({error:'Company administrator required'},403);
const bad=()=>reply({error:'Check employee, email and available seats'},409);
export async function invitations(req,env,grant){
  if(grant.role!=='company_admin')return deny();
  const obj=env.COMPANIES.get(env.COMPANIES.idFromName(grant.object_key));
  const db=env.PLATFORM,company=grant.company;
  const get=(statement,...args)=>db.prepare(statement).bind(...args);
  const admin=await obj.members(grant.employee,grant.verified_digest);
  if(!admin)return deny();
  const members=await get("SELECT e.employee,m.enabled FROM ec_employees e JOIN memberships m USING(company,account) WHERE e.company=?",company).all();
  const active=members.results.filter(row=>row.enabled).length;
  const links=new Map(members.results.map(row=>[row.employee,row.enabled]));
  if(req.method==='GET'){
    const pending=await get('SELECT employee FROM ec_invitations WHERE company=? AND expires>?',company,Date.now()).all();
    const invited=new Set(pending.results.map(row=>row.employee));
    return reply({active,seats:grant.seat_limit,users:admin.map(row=>({...row,
      state:links.has(row.id)?links.get(row.id)?'linked':'disabled':invited.has(row.id)?'pending':'available'}))});
  }
  if(req.method!=='POST'||Number(req.headers.get('content-length'))>4096)return bad();
  const input=await req.json().catch(()=>null);
  const row=admin.find(u=>u.id===input?.employee);
  if(!row)return bad();
  if(input.action==='revoke'){
    const stmts=[get('DELETE FROM ec_invitations WHERE company=? AND employee=?',company,row.id),
      get("UPDATE memberships SET enabled=0 WHERE role='employee' AND company=? AND account=(SELECT account FROM ec_employees WHERE company=? AND employee=?)",company,company,row.id),
      get('DELETE FROM ec_workspaces WHERE company=? AND parent IN (SELECT s.digest FROM sessions s JOIN ec_employees e ON e.account=s.account WHERE e.company=? AND e.employee=?)',company,company,row.id)];
    await db.batch(stmts);
    return reply({ok:true});
  }
  if(input.action==='restore'){
    const q=await get("UPDATE memberships SET enabled=1 WHERE role='employee' AND company=? AND account=(SELECT account FROM ec_employees WHERE company=? AND employee=?) AND (SELECT count(*) FROM memberships WHERE company=? AND enabled=1) < (SELECT seat_limit FROM companies WHERE id=?)",company,company,row.id,company,company).run();
    return q.meta.changes?reply({ok:true}):bad();
  }
  if(input.action!=='invite'||links.has(row.id)||active>=grant.seat_limit)return bad();
  const address=String(input.email||'').normalize('NFKC').trim().toLowerCase();
  if(address.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))return bad();
  const challenge=randomBytes(32).toString('hex');
  const until=Date.now()+1800000;
  await get('INSERT INTO ec_invitations VALUES(?,?,?,?,?,?,?) ON CONFLICT(company,employee) DO UPDATE SET issuer=excluded.issuer,email=excluded.email,username=excluded.username,digest=excluded.digest,expires=excluded.expires',
    company,row.id,grant.account,address,row.username,hash(challenge),until).run();
  return reply({challenge,until});
}
export async function join({db,env,address,password,challenge,hashPassword,verify,id,now,signIn,requireValue}){
  const stmt=(s,...args)=>db.prepare(s).bind(...args);
  const check=ok=>requireValue(ok,403,'Check invitation and sign-in details');
  check(typeof password==='string'&&password.length>=15&&password.length<=256&&/^[a-f0-9]{64}$/.test(challenge));
  const token=hash(challenge);
  const invite=await stmt("SELECT i.*,e.employee AS operator,t.object_key,t.verified_digest FROM ec_invitations i JOIN ec_tenants t ON t.company=i.company AND t.state='live' JOIN ec_employees e ON e.account=i.issuer AND e.company=i.company JOIN memberships m ON m.account=i.issuer AND m.company=i.company AND m.enabled=1 AND m.role='company_admin' WHERE i.digest=? AND i.email=? AND i.expires>?",token,address,now).first();
  check(invite);
  const obj=env.COMPANIES.get(env.COMPANIES.idFromName(invite.object_key));
  const users=await obj.members(invite.operator,invite.verified_digest);
  check(users?.some(row=>row.id===invite.employee&&row.username===invite.username));
  const current=await stmt('SELECT * FROM accounts WHERE email=?',address).first();
  if(current)check(verify(password,current.credential));
  const account=current?.id||id(),company=invite.company;
  const writes=[];
  if(!current)writes.push(stmt('INSERT INTO accounts VALUES(?,?,?,?,?)',account,address,hashPassword(password),now,now));
  else writes.push(stmt('UPDATE accounts SET verified_at=COALESCE(verified_at,?) WHERE id=?',now,account));
  // A lost race, revoked code or full company gives a NULL username. Its
  // NOT NULL constraint rolls the whole batch back, including enrollment.
  writes.push(stmt("INSERT INTO memberships(account,company,username,role) VALUES(?,?,(SELECT i.username FROM ec_invitations i JOIN companies c ON c.id=i.company JOIN memberships m ON m.company=i.company AND m.account=i.issuer AND m.enabled=1 AND m.role='company_admin' WHERE i.digest=? AND i.expires>? AND c.state='active' AND (c.expires>? OR c.grace_until>?) AND c.seat_limit>(SELECT COUNT(*) FROM memberships WHERE company=i.company AND enabled=1)),'employee')",account,company,token,Date.now(),now,now),
    stmt("INSERT INTO ec_employees VALUES(?,?,?)",company,account,invite.employee),
    stmt('DELETE FROM ec_invitations WHERE digest=?',token));
  try{await db.batch(writes)}catch{check(false)}
  return signIn(account);
}
