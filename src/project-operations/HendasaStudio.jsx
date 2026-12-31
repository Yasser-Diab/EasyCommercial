import {useCardView} from '../card-view.jsx'
import {useUnsavedChanges} from '../unsaved-changes.js'
import {useSectionBack} from '../workspace-trail.jsx'
import React,{useEffect,useRef,useState} from 'react'
import {connect,unpack,gzip,uuid,edits,fromEC,libraryIndex} from './hd-studio.mjs'
import {Worksheet,cm,newRow} from './HendasaGrid.jsx'
import {HDHome,HDLibrary,HDDirectory,hdText} from './HDWorkspace.jsx'
import './hendasa-studio.css'

const endpoint='/fabrication/hd/projects'
function useOptions(request,path){
  const [state,set]=useState({})
  useEffect(()=>{
    if(!path)return
    let active=true
    const timer=setTimeout(()=>request(path).then(data=>{if(active)set({path,data})}).catch(e=>{if(active)set({path,error:e.message})}),180)
    return ()=>{active=false;clearTimeout(timer)}
  },[request,path])
  return path&&state.path===path?state:{}
}
function ProjectLink({request,t,selection,setSelection,initial}){
  const [q,search]=useState('')
  const [first,reset]=useState(initial)
  const projects=useOptions(request,endpoint+'?q='+encodeURIComponent(q)+'&id='+(first?.projectId||''))
  const orders=useOptions(request,selection?'/projects/'+selection.projectId+'/hd/orders':'')
  useEffect(()=>{
    if(!first||!projects.data)return
    const p=projects.data.find(r=>r.projectId===first.projectId)
    if(p)setSelection({...p,orderId:first.orderId,orderNumber:first.orderNumber})
    reset(null)
  },[projects.data,first])
  const list=projects.data||[]
  return <div className="hd-fields">
    <label>{t('بحث العميل أو المشروع','Find EC customer or project')}<input type="search" value={q} onChange={e=>{reset(null);search(e.target.value);setSelection(null)}}/></label>
    <label>{t('مشروع وعميل EC','EC project and customer')}<select value={selection?.projectId||''} onChange={e=>setSelection(list.find(p=>p.projectId===+e.target.value)||null)}>
      <option value="">{t('بدون ربط','Unlinked')}</option>
      {list.map(p=><option key={p.projectId} value={p.projectId}>{p.projectCode} · {p.projectName} · {p.customerName}</option>)}</select></label>
    <label>{t('أمر التشغيل (اختياري)','Work order (optional)')}<select disabled={!selection} value={selection?.orderId||''} onChange={e=>{
      const o=orders.data?.find(r=>r.id===+e.target.value)
      setSelection({...selection,orderId:o?.id||null,orderNumber:o?.reference||null})
    }}><option value="">{t('المشروع فقط','Project only')}</option>{orders.data?.map(o=><option key={o.id} value={o.id}>{o.reference}</option>)}</select></label>
    {(projects.error||orders.error)&&<span role="alert">{projects.error||orders.error}</span>}
  </div>
}
function Materials({lib,t,x,update,doc,readonly}){
  const bindings=x.cutProfiles||{}
  const slots=[...new Set([...Object.keys(bindings),...doc.serverSchedule?.pieces?.map(p=>p.label)||[]])].filter(Boolean)
  const [slot,pick]=useState(''),[q,search]=useState(''),[angle,setAngle]=useState('45')
  const [kind,category]=useState('profiles')
  const reviewed=Object.entries(doc.metadata?.ecSource?.materialGroups||{})
 const [roleFilter,filterByRole]=useState(null)
 const selected=slot||slots[0]
  const system=x.rules?.systems?.find(s=>s.id===x.systemId)
  const needle=q.trim().toLowerCase()
  const matches=(lib?.records||[]).filter(r=>r.kind===kind&&(!roleFilter||r.id===roleFilter.id&&(!r.system||!roleFilter.system||r.system===roleFilter.system)&&(!r.code||!roleFilter.code||r.code===roleFilter.code))&&(!needle||[r.code,r.name,r.system,r.category].join(' ').toLowerCase().includes(needle)))
  const score=r=>(r.code&&String(r.code).toLowerCase()===needle?4:0)+(r.system===system?.name?2:0)
  const results=matches.sort((a,b)=>score(b)-score(a)).slice(0,40)
  return <details className="hd-box">
    <summary>{t('مكتبة HD والقطاعات المرتبطة','HD library & profile assignments')} · {Object.keys(bindings).length}/{slots.length}</summary>
    {reviewed.length>0&&<div className="pc-stack">
      <strong>{t('خامات أمر التشغيل المعتمدة','Reviewed work-order materials')}</strong>
      {reviewed.map(([group,roles])=><div className="hd-hits" key={group}>
        <span>{doc.metadata.ecSource.rows.filter(r=>r.group===group).map(r=>r.tag||'#'+r.rowId).join(' · ')}</span>
        {Object.entries(roles).map(([role,item])=><button type="button" key={role} aria-pressed={roleFilter===item}
          onClick={()=>{category(({profile:'profiles',glass:'glass',recipe:'glass',accessory:'accessories'})[item.kind]||'profiles');filterByRole(roleFilter===item?null:item);search('')}}>
          <bdi>{role} · {item.code||item.id} · R{item.revision}</bdi></button>)}
      </div>)}
      {roleFilter&&<div className="pc-toolbar"><button type="button" onClick={()=>filterByRole(null)}>{t('عرض المكتبة كاملة','Show full library')}</button>
        {!matches.length&&<small>{t('لم يتم العثور على نفس المعرف في المكتبة الحالية. راجع الكود والإصدار قبل الربط.','No matching ID in this library. Review the code and revision before assigning.')}</small>}</div>}
    </div>}
    <div className="hd-fields">
      <label>{t('المكتبة','Library')}<select value={kind} onChange={e=>{category(e.target.value);filterByRole(null);search('')}}><option value="profiles">{t('القطاعات','Profiles')}</option><option value="glass">{t('الزجاج','Glass')}</option><option value="accessories">{t('الإكسسوارات','Accessories')}</option></select></label>
      {kind==='profiles'&&<><label>{t('المكون','Component')}<select value={selected||''} onChange={e=>pick(e.target.value)}>{slots.map(s=><option key={s} value={s}>{s} · {bindings[s]?.code||'—'}</option>)}</select></label>
      <label>{t('زاوية القص','Cut angle')}<select value={angle} onChange={e=>setAngle(e.target.value)}><option value="45">45°</option><option value="90">90°</option></select></label></>}
      <label>{t('كود أو اسم','Code or name')} · {matches.length}<input value={q} onChange={e=>{filterByRole(null);search(e.target.value)}} type="search"/></label>
    </div>
    {kind==='profiles'&&!selected&&<p>{t('احسب الأمر لعرض مكونات القص','Calculate the worksheet to get its cut components.')}</p>}
    <div className="hd-hits">{results.map(r=>{
      const label=[r.code,r.name,r.system].filter(Boolean).join(' · ')
      return <button key={r.id} disabled={readonly||kind!=='profiles'||!selected} title={label}
        aria-pressed={bindings[selected]?.id===r.id} onClick={()=>{
          if(r.system&&system?.name&&r.system!==system.name&&!window.confirm(t('هذا القطاع من نظام آخر. تأكيد التوافق؟','Different system. Confirm compatibility?')))return
          update({...doc,excelOrder:{...x,cutProfiles:{...bindings,[selected]:{...r,cutAngle:angle}}}})
        }}>{label}</button>
    })}</div>
  </details>
}
function Schedule({doc,t}){
  const schedule=doc.serverSchedule||{}
  const groups=new Map()
  for(const row of schedule.pieces||[]){
    const key=JSON.stringify([row.profile?.id,row.label,row.angle,row.lengthMm,row.color,row.coating])
    if(!groups.has(key))groups.set(key,{...row,quantity:0})
    groups.get(key).quantity+=Number(row.quantity)
  }
  return <div className="hd-stack">
    {!!schedule.issues?.length&&<details open className="hd-warn"><summary>{t('ملاحظات هندسية','Engineering issues')} · {schedule.issues.length}</summary>
      <ul>{[...new Set(schedule.issues)].map((s,i)=><li key={i}>{typeof s==='string'?s:s.message||s.code}</li>)}</ul></details>}
    {!!groups.size&&<details className="hd-box"><summary>{t('قص القطاعات للأمر بالكامل','Whole-order cuts')} · {groups.size}</summary>
      <div className="hd-grid"><table><thead><tr>{['HD',t('المكون','Component'),t('الطول سم','Length cm'),t('العدد','Qty'),t('الزاوية','Angle'),t('اللون','Colour')].map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{[...groups.values()].sort((a,b)=>String(a.profile?.code).localeCompare(String(b.profile?.code))).map((r,i)=><tr key={i}><td>{r.profile?.code||'—'}</td><td>{r.label}</td><td>{cm(r.lengthMm)}</td><td>{r.quantity}</td><td>{r.angle==='unset'?'—':r.angle}</td><td>{r.color?.name||r.coating?.name||'—'}</td></tr>)}</tbody>
      </table></div></details>}
    {!!schedule.glass?.length&&<details className="hd-box"><summary>{t('زجاج الشراء','Glass schedule')} · {schedule.glass.length}</summary>
      <div className="hd-grid"><table><thead><tr>{[t('الفتحة','Opening'),t('الجزء','Part'),t('الزجاج','Glass'),t('عرض سم','Width cm'),t('ارتفاع سم','Height cm'),t('العدد','Qty')].map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{schedule.glass.map((r,i)=><tr key={i}><td>{r.itemName}</td><td>{r.partLabel}</td><td>{r.material?.name||r.details?.name}</td><td>{cm(r.widthMm)}</td><td>{cm(r.heightMm)}</td><td>{r.quantity}</td></tr>)}</tbody>
      </table></div></details>}
  </div>
}


function Estimates({list,visible:matches,t,open,more}){
  const view=useCardView('hd-estimates',t,['newest','oldest','name'])
  const visible=view.arrange(matches,{date:item=>item.savedAt,name:item=>item.customerName})
  const layout=view.layout
  const byCustomer=new Map()
  for(const item of visible){if(!byCustomer.has(item.customerName))byCustomer.set(item.customerName,[]);byCustomer.get(item.customerName).push(item)}
  const stats=[[t('مقايسات الصفحة','Estimates'),list.length],[t('النتائج المعروضة','Shown'),visible.length],[t('عملاء الصفحة','Customers'),byCustomer.size],[t('آخر تاريخ','Last date'),visible.reduce((last,item)=>item.savedAt>last?item.savedAt:last,'').slice(0,10)||'—']]
  const card=o=><button data-estimate={o.id} className="hd-card" key={o.id} onClick={()=>open(o.id)}>
    <span><b>{t('مقايسة','Estimate')} #{o.number}</b> <small>{o.savedAt?.slice(0,10)}</small></span>
    <b>{o.customerName}</b><span>{o.projectName}</span>
    <footer><span>R{o.revision} · {o.itemCount} {t('فتحة','openings')} · {o.state}</span><span>↗</span></footer>
  </button>
  return <>
    <div className="hd-stat">{stats.map(([name,n])=><div key={name}><small>{name}</small><b>{n}</b></div>)}</div>
    <div className="hd-tools">{view.tools()}{more&&<small>{t('الترتيب والتصفية للمقايسات المحمّلة فقط','Sorting and filtering apply to loaded estimates')}</small>}</div>
    {layout==='grid'?<div className="hd-cards">{visible.map(card)}</div>:layout==='tree'?
      [...byCustomer].map(([k,orders])=><details className="hd-box" key={k}><summary>{k} · {orders.length}</summary><div className="hd-cards">{orders.map(card)}</div></details>):
      <div className="hd-grid"><table><thead><tr>{[t('الأوردر','Order'),t('العميل','Customer'),t('المشروع','Project'),t('الفتحات','Openings'),t('تاريخ الحفظ','Saved'),t('الحالة','State')].map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{visible.map(o=><tr key={o.id}><td><button data-estimate={o.id} onClick={()=>open(o.id)}>#{o.number} · R{o.revision}</button></td><td>{o.customerName}</td><td>{o.projectName}</td><td>{o.itemCount}</td><td>{o.savedAt?.slice(0,10)}</td><td>{o.state}</td></tr>)}</tbody>
      </table></div>}
    {!visible.length&&<p>{t('لا توجد نتائج في هذه الصفحة','No matches on this page')}</p>}
  </>
}
const labelFor=(p)=>[p?.projectCode,p?.projectName,p?.customerName,p?.orderNumber].filter(Boolean).join(' · ')
export default function HendasaStudio({request,t,can,hdTarget,active,onHDResume,onReturnEC,workspaceScope}){
  const [screen,showScreen]=useState('home')
  const [directory,setDirectory]=useState(),[production,setProduction]=useState(false)
  const [checking,check]=useState(true)
  const position=useRef(),returnTo=useRef(false),verified=useRef(false)
  const target=hdTarget||(workspaceScope?.project?{projectId:workspaceScope.project.id}:null)
  const scopeName=workspaceScope?.project?.name||workspaceScope?.customer?.display_name||''
  const lastTarget=useRef()
  const scrollTop=()=>{if(mount.current)mount.current.closest('.workspace')?.scrollTo({top:0})}

  const [details,setDetails]=useState(false)
  const [loadedQuery,setLoadedQuery]=useState('')
  const [tab,setTab]=useState('input')
  const employee=useRef(null)
  const [client]=useState(()=>connect(request)),[ctx,setCtx]=useState(),[mfa,setMfa]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
  const [query,setQuery]=useState(''),[list,setList]=useState([]),[more,setMore]=useState(false)
  const [original,setOriginal]=useState(),[doc,change]=useState(),[created,createMode]=useState(false)
  const [lib,setLib]=useState(),[selection,setSelection]=useState(),[names,setNames]=useState({})
  const [family,setFamily]=useState('sliding'),[source,setSource]=useState(),[filter,setFilter]=useState('draft')
  const retry=useRef(),creation=useRef(),mount=useRef(null),working=useRef(false)
  const meta=doc?.metadata,link=meta?.ecLink,x=doc?.excelOrder
  const dirty=(!!doc&&original?.doc!==doc)||(created&&!!(selection||names.customerName||names.projectName))
  const fresh=!!doc&&doc.excelOrder===original?.doc.excelOrder&&doc.items===original?.doc.items&&meta.glass===original.doc.metadata.glass&&meta.color===original.doc.metadata.color
  const readonly=!can('edit')||!original?.canEdit||original.state!=='draft'
  const hasSource=!!meta?.ecSource
  const update=d=>{setNote('');change(d)}
  const confirmClose=()=>!dirty||window.confirm(t('تجاهل التغييرات غير المحفوظة؟','Discard unsaved changes?'))
  const allowCreate=can('edit')&&ctx?.permissions?.includes('estimates.create')
  const hd=(op,args)=>client.call('studio.'+op,args)
  const isHinged=x&&!!(x.rules?.inputChoices?.kind||x.systemId?.startsWith('hinged'))
  useUnsavedChanges(dirty)
  useEffect(()=>{
    if(!active)return
    if(!hdTarget){lastTarget.current=null;return}
    if(lastTarget.current!==hdTarget){lastTarget.current=hdTarget;setSelection(null);setDetails(true)}
  },[active,hdTarget])
  useEffect(()=>{onHDResume?.(ctx&&doc?'#'+original.number+' · '+meta.projectName:ctx&&created?t('مسودة جديدة','New draft'):'')},[ctx,original?.number,meta?.projectName,created,onHDResume,t])
  useEffect(()=>{
    if(!active)return
    let cancelled=false
    async function restore(){
      try{
        const account=await client.resume()
        if(cancelled)return
        verified.current=true
        if(account)identify(account)
        else {setCtx(null);setMfa(false)}
      }catch(err){if(!cancelled)setError(t('تعذر استعادة الجلسة. تحقق من اتصال HD','Cannot restore session. Check the HD connection.'))}
      finally{if(!cancelled)check(false)}
    }
    if(!verified.current||client.linked||!ctx)restore()
    function onVisibility(){
      if(document.visibilityState==='visible'&&client.linked&&!working.current)restore()
    }
    document.addEventListener('visibilitychange',onVisibility)
    return ()=>{cancelled=true;document.removeEventListener('visibilitychange',onVisibility)}
  },[active,client])
  function identify(user){
    const identity=user.id||user.userId||user.email||user.user?.id||user.profile?.id||client.identity
    if(employee.current&&employee.current!==identity){close();setLib(null);setList([]);setDirectory(null);showScreen('home')}
    employee.current=identity
    setCtx(user)
  }
  function back(){
    if(!confirmClose())return false
    close();setNote('');setError('');showScreen('orders')
    if(!position.current){setProduction(false);setFilter('all');setQuery(scopeName);run(()=>browse(0,scopeName))}
    else returnTo.current=true
  }
  React.useLayoutEffect(()=>{
    if(!returnTo.current||doc||created||screen!=='orders')return
    returnTo.current=false
    const scroller=mount.current.closest('.workspace')

    const item=Array.from(mount.current.querySelectorAll('[data-estimate]')).find(b=>b.dataset.estimate===position.current?.id)
    if(item){const parent=item.closest('details');if(parent)parent.open=true;item.focus({preventScroll:true})}
    if(scroller)scroller.scrollTop=position.current?.top||0
  },[doc,created,screen])
  function home(){
    if(!confirmClose())return false
    close();setError('');setNote('');showScreen('home')
  }
  function go(key){
    if(key==='account'){showScreen(key);return}
    if(key==='library'){run(async()=>{if(!lib)await library();showScreen(key)});return}
    if(key.endsWith('.list')){run(async()=>{setDirectory(await client.call(key));showScreen(key)});return}
    position.current=null
    if(key==='new'){createMode(true);showScreen('orders');return}
    setProduction(key==='production')
    setFilter(key==='production'?'all':key)
    setQuery(scopeName)
    run(async()=>{await browse(0,scopeName);showScreen('orders')})
  }
  function openEstimate(id){
    position.current={top:mount.current.closest('.workspace')?.scrollTop||0,id:String(id)}
    run(async()=>{
      await receive(await hd('documents.get',{id}))
      if(production)setTab('output')
      scrollTop()
    })
  }
  function signOut(){
    if(!confirmClose())return false
    run(async()=>{
      await client.logout()
      setCtx(null);setLib(null);close();setList([]);setDirectory(null);setQuery('');showScreen('home')
      employee.current=null;position.current=null
    })
  }

  async function run(fn){
    if(working.current)return
    working.current=true;setBusy(true);setError('');setNote('')
    try{await fn()}catch(err){
      const code=err.message||'network'
      const msg={
        hold:t('تحقق من الاعتمادات والمقاسات الأصلية','Check approvals and raw measurements'),
        stale:t('تغيّر أمر التشغيل. راجع المقاسات من جديد','Work order changed. Review the measurements again.'),
        duplicate_opening:t('تم استيراد الفتحات من قبل','Openings already imported'),
        invalid_credentials:t('راجع بيانات دخول HD','Check HD sign-in details'),
        invalid_dimensions:t('راجع العرض والارتفاع لكل فتحة','Check width and height on every row'),
        invalid_quantity:t('راجع عدد الفتحات','Check opening quantities'),
        revision_conflict:t('تغيّر المستند على HD. أعد فتحه بعد نسخ تعديلاتك','HD changed. Copy your edits before reopening.'),
        forbidden:t('لا توجد صلاحية على HD','HD permission required'),
        invalid_item:t('راجع بيانات الفتحات','Check opening details'),
        missing_rules:t('يلزم اختيار نظام وحالة الأوردر من HD','Select an HD system and order case'),
        session_changed:t('تغيّر حساب HD، أعد فتح مساحة العمل','HD account changed. Reopen the workspace.'),
        not_linked:t('تم تسجيل الخروج من HD','Signed out from HD'),
        hd_unavailable:t('تعذر الاتصال بـ HD','HD connection unavailable'),
        login_required:t('انتهت جلسة HD','HD session ended')
      }
      if(['not_linked','session_changed','login_required','invalid_session','refresh_token_not_found','session_not_found'].includes(code)){setCtx(null);setMfa(false)}
      setError(msg[code]||code)
    }finally{setBusy(false);working.current=false}
  }
  async function browse(offset=0,search=query){
    const result=await hd('documents.list',{search,offset})
    setList(old=>offset?old.concat(result.items):result.items)
    setMore(result.items.length===50);setLoadedQuery(search)
  }
  async function library(){
    const result=await hd('library.get')
    const index=libraryIndex(await unpack(result.contentGzip64))
    setLib({...index,revision:result.revision})
    return index
  }
  async function receive(r){
    const data=await unpack(r.contentGzip64)
    if(!data?.metadata||!r.id)throw Error('invalid_response')
    if(original?.id!==r.id){setTab('input');setDetails(!!hdTarget&&!data.metadata.ecLink)}
    setOriginal({id:r.id,state:r.state,number:r.number,revision:r.revision,canEdit:r.canEdit,doc:data})
    setList(old=>old.map(item=>item.id===r.id?{...item,revision:r.revision,state:r.state,projectName:data.metadata.projectName,customerName:data.metadata.customerName,
      itemCount:data.excelOrder?.rows?.length??data.items?.length??item.itemCount}:item))
    change(data);setSource(null);createMode(false);setSelection(null);retry.current=null
    if(data.excelOrder)setFamily(data.excelOrder.rules?.inputChoices?.kind?'hinged':'sliding')
    if(!lib&&ctx?.permissions?.includes('library.read'))await library()
    return data
  }
  function signIn(e){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    e.currentTarget.reset()
    run(async()=>{
      const user=await client.login(form.get('email')?.trim(),form.get('password'),form.get('otp')?.trim())
      setMfa(!user)
      if(!user)return
      verified.current=true
      identify(user)
      if(!doc&&!created)showScreen('home')
    })
  }
  function close(){
    change(null);setOriginal(null);setSelection(null);setSource(null);createMode(false);setNames({})
    retry.current=null;creation.current=null
  }
  async function create(){
    const metadata={date:new Date().toLocaleDateString('sv-SE'),projectName:(selection?.projectName||names.projectName||'').trim(),customerName:(selection?.customerName||names.customerName||'').trim()}
    if(selection)metadata.ecLink=selection
    const key=JSON.stringify(metadata)
    if(creation.current?.key!==key)creation.current={key,id:uuid()}
    await receive(await hd('documents.create',{id:creation.current.id,metadata}))
  }
  function bind(p){
    setSource(null)
    const data={...meta,ecLink:p}
    if(p){
      data.ecOriginalNames??={customerName:meta.customerName,projectName:meta.projectName}
      data.customerName=p.customerName;data.projectName=p.projectName
    }else if(meta.ecOriginalNames)Object.assign(data,meta.ecOriginalNames)
    update({...doc,metadata:data})
  }
  function changeSheet(fields){update({...doc,excelOrder:{...x,...fields}})}
  function beginSheet(){
    const rules=lib[family]
    changeSheet({rules,systemId:'',orderCase:'',rows:[],dimensionBasis:'site_opening'})
  }
  const sourcePath=p=>'/projects/'+p.projectId+'/orders/'+p.orderId+'/hd/source?worksheet='+encodeURIComponent(x?.systemId||'')
  async function save(){
    if(x&&(!x.systemId||!x.orderCase))throw Error('missing_rules')
    if(meta.ecSource&&meta.ecSource!==original.doc.metadata.ecSource){
      const latest=await request(sourcePath(link))
      if(latest.revision!==meta.ecSource.revision)throw Error('stale')
    }
    if(retry.current?.doc!==doc)retry.current={doc,args:{id:original.id,baseRevision:original.revision,requestKey:uuid(),patchGzip64:await gzip({patch:edits(original.doc,doc)})}}
    const result=await hd('documents.save',retry.current.args)
    if(result.id!==original.id||result.revision<=original.revision)throw Error('revision_conflict')
    const saved=await receive(result)
    if((saved.metadata.ecLink?.projectId||null)!==(link?.projectId||null)||saved.metadata.ecLink?.customerId!==link?.customerId||saved.metadata.ecLink?.orderId!==link?.orderId||saved.metadata.ecSource?.revision!==meta.ecSource?.revision)throw Error('link_verification_failed')
    setNote(t('تم الحفظ في HD','Saved in HD')+' · R'+result.revision)
  }
  const sectionName=screen==='orders'?t('أوردرات HD','HD orders'):screen==='library'?t('المكتبة','Library'):screen==='account'?t('الحساب','Account'):t('الدليل','Directory')
  useSectionBack(active&&ctx&&screen!=='home'?sectionName:null,()=>busy?false:home(),3)
  useSectionBack(active&&ctx&&(doc||created)?t('المقايسة','Worksheet'):null,()=>busy?false:back(),4)
  const visible=list.filter(o=>filter==='all'||o.state===filter)
  return <section ref={mount} className="hd-studio" aria-busy={busy}>
    <div className="hd-tools hd-heading"><div><strong>HENDASA</strong> <b>{t('هندسة التخصيمات','Deduction Studio')}</b></div>
      {hdTarget&&<button type="button" disabled={busy} onClick={onReturnEC}>{t('العودة لأمر التشغيل','Back to work order')} · {hdTarget.orderNumber}</button>}
      {ctx&&screen!=='home'&&<button type="button" disabled={busy} onClick={home}>{t('لوحة تحكم HD','HD dashboard')}</button>}
      {ctx&&(doc||created)&&<button className="hd-back" disabled={busy} onClick={back}>{t('→ العودة للأوردرات','← Back to orders')}</button>}
      {lib&&ctx&&<button disabled={busy} onClick={()=>run(library)}>↻ {t('المكتبة','Library')} · R{lib.revision}</button>}
      {busy&&<span role="status">{t('جارٍ الاتصال…','Connecting…')}</span>}
      {ctx&&<button disabled={busy} onClick={signOut}>{t('خروج من HD','Sign out of HD')}</button>}
    </div>
    {error&&<p role="alert" className="hd-warn">{error}</p>}
    {note&&<p role="status">{note}</p>}
    {checking?<p role="status">{t("جارٍ التحقق من الحساب…","Checking account…")}</p>:!ctx?<form className="hd-login hd-box" onSubmit={signIn}>
      <h3>{t('دخول الموظفين','Employee sign-in')}</h3>
      <p>{t('استخدم حساب هندسة التخصيمات لفتح الأوردرات والمكتبة مباشرة.','Use your HD account to open the shared orders and library.')}</p>
      {mfa?<label>{t('رمز التحقق','Authenticator code')}<input name="otp" inputMode="numeric" required autoComplete="one-time-code" /></label>:<>
      <label>{t('البريد الإلكتروني','HD email')}<input dir="ltr" type="email" name="email" required autoComplete="username"/></label>
      <label>{t('كلمة المرور','HD password')}<input dir="ltr" type="password" name="password" required autoComplete="current-password"/></label></>}
      <button className="primary" disabled={busy}>{t('تسجيل الدخول','Sign in to HD')}</button>
      {mfa&&<button type="button" onClick={()=>setMfa(false)}>{t('رجوع','Back')}</button>}
    </form>:<fieldset disabled={busy} className="hd-stack">
      {!client.linked&&<small>{t('جلسة محلية فقط. اربط الحساب من خادم EC المحلي أو عبر HTTPS لتذكره على الأجهزة الأخرى','Local session only. Connect on the EC server or over HTTPS to remember this account on other devices.')}</small>}
      {screen==='home'&&<HDHome {...{ctx,t,go,allowCreate,lib}} linked={client.linked} target={hdTarget?.orderNumber||scopeName}/>}
      {screen==='account'&&<section className="hd-box hd-stack">
        <h2>{t('حسابي','My account')}</h2><bdi>{hdText(ctx.displayName||ctx.name||ctx.user?.displayName||ctx.email||ctx.user?.email||ctx.profile)}</bdi>
        {client.linked&&<p>{t('الحساب مرتبط بمستخدم EC. الخروج يفصل الربط على جميع أجهزتك.','Connected to this EC user. Signing out disconnects HD across your EC devices.')}</p>}
        <button type="button" onClick={signOut}>{t('تغيير الحساب','Switch account')}</button></section>}
      {screen==='library'&&lib&&<HDLibrary {...{lib,t}}/>}
      {screen.endsWith('.list')&&directory&&<HDDirectory data={directory} t={t}/>}
      {screen==='orders'&&!doc&&!created&&<><h2>{t("عرض المقايسات","Aluminium estimates")}</h2>
        <div className="hd-tools">
          <input type="search" placeholder={t('رقم الأوردر أو العميل أو المشروع','Order number, customer or project')} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')run(()=>browse())}}/>
          <button onClick={()=>run(()=>browse())}>{t('بحث','Search')}</button>
          <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="draft">{t('المسودات','Drafts')}</option><option value="all">{t('الكل','All')}</option><option value="archived">{t('الأرشيف','Archived')}</option></select>
          {allowCreate&&<button className="primary" onClick={()=>{position.current=null;createMode(true);setError('')}}>+ {t('أوردر جديد','New order')}</button>}
        </div>
        <Estimates {...{list,visible,t,more}} open={openEstimate}/>
        {more&&<button onClick={()=>run(()=>browse(list.length,loadedQuery))}>{t('عرض المزيد','Load more')}</button>}
      </>}
      {created&&<><h3>{t('مسودة جديدة في HD','New HD draft')}</h3>
        <ProjectLink key={[target?.projectId,target?.orderId].join(':')} {...{selection,setSelection,request,t}} initial={target}/>
        {!selection&&<div className="hd-fields">{['customerName','projectName'].map((key,i)=><label key={key}>{i?t('المشروع','Project'):t('العميل','Customer')}<input value={names[key]||''} maxLength={200} onChange={e=>setNames({...names,[key]:e.target.value})}/></label>)}</div>}
        <div className="hd-tools"><button className="primary" disabled={!selection&&!(names.customerName?.trim()&&names.projectName?.trim())} onClick={()=>run(create)}>{t('إنشاء في HD','Create in HD')}</button><button onClick={back}>{t('إلغاء','Cancel')}</button></div>
      </>}

      {doc&&<>
        <div className="hd-tools">

          <strong>#{original.number} · R{original.revision} {dirty?' *':''}</strong>
          <span>{meta.customerName} · {meta.projectName}</span>
          {readonly?<b>{t('للقراءة فقط','Read only')}</b>:<button className="primary" onClick={()=>run(save)}>{t('حفظ وحساب في HD','Save & calculate in HD')}</button>}
        </div>
        <div className="hd-fields">{['customerName','projectName','glass','color'].map((k,i)=><label key={k}>{[t('اسم العميل','Customer'),t('اسم المشروع','Project'),t('وصف الزجاج','Glass description'),t('لون القطاع','Profile colour')][i]}
            <input value={hdText(meta[k])} disabled={readonly||!!link&&i<2} maxLength={200} onChange={e=>update({...doc,metadata:{...meta,[k]:e.target.value}})}/></label>)}</div>
        {x?.dimensionBasis?.startsWith('historical')&&<small className="hd-warn">{x.dimensionBasis==='historical_frame_input'?t('أمر قديم بمقاسات الحلق النهائي. لا تخصم مرة أخرى.','Historical frame sizes. Do not deduct again.'):t('أمر قديم بمقاسات أعيد تكوينها. راجع الأصل.','Reconstructed opening sizes. Check the original.')}</small>}
        <section className="hd-box">
          <button aria-expanded={details} onClick={()=>setDetails(!details)}>{details?'▾':'▸'} {t('ربط المقايسة','Link estimate')} · {labelFor(link)||t('بدون ربط','Unlinked')}</button>
          {details&&<>
          <label>{t('تاريخ المقايسة','Estimate date')}<input type="date" value={meta.date||''} disabled={readonly} onChange={e=>update({...doc,metadata:{...meta,date:e.target.value}})}/></label>
          {!readonly&&!hasSource&&<>
            <ProjectLink key={[target?.projectId,target?.orderId].join(':')} {...{selection,setSelection,request,t}} initial={target}/>
            <div className="hd-tools">
              <button disabled={!selection} onClick={()=>bind(selection)}>{t('ربط بالمشروع والعميل','Link project & customer')}</button>
              {link&&<button onClick={()=>bind(null)}>{t('إلغاء الربط','Unlink')}</button>}
            </div>
          </>}
          {hasSource&&<p>{t('مقاسات معتمدة من أمر التشغيل','Approved work order measurements')} · {link?.orderNumber} · {meta.ecSource.rows.length}</p>}
          </>}
        </section>
        <div className="hd-tools hd-tabs">
          {[['input','الإدخال والبنود','Input & items'],['system','إعداد السيستم والربط','System & linking'],['output','الإنتاج والتقارير','Production & reports']].map(([id,ar,en])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{t(ar,en)}</button>)}
          {doc.serverSchedule?.issues?.length>0&&fresh&&<button onClick={()=>setTab('output')}>{t('ملاحظات','Issues')} · {doc.serverSchedule.issues.length}</button>}
        </div>
        {!x&&!doc.items?.length&&!readonly&&lib&&<div className="hd-tools">
          <select aria-label="HD" value={family} onChange={e=>setFamily(e.target.value)}><option value="sliding">{t('جرار','Sliding')}</option><option value="hinged">{t('مفصلي','Hinged')}</option></select>
          <button className="primary" disabled={!lib[family]} onClick={beginSheet}>{t('فتح جدول المقاسات','Start worksheet')}</button>
        </div>}
        {x&&(tab==='system'||!x.systemId||!x.orderCase)&&<div className="hd-fields">
          <label>{t('النظام','System')} · {isHinged?t('مفصلي','Hinged'):t('جرار','Sliding')}
            <select disabled={readonly||!x.rules||hasSource} value={x.systemId||''} onChange={e=>{
              if(!e.target.value)return
              if(x.systemId&&x.systemId!==e.target.value){
                if(!window.confirm(t('تغيير النظام وإعادة اختيار القطاعات؟','Change system and reset profile assignments?')))return
                changeSheet({systemId:e.target.value,parameters:{},cutProfiles:{}})
              }else changeSheet({systemId:e.target.value})
              setSource(null)
            }}><option value="">—</option>{x.rules?.systems?.map(s=><option key={s.id} value={s.id} disabled={s.complete===false}>{s.name}</option>)}</select>
          </label>
          <label>{t('نوع الأوردر','Order case')}<select disabled={readonly||!x.rules} value={x.orderCase||''} onChange={e=>changeSheet({orderCase:e.target.value})}>
            <option value="">—</option>{x.rules?.orderCases?.map(s=><option key={s}>{s}</option>)}</select></label>
        </div>}
        {lib&&x&&tab==='system'&&<Materials {...{lib,t,x,update,doc,readonly}}/>}
        {x&&!x.dimensionBasis?.startsWith('historical')&&link?.orderId&&!hasSource&&!readonly&&can('release')&&<>
          <div className="hd-tools"><button disabled={!x.systemId||!x.orderCase||!link.customerId} onClick={()=>run(async()=>setSource(await request(sourcePath(link))))}>{t('مراجعة مقاسات أمر التشغيل','Review work order measurements')} · {link.orderNumber}</button></div>
          {!!source?.holds?.length&&<div className="hd-warn">{t('تعذر الاستيراد','Import on hold')} · {source.holds.map(k=>({
            mapping:t('أكد ربط القطاعات والزجاج في المراجعة الهندسية لأمر التشغيل','Confirm HD profiles and glass in Work order → Engineering review'),mixed_systems:t('افصل الأنظمة في أوامر مستقلة','Separate mixed systems before import'),started:t('بدأ التنفيذ، استخدم ملحقًا','Work started. Use an appendix'),approvals:t('راجع الاعتمادات والمعاينة','Check approvals and survey'),base_order:t('يلزم أمر مفرج عنه','Release required'),subframe:t('راجع الخصومات والحلق المساعد','Check deductions and subframe'),case:t('تكوين غير مدعوم','Unsupported configuration'),dimensions:t('مقاسات ناقصة','Missing dimensions')
          }[k]||k)).join(' · ')}</div>}
          {!!source?.rows?.length&&<div className="hd-box">
            {source.excluded>0&&<small>{t('صفوف خارج هذه الورقة','Rows outside this worksheet')} · {source.excluded}</small>}
            <strong>{t('مقاسات الموقع قبل الخصم · سم','Raw site measurements · cm')} · {source.system} → {x.rules?.systems?.find(s=>s.id===x.systemId)?.name}</strong>
            <div className="hd-grid"><table><tbody>{source.rows.map(r=><tr key={r.rowId}><td>{r.tag}</td><td>{r.location}</td><td>{r.system}</td><td>{cm(r.survey.width)} × {cm(r.survey.height)}</td><td>× {r.quantity}</td><td>{r.specifications.join(' · ')}</td></tr>)}</tbody></table></div>
            <button onClick={()=>run(()=>{
              if(!window.confirm(t('تأكيد توافق الفتحات مع النظام المحدد وإضافتها للمسودة؟','Confirm all openings match the selected system and append to this draft?')))return
              if(source.family&&source.family!==(isHinged?'hinged':'sliding'))throw Error(t('طريقة الفتح غير متوافقة','Incompatible opening family'))
              if(source.projectId!==link.projectId||source.orderId!==link.orderId||source.customerId!==link.customerId)throw Error('stale')
              const target=x.rules?.systems?.find(s=>s.id===x.systemId)
              if(!target||(source.worksheet?source.worksheet!==target.id:source.system&&target.name?.trim().toLowerCase()!==source.system.trim().toLowerCase()))throw Error(t('اختر نظام هندسة المطابق للمواصفات','Choose the matching HD system before import'))
              const rows=fromEC(source,x.rows,newRow(x))
              if(rows.length>1000)throw Error('item_limit')
              update({...doc,metadata:{...meta,customerName:source.customerName,projectName:source.projectName,ecSource:source},excelOrder:{...x,rows}})
              setSource(null)
            })}>{t('إضافة المقاسات للجدول','Append measurements')}</button>
          </div>}
        </>}
        {tab==='output'&&fresh&&<Schedule {...{doc,t}}/>}
        {(x||!!doc.items?.length)&&<Worksheet key={original?.id} {...{doc,t,readonly,update,fresh}}/>}
        {!fresh&&<small>{t('احفظ لحساب المقاسات الجديدة على HD','Save to calculate updated dimensions in HD.')}</small>}

      </>}
    </fieldset>}
  </section>
}
