'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {sessions,windowsStore,accountKey,handoff}=require('../server/integrations/hendasa/employee-session.cjs')
async function main(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ec-workspace-'))
 const files=new Map()
 const store=process.platform==='win32'?windowsStore(dir):{read:async k=>files.get(k),save:async(k,v)=>files.set(k,v),remove:async k=>files.delete(k)}
 const access={user:{id:2,pin_hash:'example',certificateClaims:{nonce:'device1'}},capabilities:['ops_view']}
 const key=accountKey({get:()=>({value:'company-a'})},access.user)
 let rotations=0,revoked=0
 async function post(url,body,token){
   if(url.includes('refresh_token')){
     assert.equal(body.refresh_token,'test-refresh-'+rotations)
     rotations++
     return {user:{id:'employee'},access_token:'test-access-'+rotations,refresh_token:'test-refresh-'+rotations,expires_in:rotations===1?30:3600}
   }
   assert.equal(token,'test-access-'+rotations)
   if(url.includes('logout?scope=local')){revoked++;return {}}
   if(body.op==='context')return {ok:true,data:{id:'employee',permissions:['library.read']}}
   return {ok:true,data:{items:[{number:93}]}}
 }
 try{
   const first=sessions(store,post)
   const context={op:'context'}
   assert.equal((await first(key,access,context)).error,'not_linked')
   const backend=handoff(first)
   const {connect}=await import('../src/project-operations/hd-studio.mjs')
   let sealed
   const request=async(route,{body})=>{
     assert.equal(route,'/fabrication/hd/sessions')
     assert.doesNotMatch(JSON.stringify(body),/test-refresh|test-access|password/)
     if(body.op==='link'){
       sealed=body.sealed
       assert.ok(sealed)
       const wrong=await backend(key,{...access,user:{certificateClaims:{nonce:'device2'}}},body)
       assert.equal(wrong.error,'link_required')
     }
     return backend(key,access,body)
   }
   const fixture=connect(request)
   const previous=global.fetch
   try{
     global.fetch=async(url,options)=>{
       if(url.endsWith('grant_type=password'))return Response.json({access_token:'test-access-0',refresh_token:'test-refresh-0',expires_in:3600})
       assert.ok(url.endsWith('ec-studio'))
       return Response.json({ok:true,data:{id:'employee'}})
     }
     assert.equal((await fixture.login('employee@example.test','password')).id,'employee')
     assert.equal(fixture.linked,true)
   }finally{global.fetch=previous}
   assert.equal((await backend(key,access,{op:'link',sealed})).error,'link_required')
   const restart=sessions(store,post)
   const both=await Promise.all([restart(key,access,context),restart(key,access,context)])
   const linked=both[0]
   assert.equal(linked.data?.id,'employee',linked.error)
   assert.doesNotMatch(JSON.stringify(linked),/test-access|test-refresh/)
   if(process.platform==='win32')assert.ok(!(await fs.readFile(path.join(dir,key+'.dpapi'))).includes('test-refresh'))
   assert.equal(rotations,2)
   assert.ok(both.every(x=>x.linkId===linked.linkId&&x.data?.id==='employee'))
   const list={op:'studio.documents.list',linkId:linked.linkId}
   assert.equal((await restart(key,access,list)).data.items[0].number,93)
   assert.equal((await restart(key,access,{...list,linkId:'stale'})).error,'session_changed')
   assert.equal((await restart(key,access,{...list,op:'studio.documents.save'})).error,'forbidden')
   assert.equal((await restart(key,access,{...list,op:'users.set'})).error,'forbidden')
   for(const [company,id] of [['company-b',2],['company-a',3]]){
     const other=accountKey({get:()=>({value:company})},{...access.user,id})
     assert.equal((await restart(other,access,context)).error,'not_linked')
   }
   assert.equal((await restart(key,access,{...list,op:'logout'})).ok,true)
   assert.equal((await restart(key,access,context)).error,'not_linked')
   assert.equal(revoked,1)
   console.log('HD employee isolation, server restart, concurrent renewal, stale link, permissions and sign-out passed')
 }finally{await fs.rm(dir,{recursive:true,force:true})}
}
main().catch(err=>{console.error(err);process.exitCode=1})

