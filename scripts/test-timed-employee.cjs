// Same workflow capabilities as the manager, with an ordinary employee's time limits.
const {randomUUID,createHash}=require('node:crypto');
const {CAPABILITIES}=require('../server/certificate-access.cjs');
module.exports=async(db,api)=>{
  const username='time-check-'+randomUUID(),password=randomUUID();
  const id=db.run("INSERT INTO users(username,display_name,role,pin_hash) VALUES(?,?,'user',?)",
    [username,'Timed employee',createHash('sha256').update(password).digest('hex')]).lastInsertRowid;
  db.run('INSERT INTO cert_access(user_id,grants_json,all_projects) VALUES(?,?,1)',[id,JSON.stringify(CAPABILITIES)]);
  const session=(await api('/auth/login','POST',{username,password})).user.certificate_session;
  return (path,method,body,status=200)=>api(path,method,body,status,session);
};
