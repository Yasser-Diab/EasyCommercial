'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const run = require('node:util').promisify(execFile);
const target = 'https://vwhxruzgbeondjpoujjp.supabase.co/functions/v1/ec-bridge';
const hash = input => crypto.createHash('sha256').update(input).digest('hex');
const file = path.join(process.env.LOCALAPPDATA || '.', 'EasyCommercial','Hendasa','ec-bridge-01.dpapi');
const available = () => process.platform === 'win32' && fs.existsSync(file);
let cached;
async function identity(){
  if (cached) return cached;
  if (!available()) throw Error('EC signing key unavailable on this server');
  const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([IO.File]::ReadAllText($env:EC_HD_FILE));[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
  const {stdout} = await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
    {env:{...process.env,EC_HD_FILE:file},windowsHide:true,timeout:10000});
  const key = crypto.createPrivateKey({key:Buffer.from(stdout.trim(),'base64'),format:'der',type:'pkcs8'});
  const x = crypto.createPublicKey(key).export({format:'jwk'}).x;
  cached = {key, x, id:'ec-'+hash(x).slice(0,16)};
  return cached;
}
function signer({key,id},project,route,body=''){
  const method=body?'POST':'GET',time=String(Math.floor(Date.now()/1000)),nonce=crypto.randomUUID();
  const data=[method,route,time,nonce,hash(body),String(project)].join('\n');
  return {method,headers:{'Content-Type':'application/json','X-EC-Key':id,
    'X-EC-Project':String(project),'X-EC-Time':time,'X-EC-Nonce':nonce,
    'X-EC-Signature':crypto.sign(null,Buffer.from(data),key).toString('base64url'),
    ...(body?{'Idempotency-Key':hash(body)}:{})},...(body?{body}:{})};
}
async function request(project,route,body,signingIdentity){
  const options=signer(signingIdentity||await identity(),project,route,body);
  const response=await fetch(target+route,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){
    const reply=await response.json().catch(()=>null);
    const code=typeof reply?.error==='string'&&/^[a-z_]{1,64}$/.test(reply.error)?reply.error:'';
    throw Object.assign(Error('HD HTTP '+response.status+(code?' '+code:'')),{http:response.status,hdCode:code});
  }
  if(Number(response.headers.get('content-length'))>16777216)throw Error('HD response too large');
  let bytes=0;const chunks=[];
  for await(const chunk of response.body){
    bytes+=chunk.length;if(bytes>16777216)throw Error('HD response too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
module.exports={hash,identity,available,signer,request,target};
