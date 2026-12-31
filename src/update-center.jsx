import React,{useState,useEffect,useRef} from 'react'
import {Capacitor,registerPlugin} from '@capacitor/core'
import {hasUnsavedWork,useUnsavedChanges} from './unsaved-changes'
import {exportDrafts,importDrafts} from './update-migration.mjs'
import './update-center.css'
const win=window.priceOfferDesktop
const phone=Capacitor.getPlatform()==='android'?registerPlugin('ECUpdates'):null
const clock=v=>v?new Date(v).toLocaleString():'—'
const local=v=>v?new Date(+new Date(v)-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):''
const iso=v=>v?new Date(v).toISOString():''
const schedule='ec.update.schedule'
const historyKey='ec.update.history'
function history(){try{return JSON.parse(localStorage.getItem(historyKey))||[]}catch{return []}}
function log(status,version){
 const list=history()
 if(list[0]?.status===status&&list[0]?.version===version)return
 try{localStorage.setItem(historyKey,JSON.stringify([{status,version,time:Date.now()},...list].slice(0,30)))}catch{}
}
function deviceId(){
 let id=localStorage.getItem('ec.update.id')
 if(!id){id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');localStorage.setItem('ec.update.id',id)}
 return id
}
export function useUpdates({api,apiBase,user,platform,version,language,setMessage}){
 const [info,set]=useState(null),[checking,busy]=useState(false),[policy,apply]=useState({})
 const actions=useRef({}),lang=useRef(language)
 lang.current=language
 useEffect(()=>{
  if(!user?.id)return
  let live=true,locked=false,state={},rules={},last=0
  const id=deviceId(),l=(ar,en)=>lang.current==='en'?en:ar
  function update(s){
   if(!live)return
   if(s.channel&&s.channel!==rules.channel)s={status:'deferred',canInstall:false,updateAvailable:false}
   state={...s,currentVersion:'v'+version,installedVersion:'v'+version,channel:rules.channel,
    latestVersion:s.latestVersion?'v'+String(s.latestVersion).replace(/^v/,''):''}
   if(['current','downloaded','incompatible','error'].includes(s.status))log(s.status,state.latestVersion||version)
   set(state)
  }
  let deviceInfo
  async function heartbeat(){
   if(phone&&!deviceInfo)deviceInfo=await phone.device()
   let p
   try{
    p=await api.request('/api/update/device',{method:'POST',body:JSON.stringify({id,platform,androidTrack:deviceInfo?.androidTrack,installed:version,status:state.status,latest:state.latestVersion})})
   }catch(e){
    if(e.status!==404)throw e
    p={eligible:true,channel:'stable',interval:6}
   }
   if(!live)throw Error('Session changed')
   if(p.cachePath)p.cacheBase=new URL(p.cachePath,apiBase||location.origin).href
   rules=p
   const {cachePath,cacheBase,...summary}=p
   apply(old=>JSON.stringify(old)===JSON.stringify(summary)?old:summary)
   return p
  }
  async function check(silent=true){
   if(locked||state.status==='downloading')return
   locked=true;busy(true);last=Date.now()
   try{
    const p=await heartbeat()
    if(!p.eligible){update({status:'deferred'});return}
    let data
    if(win?.checkForUpdates)data=await win.checkForUpdates(p)
    else{
     const device=deviceInfo||{}
     const query=new URLSearchParams({platform,installed_version:device.version||version,version_code:String(device.code||0),android_track:device.androidTrack||'android',device_id:id})
     data=await api.request('/api/update/latest?'+query)
     if(device.androidTrack==='legacy'&&data.updateAvailable&&!data.assetName?.startsWith('EasyCommercial-Android-Legacy-v'))data={...data,compatible:false,minimumServerVersion:'3.0.0'}
     data.status=data.updateAvailable?'available':'current'
     if(data.updateAvailable&&device.compatibleSigner===false){
      data={...data,status:'incompatible',updateAvailable:false,error:l('انقل المسودات من النسخة التجريبية أولاً. لا تحذف التطبيق.','Migrate legacy drafts first. Keep the existing app installed.')}
     }else if(data.updateAvailable&&data.compatible===false){
      data={...data,status:'incompatible',updateAvailable:false,error:l('حدّث خادم الشركة أولاً','Update the server first')+' · '+data.minimumServerVersion}
     }else if(phone&&state.canInstall&&data.sha256===state.sha256&&data.updateAvailable)Object.assign(data,{status:'downloaded',canInstall:true,downloadPercent:100})
    }
    if(!live)return
    update(data)
    if(!silent&&!data.updateAvailable)setMessage(data.error||l('التطبيق محدّث','Application is current'))
   }catch(e){if(live){update({status:'error',error:e.message});if(!silent)setMessage(e.message)}}
   finally{locked=false;if(live)busy(false)}
  }
  async function open(automatic=false){
   if(locked||state.status==='downloading')return
   if(!state.updateAvailable)return check(false)
   locked=true
   try{
    const p=await heartbeat()
    if(!p.eligible||state.channel!==p.channel){update({status:'deferred'});return}
    if(state.canInstall&&hasUnsavedWork()){if(!automatic)setMessage(l('احفظ التعديلات في جميع النوافذ أولاً','Save changes in every open task first'));return}
    if(win?.installUpdate&&state.canInstall){
     const host=(await win.getDesktopSettings?.())?.localServerRunning
     if(!live||hasUnsavedWork()||(automatic&&host))return
     const warning=host?l('سيتوقف الخادم مؤقتاً. عدد الأجهزة المتصلة ','Server will stop temporarily. Other devices online ')+(p.online||0)+'\n':''
     if(!automatic&&!window.confirm(warning+l('إعادة التشغيل والتثبيت الآن؟','Restart and install now?')))return
     if(hasUnsavedWork())return
     localStorage.removeItem(schedule)
     await win.installUpdate()
    }else if(phone){
     const install=!!state.canInstall
     if(!install)update({...state,status:'downloading',error:'',downloadPercent:0})
     const result=await phone.prepare({install,version:state.latestVersion.slice(1),code:state.latestVersionCode,
       sha256:state.sha256,size:state.size,cacheBase:p.cacheBase||''})
     update({...state,status:'downloaded',downloadPercent:100,canInstall:true})
     if(result?.permissionRequired)setMessage(l('اسمح بالتثبيت ثم اضغط تثبيت مرة أخرى','Allow Android installation and tap Install again'))
    }else if(!win&&state.downloadUrl)window.open(state.downloadUrl,'_blank','noopener,noreferrer')
   }catch(e){if(live)update({...state,status:'error',canInstall:false,error:e.message})}
   finally{locked=false}
  }
  actions.current={check,open}
  log('installed','v'+version)
  const stop=win?.onUpdateState?.(s=>{if(live&&rules.eligible)update(s)})
  const listener=phone?.addListener('progress',p=>{if(state.status==='downloading')update({...state,...p})})
  async function poll(){
   if(locked||!live)return
   try{
    const previous=rules
    if(!last||state.status==='error'||state.status==='deferred'&&rules.eligible||Date.now()-last>=(rules.interval||6)*3600000)await check()
    else{
     const p=await heartbeat()
     if(previous.eligible!==p.eligible||previous.channel!==p.channel)await check()
    }
    const required=state.updateAvailable&&(state.mandatory||rules.mandatory)
    if(required&&phone&&state.status==='available')await open()
    const due=localStorage.getItem(schedule)||rules.scheduled
    if(live&&win&&((due&&Date.now()>=+new Date(due))||(!due&&required))&&state.canInstall&&!hasUnsavedWork()&&rules.eligible){
     if(Date.now()-lastInput>(required&&!due?300000:60000))await open(true)
    }
   }catch{/* Retry on the next heartbeat. */}
  }
  let lastInput=Date.now()
  const touch=()=>{lastInput=Date.now()}
  window.addEventListener('keydown',touch);window.addEventListener('pointerdown',touch)
  const startup=setTimeout(poll,1500),timer=setInterval(poll,60000)
  return()=>{live=false;actions.current={};clearTimeout(startup);clearInterval(timer);stop?.();listener?.then(h=>h.remove()).catch(()=>{});window.removeEventListener('keydown',touch);window.removeEventListener('pointerdown',touch);set(null);apply({});busy(false)}
 },[api,apiBase,user?.id,platform,version,setMessage])
 return {updateInfo:info&&{...info,policy},checkingUpdate:checking,checkForUpdates:s=>actions.current.check?.(s),openUpdateDownload:()=>actions.current.open?.(),policy}
}
export function UpdateNotice({info,policy,l,open}){
 const required=info?.updateAvailable&&(info.mandatory||policy.mandatory)
 if(!policy.notice&&!policy.maintenance&&!required)return null
 return <aside className="ec-update-banner" role="status">
  <span>{policy.notice}</span>
  {policy.maintenance&&<b>{l('موعد الصيانة','Maintenance')} · {clock(policy.maintenance)}</b>}
  {required&&<button type="button" onClick={open}>{l('تحديث مطلوب','Required update')} · {info.latestVersion} · {info.status==='downloading'?Math.round(info.downloadPercent||0)+'%':info.canInstall?l('تثبيت','Install'):l('تنزيل','Download')}</button>}
 </aside>
}
function Fleet({api,l}){
 const [dirty,flag]=useState(false)
 useUnsavedChanges(dirty,{navigation:true})
 const [fleet,set]=useState(),[error,alert]=useState(''),[saving,busy]=useState(false)
 async function request(save){
  busy(true);alert('')
  try{
   if(save)await api.request('/api/update/fleet',{method:'PUT',body:JSON.stringify(fleet.policy)})
   set(await api.request('/api/update/fleet'));flag(false)
  }catch(e){alert(e.message)}finally{busy(false)}
 }
 const p=fleet?.policy
 const patch=change=>{flag(true);set(old=>({...old,policy:{...old.policy,...change}}))}
 function select(k,label,values){return <label>{label}<select value={p[k]} onChange={e=>patch({[k]:e.target.value})}>{values.map(v=><option key={v} value={v}>{v==='stable'?l('مستقر','Stable'):v==='testing'?l('اختبار','Testing'):v+(k==='rollout'?'%':' h')}</option>)}</select></label>}
 return <details className="ec-update-focus" onToggle={e=>{if(e.currentTarget.open&&!fleet&&!saving)request(false)}}>
  <summary>{l('إدارة أجهزة الشركة','Company devices & rollout')}</summary>
  {error&&<p role="alert">{error}</p>}
  {p&&<>
   <div className="ec-update-grid">
    {select('channel',l('القناة','Channel'),['stable','testing'])}
    {select('rollout',l('نسبة التوزيع','Rollout'),[0,10,25,50,75,100])}
    {select('interval',l('دورية الفحص','Check interval'),[1,3,6,12,24])}
    <label>{l('أدنى إصدار مقبول','Minimum version')}<input placeholder="2.3.5" value={p.minimum} onChange={e=>patch({minimum:e.target.value})}/></label>
    <label>{l('تنبيه للموظفين','Employee notice')}<input maxLength={400} value={p.notice} onChange={e=>patch({notice:e.target.value})}/></label>
    {['maintenance','scheduled'].map(k=><label key={k}>{k==='maintenance'?l('إشعار صيانة','Maintenance notice'):l('تثبيت ويندوز عند الخمول','Windows installation when idle')}<input type="datetime-local" value={local(p[k])} onChange={e=>patch({[k]:iso(e.target.value)})}/></label>)}
   </div><div className="action-row">
   {Object.entries({paused:l('إيقاف التوزيع','Pause rollout'),mandatory:l('تحديث إلزامي','Required update'),cache:l('تخزين على الخادم المحلي','Use local server cache')}).map(([k,v])=><label key={k}><input type="checkbox" checked={p[k]} onChange={e=>patch({[k]:e.target.checked})}/>{v}</label>)}
   <button type="button" className="primary" disabled={saving} onClick={()=>request(true)}>{l('حفظ السياسة','Save policy')}</button>
   <button type="button" disabled={saving} onClick={()=>request(false)}>{l('إعادة تحميل','Reload')}</button></div>
   <div className="ec-update-scroll"><table><thead><tr>{[l('المستخدم','Employee'),l('الجهاز','Device'),l('الإصدار','Version'),l('الحالة','Status'),l('آخر اتصال','Last seen'),l('اختبار','Pilot')].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{fleet.devices.map(d=><tr key={d.id}><td>{d.user}</td><td>{d.platform} · {d.id.slice(-6)}</td><td>{d.installed}</td><td>{d.status}</td><td>{clock(d.time)}</td><td><input aria-label={d.user+' '+d.id.slice(-6)} type="checkbox" checked={p.testers.includes(d.id)} onChange={e=>patch({testers:e.target.checked?[...p.testers,d.id]:p.testers.filter(v=>v!==d.id)})}/></td></tr>)}</tbody></table></div>
   {fleet.history.slice(0,5).map(item=><div className="action-row" key={item.time}><small>{clock(item.time)} · {item.user} · {item.after.channel} · {item.after.rollout}%</small><button type="button" onClick={()=>patch(item.before)}>{l('استعادة الإعدادات السابقة','Load prior settings')}</button></div>)}
  </>}
 </details>
}
export function UpdateCenter({info,api,user,l,language,apiBase}){
 const [due,setDue]=useState(()=>localStorage.getItem(schedule)||'')
 const p=info?.policy||{}
 return <div className="ec-update-center">
  <div className="action-row"><b>{p.channel==='testing'?l('اختبار','Testing'):l('مستقر','Stable')}</b>
   <span>{p.eligible===false?l('مؤجل حسب سياسة الشركة','Deferred by rollout policy'):l('فحص تلقائي كل','Automatic checks every')+' '+(p.interval||6)+' h'}</span>
   {p.cache&&<span>{l('ذاكرة الخادم','Server cache')}</span>}</div>
  {info?.notes?.[language]&&info.updateAvailable&&<p>{info.notes[language]}</p>}
  {info?.status==='downloading'&&<div><progress max="100" value={info.downloadPercent||0}/><small dir="ltr">{((info.bytesPerSecond||0)/1048576).toFixed(2)} MB/s · {info.remaining??'–'} s · {info.attempt||1}</small></div>}
  {win&&<label>{l('تثبيت التحديث عند الخمول بعد حفظ العمل · الخادم يحتاج تأكيداً','Install when idle once work is saved · server hosts require confirmation')}<input type="datetime-local" value={local(due)} onChange={e=>{const v=iso(e.target.value);setDue(v);localStorage.setItem(schedule,v)}}/></label>}
  <details><summary>{l('سجل التحديثات','Update history')}</summary>{history().map((h,i)=><p key={i}>{clock(h.time)} · {h.version} · {h.status}</p>)}</details>
  {phone&&<Migration apiBase={apiBase} user={user} l={l}/>}
  {['admin','manager'].includes(user?.role)&&<Fleet api={api} l={l}/>}
 </div>
}
function Migration({apiBase,user,l}){
 const [password,pass]=useState(''),[message,notify]=useState(''),[working,busy]=useState(false)
 const scope='ec.desktop.232:'+apiBase+'/'+user.id
 async function run(file){
   busy(true);notify('')
   try{
    if(file){
      if(file.size>20000000||hasUnsavedWork())throw Error(l('احفظ التعديلات أولاً وتحقق من حجم الملف','Save open edits first and check the file size'))
      const data=await file.text()
      const n=await importDrafts(scope,password,data,localStorage,true)
      if(!window.confirm(l('تم التحقق من النسخة. استيراد المسودات المفقودة؟','Backup verified. Import missing drafts?')+' ('+n+')'))return
      const count=await importDrafts(scope,password,data)
      notify(count+' · '+l('تم الاستيراد. أعد تشغيل التطبيق.','Imported. Restart the app.'))
    }else{
      const data=await exportDrafts(scope,password)
      const n=await importDrafts(scope,password,data,localStorage,true)
      const {Filesystem,Directory,Encoding}=await import('@capacitor/filesystem')
      const {Share}=await import('@capacitor/share')
      const {uri}=await Filesystem.writeFile({directory:Directory.Cache,path:'EC-drafts-'+Date.now()+'.json',data,encoding:Encoding.UTF8})
      await Share.share({title:'EC · '+n,files:[uri]})
      notify(n+' · '+l('تحقق من الملف المحفوظ قبل الانتقال','Verify the saved file before migrating'))
    }
    pass('')
   }catch(e){notify(e.message)}finally{busy(false)}
 }
 return <details className="ec-update-focus"><summary>{l('نقل المسودات','Transfer drafts')}</summary>
  <p>{l('احفظ الملف المشفر خارج التطبيق. لاستعادته سجّل الدخول بنفس الحساب على نفس الخادم. تبقى المسودات القائمة كما هي.','Save the encrypted file outside the app. Restore under the same account and server. Existing drafts are preserved.')}</p>
  <small dir="ltr">{apiBase} · {user.username}</small>
  <label>{l('كلمة مرور النسخة · ١٢ حرفًا على الأقل','Backup passphrase · 12 characters minimum')}<input type="password" autoComplete="new-password" value={password} onChange={e=>pass(e.target.value)}/></label>
  <button type="button" disabled={working||password.length<12} onClick={()=>run()}>{l('تصدير مشفّر','Export encrypted backup')}</button>
  <label>{l('التحقق والاستعادة','Verify and restore')}<input type="file" disabled={working||password.length<12} accept=".json,application/json" onChange={e=>{const f=e.target.files[0];e.target.value='';if(f)run(f)}}/></label>
  <p role="status">{message}</p></details>
}
