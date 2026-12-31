// Password and MFA codes go directly to the HD identity provider. The public key identifies the Supabase project only.
const host='https://vwhxruzgbeondjpoujjp.supabase.co'
const apikey='sb_publishable_YihpZZG-ZqbgPRXZ-20wIQ_lcZesuip'
export function uuid(){
  if(crypto.randomUUID)return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=bytes[6]&15|64
  bytes[8]=bytes[8]&63|128
  return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('')
}
export async function gzip(data){
  const stream=new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
}
export async function unpack(s){
  const raw=Uint8Array.from(atob(s),v=>v.charCodeAt(0))
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}
async function post(path,body,token){
  const headers={apikey,'content-type':'application/json'}
  if(token)headers.authorization='Bearer '+token
  const res=await fetch(host+path,{method:'POST',body:JSON.stringify(body),headers,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(55000)})
  const json=await res.json().catch(()=>({}))
  if(!res.ok||json.ok===false)throw Error(json.error_code||json.error||json.code||'HTTP '+res.status)
  return json
}
export function connect(request){
  let linkId=null
  async function server(op,args={},sealed){
    const result=await request('/fabrication/hd/sessions',{method:'POST',body:{op,args,linkId,sealed}})
    if(!result?.ok)throw Error(result?.error||'invalid_response')
    if(result.linkId)linkId=result.linkId
    return result.data
  }
  async function resume(){
    if(!request||session&&!linkId)return null
    try{return await server('context')}
    catch(e){
      if(['not_linked','login_required','session_storage','session_changed'].includes(e.message)){linkId=null;return null}
      throw e
    }
  }

  let session,expires,refreshing
  const auth=(path,data,token)=>post('/auth/v1/'+path,data,token)
  function set(data){
    if(!data?.access_token)throw Error('login_required')
    expires=Date.now()+1000*(data.expires_in||3600)
    session=data
  }
  async function call(op,args={}){
    if(linkId)return server(op,args)
    if(!session)throw Error('login_required')
    if(Date.now()+60000>=expires){
      refreshing??=auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token}).then(set).finally(()=>{refreshing=null})
      await refreshing
    }
    const res=await post('/functions/v1/ec-studio',{op,args},session.access_token)
    if(!res.ok||!res.data)throw Error('invalid_response')
    return res.data
  }
  async function login(email,password,code){
    if(!code)linkId=null
    if(!code)set(await auth('token?grant_type=password',{email,password}))
    else{
      const factor=session.user?.factors?.find(f=>f.status==='verified'&&f.factor_type==='totp')
      if(!factor)throw Error('enroll_mfa_in_hd')
      const path='factors/'+factor.id
      const challenge=await auth(path+'/challenge',{},session.access_token)
      set(await auth(path+'/verify',{challenge_id:challenge.id,code},session.access_token))
    }
    const context=await call('context').catch(e=>{
      if(e.message==='mfa_required')return {requireMfa:true}
      throw e
    })
    if(context.mustChangePassword)throw Error('change_password_in_hd')
    if(context.requireMfa&&context.aal!=='aal2')return null
    if(request&&crypto.subtle&&session.refresh_token){
      try{
        const jwk=await server('prepare')
        const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
        const bytes=await crypto.subtle.encrypt({name:'RSA-OAEP'},key,new TextEncoder().encode(session.refresh_token))
        const linked=await server('link',{},btoa(String.fromCharCode(...new Uint8Array(bytes))))
        session=null
        return linked
      }catch(error){
        if(!['session_storage','invalid_response'].includes(error.message)&&error.status!==404)throw error
      }
    }
    return context
  }
  async function logout(){
    if(linkId){await server('logout');linkId=null}
    const token=session?.access_token
    session=null
    if(token)await auth('logout?scope=local',{},token).catch(()=>{})
  }
  return {call,login,logout,resume,get linked(){return !!linkId},get identity(){return linkId||session?.user?.id}}
}
export function libraryIndex(data){
  const source=data.assets?.['assets/legacy_materials/catalog.json']
  const records=new Map((source?.records||[]).map(r=>[r.id,r]))
  for(const v of data.materials||[]){
    for(const r of Object.values(v.records||{}))records.set(r.id,r)
    for(const id of v.removed||[])records.delete(id)
  }
  return {sliding:data.excel?.at(-1)?.pack,hinged:data.hingedExcel?.at(-1)?.pack,
    records:[...records.values()].filter(r=>r.active!==false&&!r.archived)}
}
export function edits(original,next){
  const patch=[]
  for(const k of ['metadata','excelOrder','items']){
    if(original[k]===next[k])continue
    if(k==='items'||!original[k]){
      patch.push({op:'set',path:[k],value:next[k]})
      continue
    }
    for(const [field,value] of Object.entries(next[k])){
      if(field.startsWith('server')||value===original[k][field])continue
      patch.push({op:'set',path:[k,field],value})
    }
  }
  return patch
}
export function fromEC(packet,prior,defaults={}){
  if(packet.holds.length||!packet.rows.length)throw Error('hold')
  const ids=new Set(prior.map(r=>r.id))
  const rows=packet.rows.map(r=>{
    const id='ec-'+packet.projectId+'-'+packet.orderId+'-'+r.rowId
    if(ids.has(id))throw Error('duplicate_opening')
    ids.add(id)
    if(r.survey.basis!=='site_opening'||r.survey.unit!=='mm'||!(+r.survey.width>0&&+r.survey.height>0))throw Error('hold')
    const cm=v=>String(Number((Number(v)/10).toFixed(7)))
    const spec=Object.fromEntries((r.specifications||[]).map(s=>[s.split('=')[0],s.slice(s.indexOf('=')+1)]))
    const row={...defaults,id,B:r.tag,C:r.location,E:String(r.quantity),F:cm(r.survey.width),G:cm(r.survey.height)}
    if(r.group){
      const roles=packet.materialGroups?.[r.group]
      if(!roles?.frame||!roles?.glass||Object.values(roles).some(v=>!packet.bindings?.some(b=>b.id===v.id&&b.revision===v.revision&&b.kind===v.kind)))throw Error('unverified_material')
      row.ecMaterialGroup=r.group
    }
    if(/^[1-9]\d?$/.test(spec.leaves))row.H=spec.leaves
    if(spec.infill||spec.glass_type)row.glassDescription=spec.infill||spec.glass_type
    return row
  })
  return prior.concat(rows)
}
