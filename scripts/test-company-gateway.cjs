const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
module.exports=async(mf,head,base,ownerChallenge)=>{
  const db=await mf.getD1Database('PLATFORM');
  const stmt=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
  if(!await stmt("SELECT name FROM sqlite_master WHERE name='accounts'").first()){
    for(const file of ['platform','company-access']){
      const sql=fs.readFileSync('cloud/'+file+'.sql','utf8').split(';').filter(s=>s.trim());
      await db.batch(sql.map(s=>stmt(s)));
    }
  }
  await stmt(fs.readFileSync('cloud/device-sessions.sql','utf8').trim()).run();
  await db.batch(fs.readFileSync('cloud/invitations.sql','utf8').split(';').filter(s=>s.trim()).map(s=>stmt(s)));
  if(!await stmt("SELECT name FROM sqlite_master WHERE name='owner_enrollment'").first()){
    const registry=fs.readFileSync('cloud/registry.sql','utf8');
    const first=registry.slice(0,registry.indexOf('CREATE TRIGGER')).split(';').filter(s=>s.trim());
    await db.batch([...first.map(s=>stmt(s)),stmt(registry.slice(registry.indexOf('CREATE TRIGGER')))]);
  }
  async function request(path,status,token,body,extra={},verb){
    const res=await mf.dispatchFetch('http://localhost/trial/'+path,{method:verb||(body?'POST':'GET'),
      headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...extra},body:body?JSON.stringify(body):undefined});
    console.log('gateway',path,res.status);
    assert.equal(res.status,status);
    return res.json();
  }
  // Miniflare fixtures only. Reclaim the test link after an interrupted run.
  await stmt("DELETE FROM ec_workspaces").run();
  await stmt("DELETE FROM ec_tenants").run();
  if(!await stmt('SELECT 1 FROM owner_enrollment').first()){
    const ownerEmail='yasserdyabhgad@gmail.com';
    await stmt('INSERT INTO owner_enrollment(singleton,email) VALUES(1,?)',ownerEmail).run();
    if(process.argv.includes('--delta'))await stmt("INSERT INTO company_imports(lookup,binding,source_at,manifest_digest,status) VALUES('hgad','HGAD','trial',?,'verified')",base).run();
    const activation={email:ownerEmail,password:crypto.randomUUID(),challenge:ownerChallenge};
    await request('platform/activate',403,null,{...activation,challenge:'0'.repeat(64)});
    await request('platform/activate',403,null,{...activation,email:'other@example.invalid'});
    const {token:master}=await request('platform/activate',200,null,activation);
    await request('platform/activate',403,null,activation);
    await request('platform/owner',200,master);
    if(process.argv.includes('--delta')){
      const linked=(await request('platform/me',200,master)).companies[0];
      assert.equal(linked.name,'HGAD');
      assert.equal((await request('platform/open',200,master,{id:linked.id})).user.id,11);
      assert.equal((await stmt("SELECT status FROM company_imports WHERE lookup='hgad'").first()).status,'live');
      // The remaining negative tests deliberately bind a different test account.
      await stmt('DELETE FROM ec_workspaces').run();
      await stmt('DELETE FROM ec_tenants WHERE company=?',linked.id).run();
    }
    const plan=await request('platform/owner/plan',200,master,{name:'QA',seats:3,currency:'EGP',monthly_minor:1,annual_minor:10});
    const applicant=await request('platform/register',200,null,{company:crypto.randomUUID(),contact:'QA',email:crypto.randomUUID()+'@example.invalid',username:'tester',password:crypto.randomUUID()});
    const first=(await request('platform/me',200,applicant.token)).companies[0];
    await request('platform/open',403,applicant.token,{id:first.id});
    await request('platform/owner/decision',200,master,{id:first.id,revision:0,action:'approve',plan:plan.id,cycle:'month',confirmed:true,receipt:'qa1',amount_minor:1,expires:Date.now()+3600000});
    const opened=await request('platform/open',200,applicant.token,{id:first.id});
    const userKey=opened.user.certificate_session;
    assert.equal(opened.user.username,'tester');
    assert.equal(opened.user.id,1);
    assert.equal((await request('api/bootstrap',200,userKey)).summary.rows,0);
    assert.equal((await request('api/parties',200,userKey)).length,0);
    assert.equal((await request('api/users',200,userKey)).length,1);
    const employee=await request('api/users',201,userKey,{role:'user',username:'employee',display_name:'test member'});
    assert.equal(employee.role,'user');
    assert.equal(employee.pin_hash,undefined);
    await request('api/users/'+employee.id,200,userKey,{can_edit_terms:1},{},"PUT");
    await request('api/users/1',403,userKey,{role:'user'},{},"PUT");
    await request('platform/owner',403,applicant.token);
    await request('platform/open',200,applicant.token,{id:first.id});
    await request('platform/owner/decision',200,master,{id:first.id,revision:1,action:'suspend'});
    await request('api/bootstrap',401,userKey);
    await request('platform/logout',200,master,{});
    console.log('Owner activation, approval, clean company provisioning and revocation passed');
  }
  const name=crypto.randomUUID(),email=name+'@example.invalid',password=crypto.randomUUID(),username='qa';
  await request('api/bootstrap',401,null,null,{'x-test-user':'11'});
  await request('api/health',403,null,null,{Origin:'https://unknown.example'});
  const {token}=await request('platform/register',200,null,{email,username,company:name,contact:'Private trial',password});
  const {companies}=await request('platform/me',200,token);
  const id=companies[0].id;
  await request('platform/owner',403,token);
  await request('platform/open',403,token,{id});
  const {applicant}=await stmt('SELECT applicant FROM companies WHERE id=?',id).first();
  await db.batch([
    stmt('UPDATE accounts SET verified_at=? WHERE id=?',Date.now(),applicant),
    stmt("UPDATE companies SET state='active',seat_limit=2,expires=? WHERE id=?",Date.now()+60000,id),
    stmt('INSERT INTO ec_employees VALUES(?,?,?)',id,applicant,11),
    stmt("INSERT INTO ec_tenants VALUES(?,?,?,'staged')",id,'initial:HGAD:'+base,head)
  ]);
  await request('platform/open',403,token,{id});
  await stmt("UPDATE ec_tenants SET state='live',verified_digest=? WHERE company=?",'0'.repeat(64),id).run();
  await request('platform/open',503,token,{id});
  await stmt("UPDATE ec_tenants SET verified_digest=? WHERE company=?",head,id).run();
  await request('platform/open',403,token,{id:crypto.randomUUID()});
  const {user}=await request('platform/open',200,token,{id});
  assert.equal(user.id,11);
  const child=user.certificate_session;
  assert(child&&child!==token);
  await request('api/bootstrap',401,token);
  await request('api/bootstrap',200,child);
  await request('api/subscription/status',200,child);
  if(!process.argv.includes('--reuse')){
    const roster=await request('api/cloud/invitations',200,child);
    assert.equal(roster.active,1);
    const employee=roster.users[0].id;
    const staffMail=crypto.randomUUID()+'@example.invalid',staffPass=crypto.randomUUID();
    if(process.argv.includes('--ui'))
      await request('api/users/'+employee,200,child,{document_permissions:{payments:{view:true}}},{},'PUT');
    const invite={action:'invite',employee,email:staffMail};
    await request('api/cloud/invitations',409,child,{...invite,employee:11});
    const issued=await request('api/cloud/invitations',200,child,invite);
    const activation={challenge:issued.challenge,password:staffPass,email:staffMail,rememberDevice:true};
    await request('platform/activate',403,null,{...activation,email:'other@example.invalid'});
    await stmt('UPDATE companies SET seat_limit=1 WHERE id=?',id).run();
    await request('platform/activate',403,null,activation);
    assert.equal(await stmt('SELECT id FROM accounts WHERE email=?',staffMail).first(),null);
    await stmt('UPDATE companies SET seat_limit=2 WHERE id=?',id).run();
    const staff=await request('platform/activate',200,null,activation);
    await request('platform/activate',403,null,activation);
    const open=await request('platform/open',200,staff.token,{id});
    assert.equal(open.user.id,employee);
    assert.equal(open.user.role,'user');
    if(process.argv.includes('--ui'))await require('./test-cloud-desktop.cjs')(mf,staffMail,staffPass,true);
    await request('api/cloud/invitations',403,open.user.certificate_session);
    await request('api/cloud/invitations',200,child,{action:'revoke',employee});
    await request('api/bootstrap',401,open.user.certificate_session);
    await request('platform/open',403,staff.token,{id});
    await request('api/cloud/invitations',200,child,{action:'restore',employee});
    await request('api/bootstrap',401,open.user.certificate_session);
    await request('platform/open',200,staff.token,{id});
    const updated=crypto.randomUUID();
    await request('platform/password',200,staff.token,{current:staffPass,password:updated});
    assert.match(staff.device,/^[a-f0-9]{64}$/);
    await request('platform/resume',401,staff.device,{});
    await request('platform/me',401,staff.token);
    await request('platform/login',401,null,{email:staffMail,password:staffPass});
    await request('platform/login',200,null,{email:staffMail,password:updated});
    console.log('Employee link, seat cap, revocation and password rotation passed');
  }
  const hd=await request('api/project-operations/fabrication/hd/sessions',200,child,{op:'context'});
  assert.equal(hd.error,'not_linked');
  const prep=await request('api/project-operations/fabrication/hd/sessions',200,child,{op:'prepare'});
  assert.equal(prep.ok,true);
  await request('api/manager/admin',403,child);
  await request('api/parties',403,child,{requester_user_id:39});
  await stmt('UPDATE memberships SET enabled=0 WHERE company=?',id).run();
  await request('api/bootstrap',401,child);
  await stmt('UPDATE memberships SET enabled=1 WHERE company=?',id).run();
  await stmt("UPDATE companies SET state='suspended' WHERE id=?",id).run();
  await request('api/bootstrap',401,child);
  await stmt("UPDATE companies SET state='active',expires=1 WHERE id=?",id).run();
  await request('api/bootstrap',401,child);
  await stmt("UPDATE companies SET grace_until=? WHERE id=?",Date.now()+60000,id).run();
  await request('api/bootstrap',200,child);
  await request('api/auth/logout',200,child,{});
  await request('api/bootstrap',401,child);
  await request('platform/me',401,token);
  await stmt('UPDATE companies SET expires=?,grace_until=NULL WHERE id=?',Date.now()+600000,id).run();
  for(const input of [{email,password},{company:name,username,password}]){
    const login=await request('platform/login',200,null,input);
    await request('platform/open',200,login.token,{id});
    await request('platform/logout',200,login.token,{});
  }
  try{
    const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
    const windows=await request('platform/login',200,null,{email,password,rememberDevice:true});
    const android=await request('platform/login',200,null,{company:name,username,password,rememberDevice:true});
    assert.notEqual(windows.device,android.device);
    assert.notEqual(windows.token,windows.device);
    await request('platform/me',401,windows.device);
    await request('platform/resume',401,windows.token,{});
    await request('platform/resume',401,windows.device,{current:android.token});
    const work=await request('platform/open',200,windows.token,{id});
    await stmt('UPDATE sessions SET expires=1 WHERE digest=?',digest(windows.token)).run();
    await request('api/bootstrap',401,work.user.certificate_session);
    // An unrelated login must not clean up a sleeping but still enrolled device.
    const other=await request('platform/login',200,null,{email,password});
    assert.equal(other.device,undefined);
    await request('platform/logout',200,other.token,{});
    await request('platform/resume',200,windows.device,{current:windows.token});
    await request('api/bootstrap',200,work.user.certificate_session);
    await stmt('UPDATE sessions SET expires=1 WHERE digest=?',digest(windows.token)).run();
    const restored=await request('platform/resume',200,windows.device,{});
    assert.notEqual(restored.token,windows.token);
    await request('api/bootstrap',401,work.user.certificate_session);
    await request('platform/me',401,windows.token);
    await stmt("UPDATE companies SET state='suspended' WHERE id=?",id).run();
    await request('platform/open',403,restored.token,{id});
    await stmt("UPDATE companies SET state='active' WHERE id=?",id).run();
    const another=await request('platform/open',200,restored.token,{id});
    await request('api/auth/logout',200,another.user.certificate_session,{});
    await request('platform/resume',401,windows.device,{});
    const phone=await request('platform/resume',200,android.device,{});
    await request('platform/logout',200,phone.token,{});
    await request('platform/resume',401,android.device,{});
    const stale=await request('platform/login',200,null,{email,password,rememberDevice:true});
    await stmt('UPDATE ec_device_sessions SET expires=0 WHERE digest=?',digest(stale.device)).run();
    await request('platform/resume',401,stale.device,{});
    console.log('Device isolation, cold restore, expired access, suspension and both logout routes passed');
    if(process.argv.includes('--ui'))await require('./test-cloud-desktop.cjs')(mf,email,password);
    if(process.argv.includes('--ui')||process.argv.includes('--reopen'))await require('./test-cloud-reopen.cjs')(mf,email,password);
  }finally{await stmt('DELETE FROM ec_workspaces WHERE company=?',id).run();await stmt('DELETE FROM ec_tenants WHERE company=?',id).run()}
  console.log('Tenant gate verified');
};
