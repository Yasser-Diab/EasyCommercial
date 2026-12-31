// Secrets are injected by the service operator. Snapshot imports never include
// Windows credentials or select a signing identity by a numeric project alone.
import crypto from 'node:crypto';
import {Buffer} from 'node:buffer';
import wire from '../server/integrations/hendasa/transport.cjs';
import {exchange} from '../server/integrations/hendasa/index.cjs';

export function sessionsStore(db,tenant,key){
  const secret=Buffer.from(key,'base64');
  if(secret.length!==32)throw Error('session_storage');
  db.exec('CREATE TABLE IF NOT EXISTS ec_hd_session(id TEXT PRIMARY KEY, encrypted BLOB NOT NULL)');
  const context=id=>Buffer.from(JSON.stringify(['hd-session',tenant,id]));
  return {
    async read(id){
      const value=db.get('SELECT encrypted FROM ec_hd_session WHERE id=?',[id])?.encrypted;
      if(!value)return null;
      const decipher=crypto.createDecipheriv('aes-256-gcm',secret,value.subarray(0,12));
      decipher.setAAD(context(id));
      decipher.setAuthTag(value.subarray(12,28));
      return JSON.parse(Buffer.concat([decipher.update(value.subarray(28)),decipher.final()]).toString());
    },
    async save(id,item){
      const nonce=crypto.randomBytes(12);
      const cipher=crypto.createCipheriv('aes-256-gcm',secret,nonce);
      cipher.setAAD(context(id));
      const ciphertext=Buffer.concat([cipher.update(JSON.stringify(item)),cipher.final()]);
      db.run('INSERT OR REPLACE INTO ec_hd_session VALUES(?,?)',[id,Buffer.concat([nonce,cipher.getAuthTag(),ciphertext])]);
    },
    async remove(id){db.run('DELETE FROM ec_hd_session WHERE id=?',[id])}
  };
}
export function connect(company){
  const {env,db,ctx}=company;
  const tenant=ctx.id.toString();
  if(env.HD_SESSION_KEY)db.hdStore=sessionsStore(db,tenant,env.HD_SESSION_KEY);
  if(!env.HD_PROJECT_BINDING||!env.HD_BRIDGE_KEY)return;
  const cfg=JSON.parse(env.HD_PROJECT_BINDING);
  const bound=cfg.tenant==='initial:HGAD:'+env.SNAPSHOT_SHA
    ?env.COMPANIES.idFromName(cfg.tenant).toString():cfg.tenant;
  if(bound!==tenant||cfg.target!==wire.target)return;
  const key=crypto.createPrivateKey({key:Buffer.from(env.HD_BRIDGE_KEY,'base64'),format:'der',type:'pkcs8'});
  const id='ec-'+wire.hash(crypto.createPublicKey(key).export({format:'jwk'}).x).slice(0,16);
  const matches=(project,origin)=>{
    const row=db.get('SELECT code,name,customer_id FROM cert_projects WHERE id=?',[project]);
    return !!row&&origin===id&&cfg.origin===id&&cfg.project===Number(project)&&cfg.customerId===row.customer_id&&cfg.code===row.code&&cfg.name===row.name;
  };
  const send=(p,route,body)=>{
    if(!matches(p,id)||!route.startsWith('/v1/'))throw Error('Not enrolled');
    return wire.request(p,route,body,{key,id});
  };
  db.hd={matches,send,id,project:cfg.project};
}
export async function exchangeOnce(company){
  if(!company.db?.hd||company.env.EC_LIVE!=='yes'||company.env.HD_SYNC!=='yes')return;
  const {db,ctx,env}=company;
  const current=db.get('SELECT * FROM hd_projects WHERE project=? AND enabled=1',[db.hd.project]);
  if(!current||!db.hd.matches(current.project,current.origin))return;
  await ctx.storage.setAlarm(Date.now()+900000);
  const gate=await env.PLATFORM.prepare("SELECT 1 AS ok FROM ec_tenants t JOIN companies c ON t.company=c.id WHERE t.object_key=? AND t.state='live' AND c.state='active' AND (c.expires>? OR c.grace_until>?)").bind('initial:HGAD:'+env.SNAPSHOT_SHA,Date.now(),Date.now()).first();
  if(!gate)return;
  try{
    let requests=0;
    await exchange(db,current,(p,path,body)=>{
      if(++requests>40)throw Error('More batches pending');
      return db.hd.send(p,path,body);
    });
    db.run('UPDATE hd_projects SET last_success=CURRENT_TIMESTAMP,error=NULL,attempts=0,due=0 WHERE project=? AND enabled=1',[current.project]);
    await ctx.storage.setAlarm(Date.now()+300000);
  }catch(err){
    const delay=Math.min(1800000,60000*2**Math.min(current.attempts,6));
    const message=/^HD HTTP \d+( [a-z_]+)?$/.test(err.message)?err.message:'HD synchronization pending';
    db.run('UPDATE hd_projects SET error=?,attempts=attempts+1,due=? WHERE project=?',[message,Date.now()+delay,current.project]);
    await ctx.storage.setAlarm(Date.now()+delay);
  }
}
