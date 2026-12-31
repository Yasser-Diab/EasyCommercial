// Portable backup only for the active user's recovery entries. Exclude login/session data.
const enc=new TextEncoder()
const b64=data=>{
 const bytes=new Uint8Array(data)
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(s)
}
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
async function derive(password,salt){
 if(!crypto.subtle||password.length<12)throw Error('Use at least 12 characters on a secure device')
 const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function allowed(scope,k){return k===scope+':entry'||k.startsWith(scope+':recovery:')}
export async function exportDrafts(scope,password,storage=localStorage){
 const drafts=Object.keys(storage).filter(k=>allowed(scope,k)).map(k=>[k,storage.getItem(k)])
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(password,salt),enc.encode(JSON.stringify({scope,drafts})))
 return JSON.stringify({format:'EC-1',salt:b64(salt),iv:b64(iv),payload:b64(payload)})
}
export async function importDrafts(scope,password,source,storage=localStorage,verifyOnly=false){
 const {format,salt,iv,payload}=JSON.parse(source)
 if(format!=='EC-1')throw Error('Invalid backup format')
 const text=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},await derive(password,bytes(salt)),bytes(payload))
 const data=JSON.parse(new TextDecoder().decode(text))
 if(data.scope!==scope||!Array.isArray(data.drafts))throw Error('Sign in to the original company server and employee account')
 for(const [key,value] of data.drafts){
   if(!allowed(scope,key)||typeof value!=='string')throw Error('Invalid recovery entry')
   JSON.parse(value)
 }
 if(verifyOnly)return data.drafts.length
 const created=[]
 try{
  for(const [key,value] of data.drafts){
    if(storage.getItem(key)!==null)continue
    storage.setItem(key,value);created.push(key)
  }
 }catch(e){created.forEach(k=>storage.removeItem(k));throw e}
 return created.length
}
