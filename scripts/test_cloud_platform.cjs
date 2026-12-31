const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {pilot}=require('./cloud-pilot.cjs');
(async()=>{
 const ownerSecret=randomUUID(),password=randomUUID();
 const {mf,db}=await pilot(ownerSecret);
 try{
  async function api(route,body,token,status=200){
    const r=await mf.dispatchFetch('http://localhost/'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
    const data=await r.json();assert.equal(r.status,status,route+' '+data.error);return data;
  }
  const ownerEmail='yasserdyabhgad@gmail.com';
  const {token:owner}=await api('login',{email:ownerEmail,password:ownerSecret});
  const input={contact:'Test',company:'Pilot 1',username:'Tester',email:'tester@example.com',password};
  await api('register',{...input,email:ownerEmail},null,409);
  const {token:t}=await api('register',input);
  await api('register',{...input,email:'TESTER@EXAMPLE.COM',company:'Pilot 2',password:randomUUID()},null,409);
  await api('owner',null,t,403);
  await api('owner/decision',{action:'approve'},t,403);
  await api('owner',null,null,401);
  await api('companies',{company:'Pilot 2',username:'Tester',contact:'Test'},t);
  await api('companies',{company:'pilot  2',username:'Second',contact:'Test'},t,409);
  const user=await api('me',null,t);assert.equal(user.companies.length,2);assert.equal(user.owner,false);
  const company=user.companies.find(c=>c.name==='Pilot 1'),other=user.companies.find(c=>c.id!==company.id);
  await api('open',{id:company.id},t,403);
  const {id:plan}=await api('owner/plan',{name:'Pilot',seats:5,monthly_minor:15000,annual_minor:100000,currency:'EGP'},owner);
  const decision={action:'approve',id:company.id,revision:0,plan,cycle:'month',amount_minor:15000,receipt:'T1',expires:Date.now()+86400000,confirmed:true};
  await api('owner/decision',{...decision,confirmed:false},owner,400);
  await api('owner/decision',decision,owner);
  await api('owner/decision',decision,owner,409);
  await api('owner/decision',{...decision,id:other.id},owner,409);
  assert.equal((await api('open',{id:company.id},t)).role,'company_admin');
  await api('open',{id:other.id},t,403);
  const outsider=await api('register',{...input,email:'outsider@example.com',company:'Different'});
  await api('open',{id:company.id},outsider.token,403);
  const {token:t2}=await api('login',{company:'pilot 1',username:'TESTER',password});
  const {token:t3}=await api('login',{email:'Tester@EXAMPLE.COM',password});
  await api('owner/decision',{action:'suspend',id:company.id,revision:1},owner);
  await api('open',{id:company.id},t2,403);
  await api('owner/decision',{action:'resume',id:company.id,revision:2},owner);
  await api('open',{id:company.id},t3);
  await api('owner/decision',{...decision,action:'renew',receipt:'T2',revision:3,expires:Date.now()+3*86400000},owner);
  const snapshot=await api('owner',null,owner);
  assert.equal(snapshot.events.length,4);
  await db.prepare('UPDATE companies SET expires=0,grace_until=? WHERE id=?').bind(Date.now()+50000,company.id).run();
  assert.equal((await api('me',null,t2)).companies.find(c=>c.id===company.id).status,'grace');
  await db.prepare('UPDATE companies SET grace_until=0 WHERE id=?').bind(company.id).run();
  await api('open',{id:company.id},t2,403);
  await api('owner/page',{list:'companies'},t,403);
  await api('owner/page',{list:'unknown'},owner,400);
  const applicant=(await db.prepare('SELECT applicant FROM companies LIMIT 1').first()).applicant;
  await db.batch(Array.from({length:100},(_,n)=>db.prepare('INSERT INTO companies(id,name,lookup,applicant,contact,created_at) VALUES(?,?,?,?,?,?)')
    .bind('c'+n,'Test '+n,'test'+n,applicant,'Test',42)));
  const first=await api('owner',null,owner);
  assert.equal(first.companies.length,100);
  const tail=await api('owner/page',{list:'companies',before:first.next.companies},owner);
  assert.equal(tail.next,null);
  assert.equal(new Set([...first.companies,...tail.rows].map(c=>c.id)).size,103);
  await api('logout',{},t);
  await api('me',null,t,401);
  console.log('Local Worker + D1 passed: owner isolation, signup, both logins, one password, independent memberships, payment confirmation, replay rollback, suspension, renewal, grace, expiry and logout.');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
