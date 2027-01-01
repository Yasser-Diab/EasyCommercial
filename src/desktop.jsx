import React,{useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Home,ChevronLeft,ChevronRight,Search,Plus,Minimize2,Maximize2,Minus,X,Settings2,LayoutGrid} from 'lucide-react'
import {workspaceTitle} from './workspace-cards.jsx'
import {allowDraftNavigation,DraftActivity,DraftTask} from './unsaved-changes.js'

export const EntryRecovery=React.createContext(null)
export {readLocal,saveLocal} from './workspace-recovery.js'
import {readLocal,saveLocal} from './workspace-recovery.js'
const pick=(o,keys)=>o&&Object.fromEntries(keys.filter(k=>o[k]!=null).map(k=>[k,o[k]]))
const party=p=>pick(p,['id','display_name','base_name','code','role','name','category'])
const project=p=>pick(p,['id','name','code','customer_id'])
export const docRef=d=>pick(d,['id','document_type','party_id','customer_name','project','document_no','operation_no','report_language','status','serial'])
export function routeId({tab,scope,destination:d}){
 if(tab==='project-operations'&&d?.orderId)return ['order',d.key,d.project?.id,d.orderId].join(':')
 if(tab==='dashboard'||tab==='entry')return tab
 return [tab,d?.key||tab,d?.panel,d?.customer?.id|| (tab==='customers'?scope?.customer?.id:null),d?.project?.id,d?.orderId,d?.selectedId,d?.selection?.kind,d?.selection?.id,d?.certId,d?.docId||d?.number].join(':')
}
function compact(route){
 const {tab,destination:d,scope,paymentFocus:f,report:r}=route
 const destination=d&&{...pick(d,['tab','key','view','panel','caption','orderId','selectedId','selection','certId','detail','number','docId','section']),customer:party(d.customer),project:project(d.project),preferred:docRef(d.preferred)}
 const report=r&&{...pick(r,['workflowId','reportLanguage','workspaceProject','projectFilter','fromWorkspace','partyId','partySearch','documentId']),party:party(r.party),document:docRef(r.document),documents:r.document?[docRef(r.document)]:[]}
 return {tab,destination,scope:scope&&{customer:party(scope.customer),project:project(scope.project)},report,paymentFocus:f&&{party:party(f.party),project:f.project,paymentDocumentId:f.paymentDocumentId}}
}
export function useDesktop(userKey,route,canOpen){
 const key=userKey&&'ec.desktop.232:'+userKey
 const [state,change]=useState({key:null,tasks:[]})
 const [wide,focus]=useState(false),[menu,toggle]=useState(false)
 const id=routeId(route)
 const restored=key&&state.key===key
 const tasks=restored?state.tasks.filter(x=>canOpen(x.tab)&&(!x.destination?.key||canOpen(x.destination.key))):[]
 useEffect(()=>{
   const tasks=key?readLocal(key,[]):[]
   change({key,tasks:Array.isArray(tasks)?tasks.filter(task=>task?.tab&&task.tab!=='dashboard'):[]})
   focus(false);toggle(false)
 },[key])
 const serial=JSON.stringify(compact(route))
 useEffect(()=>{
   if(!restored||route.tab==='dashboard'||!canOpen(route.tab))return
   const next=JSON.parse(serial)
   change(s=>{
     if(s.key!==key)return s
     const exists=s.tasks.some(x=>routeId(x)===id)
     return {...s,tasks:exists?s.tasks.map(x=>routeId(x)===id?next:x):[...s.tasks,next]}
   })
 },[serial,restored,canOpen(route.tab)])
 useEffect(()=>{if(restored)saveLocal(key,state.tasks)},[restored,state])
 useEffect(()=>{toggle(false);if(route.tab==='dashboard')focus(false)},[id])
 function reconcile(update){
   change(s=>({...s,tasks:s.tasks.map(update).filter(Boolean)}))
 }
 return {id,tasks,ready:restored,key,wide,focus,menu,toggle,reconcile,drop(target=id){change(s=>({...s,tasks:s.tasks.filter(x=>routeId(x)!==target)}))}}
}
export function DesktopHeader({desk,en,home,brand,bar,enter,minimize,close,children}){
 const t=(a,b)=>en?b:a
 const Size=desk.wide?Minimize2:Maximize2
 return <div className="ec-frame" data-localized>
   <div className={'ec-window '+(home?'ec-start':'')}>
    {home?<><b className="ec-wordmark">{brand}<bdi>Easy<span>Commercial</span></bdi></b><h1>{t('سطح المكتب','Desktop')}</h1></>:<><button title={t('سطح المكتب','Desktop')} onClick={minimize}><Home size={18}/></button>{bar}</>}
    <div className="ec-window-actions">
    {home&&enter&&<button className="primary" onClick={enter}><Plus size={18}/>{t('ادخال جديد','New Entry')}</button>}
    <button aria-expanded={desk.menu} title={t('الحساب والاتصال','Account and connection')} onClick={()=>desk.toggle(!desk.menu)}><Settings2 size={18}/></button>
    {!home&&<><button title={t('تصغير','Minimize')} onClick={minimize}><Minus size={16}/></button>
    <button title={desk.wide?t('استعادة','Restore'):t('ملء الشاشة','Full screen')} onClick={()=>desk.focus(!desk.wide)}><Size size={16}/></button>
    <button title={t('إغلاق الشاشة','Close screen')} className="danger" onClick={()=>close()}><X size={17}/></button></>}
    </div>
   </div>
   <div hidden={!desk.menu} className="ec-utilities">{children}</div>
 </div>
}
function Clock({en}){
 const [now,tick]=useState(()=>new Date())
 useEffect(()=>{const id=setInterval(()=>tick(new Date()),15000);return()=>clearInterval(id)},[])
 const locale=en?'en-GB':'ar-EG-u-nu-latn'
 return <time><bdi>{now.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</bdi><small>{now.toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric'})}</small></time>
}
const kinds={claim:['مستخلص مقاول','Contractor claim'],projects:['مشروع','Project']}
export function Taskbar({desk,en,api,session,dirty,go,home,select,close}){
 const t=(a,b)=>en?b:a
 const field=useRef(null),box=useRef(null)
 const [query,type]=useState(''),[offset,page]=useState(0),[data,setData]=useState(null),[cursor,highlight]=useState(0)
 const q=query.trim()
 function reset(value=''){type(value);setData(null);page(0);highlight(0)}
 function open(row){if(row&&allowDraftNavigation()){reset();field.current?.blur();select(row)}}
 useEffect(()=>{
   if(!q)return
   const c=new AbortController()
   const timeout=setTimeout(async()=>{
     try{
       const result=await api.request('/api/desktop/search?'+new URLSearchParams({q,offset}),{headers:session?{Authorization:'Bearer '+session}:{},signal:c.signal})
       if(!c.signal.aborted)setData(result)
     }catch(err){if(!c.signal.aborted)setData({error:err.message})}
   },190)
   return()=>{clearTimeout(timeout);c.abort()}
 },[q,offset,api,session])
 useEffect(()=>{
   function keys(e){
     if(e.defaultPrevented||document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])'))return
     if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();desk.focus(false);requestAnimationFrame(()=>{field.current?.focus();field.current?.select()})}
     if(e.key==='Escape'&&desk.wide)desk.focus(false)
     if(e.ctrlKey&&e.key==='Tab'&&desk.tasks.length){
       e.preventDefault()
       const i=desk.tasks.findIndex(x=>routeId(x)===desk.id),n=desk.tasks.length
       go(desk.tasks[(i+(e.shiftKey?-1:1)+n)%n])
     }
   }
   function outside(e){if(!box.current?.contains(e.target))reset()}
   document.addEventListener('pointerdown',outside);window.addEventListener('keydown',keys)
   return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',keys)}
 })
 useEffect(()=>{box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})},[cursor])
 const items=data?.items||[]
 const Prev=en?ChevronLeft:ChevronRight,Next=en?ChevronRight:ChevronLeft
 function paginate(n){page(n);highlight(0);setData(null)}
 return <footer className="ec-dock" data-localized hidden={desk.wide}>
   <button title={t('سطح المكتب','Desktop')} onClick={home} aria-pressed={desk.id==='dashboard'}><LayoutGrid size={19}/></button>
   <div className="ec-finder" ref={box}><Search size={17}/>
   <input ref={field} autoComplete="off" type="search" aria-label={t('بحث شامل','Global search')} placeholder={t('بحث عن عميل، مشروع، أمر أو مستند','Customer, project, order or document')} value={query} onChange={e=>reset(e.target.value)} onKeyDown={e=>{
     if(e.key==='Escape')reset()
     if(e.key==='Enter'){e.preventDefault();open(items[cursor])}
     if(['ArrowUp','ArrowDown'].includes(e.key)&&items.length){e.preventDefault();highlight(i=>(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length)}
   }}/>{!q&&<kbd>Ctrl K</kbd>}
   {q&&<div className="ec-results" role="listbox">
    <small role="status">{!data?t('جارٍ البحث…','Searching…'):data.error||(data.total?offset+1+' – '+(offset+items.length)+' / '+data.total:t('لا توجد نتائج','No matches'))}</small>
    {items.map((r,i)=><button role="option" key={r.kind+':'+r.source+':'+r.id} aria-selected={cursor===i} onClick={()=>open(r)}>
     <strong><bdi>{r.ref}</bdi> · {kinds[r.kind]?t(...kinds[r.kind]):workspaceTitle(r.kind,en)}</strong>
     <small>{[r.projectCode,r.project,r.customer].filter(Boolean).join(' · ')}</small></button>)}
    {data?.total>10&&<div><button disabled={!offset} onClick={()=>paginate(offset-10)}><Prev/></button><button disabled={offset+items.length>=data.total} onClick={()=>paginate(offset+10)}><Next/></button></div>}
   </div>}</div>
   <nav>{desk.tasks.map(task=>{
     const d=task.destination,id=routeId(task),active=id===desk.id
     const label=d?.caption||d?.number||(task.tab==='customers'&&task.scope?.customer?.display_name)||workspaceTitle(d?.key||task.tab,en)||task.tab
     const closeLabel=t('إغلاق','Close')+' '+label
     return <div key={id} className="ec-task" ref={el=>{if(active&&el&&el.dataset.focused!=='1'){el.dataset.focused='1';el.scrollIntoView({inline:'nearest',block:'nearest'})}else if(el&&!active)delete el.dataset.focused}}>
       <button type="button" aria-pressed={active} onClick={()=>active?home():go(task)} title={label}><bdi>{label}</bdi>{dirty&&task.tab==='entry'?' •':''}</button>
       <button type="button" className="ec-task-close" title={closeLabel} aria-label={closeLabel} onClick={()=>close(task)}><X size={15}/></button>
     </div>
   })}</nav>
   <Clock en={en}/>
 </footer>
}

export function DesktopSessions({desk,tab,route,children}){
 const current=route.tab===tab
 const [visited,remember]=useState({})
 const retained=useRef(new Map())
 useEffect(()=>{
   if(current)remember(old=>old[desk.id]===route.destination?old:{...old,[desk.id]:route.destination})
 },[current,desk.id,route.destination])
 const ids=desk.tasks.filter(x=>x.tab===tab).map(routeId)
 if(current&&!ids.includes(desk.id))ids.push(desk.id)
 for(const id of retained.current.keys())if(!ids.includes(id))retained.current.delete(id)
 return ids.map(id=>{
   const active=current&&id===desk.id
   if(!active&&!(id in visited))return null
   if(!retained.current.has(id))retained.current.set(id,active?route.destination:visited[id])
   return <div key={id} hidden={!active} className="ec-session"><DraftTask.Provider value={id}><DraftActivity.Provider value={active}>{children(retained.current.get(id),active)}</DraftActivity.Provider></DraftTask.Provider></div>
 })
}
