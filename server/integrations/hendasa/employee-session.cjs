'use strict'
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const {spawn} = require('node:child_process')

const host = 'https://vwhxruzgbeondjpoujjp.supabase.co'
const apikey = 'sb_publishable_YihpZZG-ZqbgPRXZ-20wIQ_lcZesuip'
const reads = new Set(['context','studio.documents.list','studio.documents.get','studio.library.get',
  'users.list','roles.list','audit.list','assignees.list'])
const edits = new Set(['studio.documents.create','studio.documents.save'])
// Bind each credential to the company and the EC account. Never use the
// unattended bridge credential or save employee passwords in the company DB.
function accountKey(db,user) {
  const secret = db.get("SELECT value FROM app_settings WHERE key='certificates_session_secret'")?.value
  if (!secret || !user.id || !user.pin_hash) throw Error('login_required')
  return crypto.createHmac('sha256',secret).update(JSON.stringify(['hd-employee',user.id,user.pin_hash])).digest('hex')
}
function dpapi(input,entropy,protect) {
  return new Promise((resolve,reject)=>{
    const script = "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
      "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());"+
      "$e=[Convert]::FromBase64String($env:HD_ENTROPY);"+
      "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::"+(protect?'Protect':'Unprotect')+
      "($b,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser))"
    const ps = spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:12000,env:{...process.env,HD_ENTROPY:Buffer.from(entropy).toString('base64')},stdio:['pipe','pipe','ignore']})
    const error = ()=>reject(Error('session_storage'))
    let data = ''
    ps.on('error',error)
    ps.stdin.on('error',error)
    ps.stdout.on('data',chunk=>{data+=chunk})
    ps.on('close',code=>code===0&&data.trim()?resolve(Buffer.from(data.trim(),'base64')):error())
    ps.stdin.end(input.toString('base64'))
  })
}
function windowsStore(dir=path.join(process.env.LOCALAPPDATA||'', 'EasyCommercial','Hendasa','employees')) {
  const file = key=>path.join(dir,key+'.dpapi')
  return {
    async read(key) {
      try {
        const b = await fs.readFile(file(key))
        return JSON.parse((await dpapi(b,key,false)).toString('utf8'))
      } catch(e) {if(e.code==='ENOENT')return null;throw e}
    },
    async save(key,value) {
      const sealed = await dpapi(Buffer.from(JSON.stringify(value)),key,true)
      await fs.mkdir(dir,{recursive:true})
      const temp = file(key)+'.'+crypto.randomUUID()
      await fs.writeFile(temp,sealed,{flag:'wx',mode:0o600})
      try {await fs.rename(temp,file(key))} finally {await fs.rm(temp,{force:true})}
    },
    remove:key=>fs.rm(file(key),{force:true})
  }
}
async function send(url,body,token) {
  const headers = {apikey,'Content-Type':'application/json'}
  if(token)headers.Authorization='Bearer '+token
  const response=await fetch(host+url,{method:'POST',headers,body:JSON.stringify(body),
    redirect:'error',signal:AbortSignal.timeout(55000)})
  if(response.status===204)return {}
  const data=await response.json().catch(()=>({}))
  if(!response.ok||data.ok===false){
    const code=data.error_code||data.error
    if(response.status===401||['refresh_token_not_found','refresh_token_already_used','invalid_grant','session_not_found','invalid_session'].includes(code))throw Error('login_required')
    throw Error(/^[a-z0-9_]{1,64}$/.test(code)?code:'hd_unavailable')
  }
  return data
}
function sessions(store,post=send) {
  const pending=new Map(),cache=new Map()
  async function refresh(token,previous) {
    const next=await post('/auth/v1/token?grant_type=refresh_token',{refresh_token:token})
    if(!next.access_token||!next.refresh_token||!next.user?.id||previous&&previous.user!==next.user.id)throw Error('login_required')
    return {user:next.user.id,id:previous?.id||crypto.randomUUID(),access:next.access_token,
      refresh:next.refresh_token,expires:Date.now()+1000*(next.expires_in||3600)}
  }
  async function forget(key){
    await store.remove(key)
    cache.delete(key)
  }
  async function perform(key,access,{op,args={},refreshToken,linkId}){
    if(!reads.has(op)&&!(edits.has(op)&&access.capabilities.includes('ops_edit'))&&op!=='link'&&op!=='logout')return {error:'forbidden'}
    let state=cache.get(key)||await store.read(key)
    if(state&&(op!=='context'||linkId)&&state.id!==linkId)return {error:'session_changed'}
    if(op==='logout'){
      await forget(key)
      if(state)await post('/auth/v1/logout?scope=local',{},state.access).catch(()=>{})
      return {ok:true}
    }
    if(op==='link'){
      if(state)return {error:'session_changed'}
      if(typeof refreshToken!=='string'||!refreshToken||refreshToken.length>4096)return {error:'login_required'}
      state=await refresh(refreshToken)
    }
    if(!state)return {error:'not_linked'}
    try{
      if(Date.now()+60000>=state.expires){
        state=await refresh(state.refresh,state)
        await store.save(key,state)
      }
      if(op!=='link')cache.set(key,state)
      const result=await post('/functions/v1/hd-api',{op:op==='link'?'context':op,args},state.access)
      if(!result.ok||!result.data)throw Error('invalid_response')
      if(op==='link'||op==='context'){
        if(result.data.mustChangePassword)throw Error('change_password_in_hd')
        if(result.data.requireMfa&&result.data.aal!=='aal2')throw Error('mfa_required')
        if(op==='link'){await store.save(key,state);cache.set(key,state)}
      }
      return {ok:true,linkId:state.id,data:result.data}
    } catch(e) {
      if(['login_required','mfa_required','change_password_in_hd'].includes(e.message))await forget(key)
      throw e
    }
  }
  // Multiple devices must not rotate the same refresh token concurrently.
  return async(key,access,body)=>{
    const task=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(()=>perform(key,access,body))
    pending.set(key,task)
    try{return await task}
    catch(e){return {error:/^[a-z0-9_]{1,64}$/.test(e.message)?e.message:'hd_unavailable'}}
    finally{if(pending.get(key)===task)pending.delete(key)}
  }
}
// EC LAN clients can hand off a refresh token without placing it in an
// HTTP request in plaintext. The key is single-use and bound to this EC session.
// HTTPS is still needed to authenticate a remote EC server.
function handoff(handle) {
  const challenges=new Map()
  const generate=require('node:util').promisify(crypto.generateKeyPair)
  return async(key,access,body)=>{
    if(body.op!=='prepare'&&body.op!=='link')return handle(key,access,body)
    const owner=key+':'+access.user.certificateClaims.nonce
    const now=Date.now()
    for(const [id,challenge] of challenges)if(challenge.until<=now)challenges.delete(id)
    if(body.op==='prepare'){
      const challenge=challenges.get(owner)
      if(challenge)return challenge.response
      if(challenges.size>=100)return {error:'busy'}
      const pair=await generate('rsa',{modulusLength:2048})
      const response={ok:true,data:pair.publicKey.export({format:'jwk'})}
      challenges.set(owner,{until:now+60000,privateKey:pair.privateKey,response})
      return response
    }
    const challenge=challenges.get(owner)
    if(!challenge||typeof body.sealed!=='string'||body.sealed.length>512)return {error:'link_required'}
    challenges.delete(owner)
    let token
    try{
      token=crypto.privateDecrypt({key:challenge.privateKey,oaepHash:'sha256',
        padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(body.sealed,'base64')).toString('utf8')
    }catch{return {error:'link_required'}}
    return handle(key,access,{op:'link',refreshToken:token})
  }
}
function register({db,endpoint}) {
  const handle=db.cloudRuntime?(db.hdStore?handoff(sessions(db.hdStore)):null):handoff(sessions(windowsStore()))
  endpoint('post','/fabrication/hd/sessions','ops_view',async(req,access,_,res)=>{
    res.set('Cache-Control','no-store, private')
    if(db.cloudRuntime){
      const {account,nonce}=access.user.certificateClaims||{}
      if(!handle||!account||!nonce)return {error:'session_storage'}
      return handle(JSON.stringify([account,access.user.id]),access,req.body||{})
    }
    if(process.platform!=='win32'||!process.env.LOCALAPPDATA)return {error:'session_storage'}
    return handle(accountKey(db,access.user),access,req.body||{})
  })
}
module.exports={register,accountKey,sessions,windowsStore,handoff}
