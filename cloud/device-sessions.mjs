import {createHash,randomBytes} from 'node:crypto';

const hash=value=>createHash('sha256').update(value).digest('hex');
const ticket=()=>randomBytes(32).toString('hex');
const lifetime=8*60*60*1000;
const idleLimit=90*24*60*60*1000;
const rejected=()=>{throw Object.assign(new Error('Sign in again'),{status:401})};

// Device credentials are accepted exclusively by the renewal endpoint.
// Their parents are normal, short-lived account sessions. Revoking a parent
// (including password changes) removes the device and its workspaces together.
export async function createSession(db,account,remember,now){
  const token=ticket(),parent=hash(token);
  const batch=[
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(parent,account,now+lifetime)
  ];
  const device=remember?ticket():null;
  if(device)batch.push(db.prepare('INSERT INTO ec_device_sessions(digest,parent,expires) VALUES(?,?,?)')
    .bind(hash(device),parent,now+idleLimit));
  // Do not reap an expired access token while its device can still resume it.
  batch.push(db.prepare('DELETE FROM sessions WHERE digest IN (SELECT s.digest FROM sessions s LEFT JOIN ec_device_sessions d ON d.parent=s.digest WHERE s.expires<=? AND (d.expires IS NULL OR d.expires<=?) LIMIT 50)').bind(now,now));
  await db.batch(batch);
  return device?{token,device}:{token};
}

export async function resumeSession(db,device,current,now){
  if(!device)rejected();
  const key=hash(device),expires=now+lifetime;
  if(current!==undefined){
    // A running workspace keeps its access token, even when resuming from sleep.
    if(typeof current!=='string'||!/^[a-f0-9]{64}$/.test(current))rejected();
    const parent=hash(current);
    const [renewed]=await db.batch([
      db.prepare('UPDATE sessions SET expires=? WHERE digest=? AND EXISTS (SELECT 1 FROM ec_device_sessions WHERE digest=? AND parent=? AND expires>?)').bind(expires,parent,key,parent,now),
      db.prepare('UPDATE ec_device_sessions SET expires=? WHERE digest=? AND parent=? AND expires>?').bind(now+idleLimit,key,parent,now)
    ]);
    if(!renewed.meta.changes)rejected();
    return {token:current};
  }
  // A fresh process gets a fresh account token. These writes form one batch.
  // The conditional INSERT prevents re-creating a revoked session during logout.
  const token=ticket(),next=hash(token);
  const old=await db.prepare('SELECT parent FROM ec_device_sessions WHERE digest=? AND expires>?').bind(key,now).first();
  if(!old)rejected();
  const [created]=await db.batch([
    db.prepare('INSERT INTO sessions(digest,account,expires) SELECT ?,s.account,? FROM ec_device_sessions d JOIN sessions s ON s.digest=d.parent WHERE d.digest=? AND d.parent=? AND d.expires>?').bind(next,expires,key,old.parent,now),
    db.prepare('UPDATE ec_device_sessions SET parent=?,expires=? WHERE digest=? AND parent=? AND expires>?').bind(next,now+idleLimit,key,old.parent,now),
    db.prepare('DELETE FROM sessions WHERE digest=? AND EXISTS(SELECT 1 FROM ec_device_sessions WHERE digest=? AND parent=?)').bind(old.parent,key,next)
  ]);
  if(!created.meta.changes)rejected();
  return {token};
}
