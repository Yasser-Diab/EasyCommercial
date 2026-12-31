const {createHash,randomBytes,createHmac,timingSafeEqual}=require('node:crypto');
const {encode,parse,fail,isAdmin,str}=require('../certificate-access.cjs');
const core=require('../project-operations/core.cjs');
const secret=randomBytes(32);
const codeKey=value=>String(value||'').normalize('NFKC').toUpperCase().replace(/[\s._-]/g,'');
const profileKey=(system,code)=>String(system||'').trim().toUpperCase()+'|'+codeKey(code);
function initialize(db){db.exec(`CREATE TABLE IF NOT EXISTS ops_fabrication_profile_deletions(
 profile_key TEXT PRIMARY KEY,system TEXT NOT NULL,code TEXT NOT NULL,snapshot TEXT NOT NULL,
 reason TEXT NOT NULL,deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);}
const deletedKeys=db=>new Set(db.all('SELECT profile_key FROM ops_fabrication_profile_deletions').map(r=>r.profile_key));
function manager(user){if(!isAdmin(user))fail(403,'Only active managers and admins may delete profiles');}
const fingerprint=p=>createHash('sha256').update(encode(p)).digest('hex');
function impact(db,profile){
 const matches=row=>[profile.system,...(profile.compatible_systems||[])].some(s=>String(row.system||'').toUpperCase()===s.toUpperCase())&&
  ['frame','leaf','bar','blade','screenProfile','subframe','middle'].some(k=>codeKey(row[k])===codeKey(profile.code));
 const drafts=db.all('SELECT order_id,data FROM ops_fabrication_jobs UNION ALL SELECT order_id,data FROM ops_standalone_fabrication_jobs').filter(r=>parse(r.data,{}).rows?.some(matches)).map(r=>r.order_id);
 const issued=db.all('SELECT order_id,data FROM ops_fabrication_revisions UNION ALL SELECT order_id,data FROM ops_standalone_fabrication_revisions').filter(r=>parse(r.data,{}).rows?.some(matches));
 const rules=db.all('SELECT data FROM ops_fabrication_rules').filter(r=>{const d=parse(r.data,{});return String(d.system||'').toUpperCase()===profile.system.toUpperCase()&&d.recipe?.items?.some(p=>p[0]==='Profile'&&codeKey(p[2])===codeKey(profile.code));});
 return {draft_orders:drafts.length,issued_revisions:issued.length,calculation_rules:rules.length};
}
function review(db,user,profile){
 manager(user);
 const key=profileKey(profile.system,profile.code);
 if(deletedKeys(db).has(key))fail(409,'This profile was already removed');
 const payload=Buffer.from(encode({user:user.id,key,fingerprint:fingerprint(profile),expires:Date.now()+5*60*1000})).toString('base64url');
 const signature=createHmac('sha256',secret).update(payload).digest('base64url');
 return {profile,impact:impact(db,profile),confirmation_token:payload+'.'+signature,expires_in_seconds:300};
}
function remove(db,user,profile,body){return db.transaction(()=>{
 manager(user);
 const [payload,signature,...rest]=str(body.confirmation_token,4000).split('.');
 if(!payload||!signature||rest.length)fail(400,'Review the profile before confirming deletion');
 const expected=createHmac('sha256',secret).update(payload).digest();
 const actual=Buffer.from(signature,'base64url');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))fail(400,'The deletion confirmation is invalid');
 let token;try{token=JSON.parse(Buffer.from(payload,'base64url').toString());}catch{fail(400,'The deletion confirmation is invalid');}
 const key=profileKey(profile.system,profile.code);
 if(token.user!==user.id||token.key!==key||token.expires<Date.now())fail(409,'The deletion review expired. Review this profile again');
 if(token.fingerprint!==fingerprint(profile))fail(409,'The profile changed. Review it again before deleting');
 if(codeKey(body.confirmation_code)!==codeKey(profile.code)||str(body.confirmation_system,200)!==profile.system||body.acknowledged!==true)
  fail(400,'Type the profile code and system, and acknowledge the effect on future orders');
 const reason=str(body.reason,1000);if(reason.length<10)fail(400,'Enter a deletion reason of at least 10 characters');
 if(deletedKeys(db).has(key))fail(409,'This profile was already removed');
 const snapshot={profile,impact:impact(db,profile)};
 db.run('INSERT INTO ops_fabrication_profile_deletions(profile_key,system,code,snapshot,reason,deleted_by) VALUES(?,?,?,?,?,?)',[key,profile.system,profile.code,encode(snapshot),reason,user.id]);
 core.record(db,user,null,'fabrication_profile_deleted',null,{system:profile.system,code:profile.code,reason,impact:snapshot.impact});
 return {deleted:true,system:profile.system,code:profile.code,impact:snapshot.impact};
});}
module.exports={initialize,deletedKeys,profileKey,codeKey,review,remove};
