const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {transfer}=require('./update-transfer.cjs');
const {certificateSessionUser}=require('./certificate-access.cjs');
const {compareVersions}=require('../electron/versioning.cjs');
const cf=require('./cloudflare.cjs');
const defaults={channel:'stable',rollout:100,paused:false,interval:6,cache:false,notice:'',maintenance:'',mandatory:false,minimum:'',scheduled:'',testers:[]};
function policyOf(p={}){
  const iso=value=>value?new Date(value).toISOString():'';
  if(p.minimum&&!/^\d+\.\d+\.\d+$/.test(p.minimum))throw Error('Invalid minimum version');
  if(![1,3,6,12,24].includes(+p.interval)||![0,10,25,50,75,100].includes(+p.rollout)||!['stable','testing'].includes(p.channel))throw Error('Invalid rollout settings');
  return {channel:p.channel,rollout:+p.rollout,interval:+p.interval,cache:p.cache===true,paused:p.paused===true,
    notice:String(p.notice||'').trim().slice(0,400),maintenance:iso(p.maintenance),scheduled:iso(p.scheduled),
    mandatory:p.mandatory===true,minimum:p.minimum||'',testers:[...new Set((p.testers||[]).filter(s=>/^[a-zA-Z0-9-]{8,80}$/.test(s)))].slice(0,1000)};
}
function decision(p,id,installed){
  const group=crypto.createHash('sha256').update(id).digest().readUInt32BE()%100;
  const testing=p.testers.includes(id);
  return {...p,testers:undefined,channel:testing?'testing':p.channel,
    eligible:!p.paused&&(testing||group<p.rollout),
    mandatory:p.mandatory||!!(p.minimum&&compareVersions(installed,p.minimum)<0)};
}
function register(app,db,dir,version){
  const root=path.join(dir,'update-center');
  const read=(name,fallback)=>{
    if(db.cloudRuntime){
      const v=db.get("SELECT value FROM app_settings WHERE key=?",["cloud_updates:"+name]);
      return v ? JSON.parse(v.value) : fallback;
    }
    try{return JSON.parse(fs.readFileSync(path.join(root,name),'utf8'))}
    catch(e){if(e.code==='ENOENT')return fallback;throw e}
  };
  const save=(name,value)=>{
    if(db.cloudRuntime){
      db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",["cloud_updates:"+name,JSON.stringify(value)]);
      return;
    }
    fs.mkdirSync(root,{recursive:true});
    const f=path.join(root,name);fs.writeFileSync(f+'.tmp',JSON.stringify(value),{mode:0o600});fs.renameSync(f+'.tmp',f);
  };
  const policy=()=>policyOf({...defaults,...read('policy.json',{})});
  app.locals.ecPolicy=(id,installed)=>decision(policy(),id,installed);
  const pending=new Map(),tickets=new Map();
  const route=(method,uri,admin,fn)=>app[method]('/api/update/'+uri,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const user=certificateSessionUser(db,req);
    if(!user)return res.status(401).json({error:'Sign in again'});
    if(admin&&!['manager','admin'].includes(user.role))return res.status(403).json({error:'Administrator required'});
    try{res.json(await fn(req,user))}catch(e){res.status(400).json({error:e.message})}
  });
  route('get','fleet',true,()=>({policy:policy(),devices:Object.values(read('devices.json',{})).sort((a,b)=>b.time-a.time),history:read('audit.json',[]),serverVersion:version}));
  route('put','fleet',true,(req,user)=>{
    const p=policyOf(req.body);
    const before=policy();
    save('policy.json',p);
    save('audit.json',[{time:Date.now(),user:user.username,before,after:p},...read('audit.json',[])].slice(0,50));
    return p;
  });
  route('post','device',false,(req,user)=>{
    const {id,platform,installed,status,latest}=req.body;
    if(!/^[a-f0-9-]{16,64}$/i.test(id)||!['win32','android','web'].includes(platform)||!/^\d+\.\d+\.\d+$/.test(installed))throw Error('Invalid device');
    const devices=read('devices.json',{}),p=policy(),time=Date.now();
    devices[id]={id,platform,installed,user:user.username,time,status:String(status||'idle').slice(0,32),latest:String(latest||'').slice(0,16)};
    save('devices.json',Object.fromEntries(Object.entries(devices).filter(([,d])=>time-d.time<90*86400000).sort((a,b)=>b[1].time-a[1].time).slice(0,2000)));
    const result=decision(p,id,installed);
    if(db.cloudRuntime)result.cache=false;
    if(result.cache&&result.eligible){
      for(const [k,t] of tickets)if(t.expires<time||t.id===id)tickets.delete(k);
      const key=crypto.randomBytes(20).toString('hex');
      tickets.set(key,{id,platform,track:req.body.androidTrack==="legacy"?"legacy":"android",channel:result.channel,expires:time+15*60000});
      result.cachePath='/api/update/cache/'+key+'/';
    }
    return {...result,serverVersion:version,online:Object.values(devices).filter(d=>time-d.time<150000&&d.id!==id).length};
  });
  app.get('/api/update/cache/:key/:name',async(req,res)=>{
    const t=tickets.get(req.params.key);
    try{
      if(!t||t.expires<Date.now()||!policy().cache)return res.sendStatus(404);
      const info=await cf.latest(t.platform,'0.0.0',0,compareVersions,t.channel,t.track);
      if(req.params.name!==info.assetName||!Number.isSafeInteger(info.size)||info.size>600*1024*1024)return res.sendStatus(404);
      const name=info.assetName,file=path.join(root,'cache',name);
      if(!pending.has(name))pending.set(name,transfer({url:info.downloadUrl,file,sha256:info.sha256,sha512:info.sha512,size:info.size}).finally(()=>pending.delete(name)));
      await pending.get(name);
      res.sendFile(file,{dotfiles:'deny',cacheControl:false});
    }catch{if(!res.headersSent)res.sendStatus(503)}
  });
}
module.exports={register,defaults,decision,policyOf};
