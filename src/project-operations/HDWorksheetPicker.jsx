import {useEffect,useState} from 'react'
import {Drawing} from './HendasaGrid.jsx'

// EC serves a revision of the project catalogue. Browsing and sketching never contact HD.
export default function HDWorksheetPicker({request,path,t,active,targets,apply}){
 const [catalog,set]=useState(null),[id,pick]=useState(''),[q,type]=useState('')
 const [problem,error]=useState(''),[show,toggle]=useState(false)
 const [roles,load]=useState([])
 useEffect(()=>{
   error('');set(null);pick('')
   const controller=new AbortController()
   request(path+'/hendasa/worksheets',{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)set(r)}).catch(e=>{if(!controller.signal.aborted)error(e.message)})
   return()=>controller.abort()
 },[path,request])
 const system=catalog?.systems.find(s=>s.id===id)
 useEffect(()=>{
   load([])
   if(!system)return
   const c=new AbortController()
   const timer=setTimeout(()=>{
     const params=new URLSearchParams({kind:'profile',system:system.name,q})
     request(path+'/hendasa/materials?'+params,{signal:c.signal}).then(r=>{if(!c.signal.aborted)load(r)}).catch(e=>{if(!c.signal.aborted)error(e.message)})
   },220)
   return()=>{c.abort();clearTimeout(timer)}
 },[request,path,system,q])
 const spec=active?.technical||{}
 return <div className="ec-hd-choice">
  <div className="pc-stack">
    <div className="pc-toolbar"><strong>HD {catalog?.revision?'· R'+catalog.revision:''}</strong>
     {problem?<span role="alert">{problem}</span>:catalog&&!catalog.systems.length?<span>{t('لا توجد مكتبة متزامنة لهذا المشروع. راجع ربط هندسة.','No synchronized catalogue for this project. Check the HD link.')}</span>:
      <select value={id} onChange={e=>pick(e.target.value)} aria-label={t('أنظمة هندسة','HD systems')}>
       <option value="">{t('اختر النظام','Choose system')}</option>
       {catalog?.systems.map(s=><option key={s.id} value={s.id} disabled={s.complete===false}>{s.name} · {s.family} · {s.id}</option>)}
      </select>}
     <label className="pc-check"><input type="checkbox" checked={show} onChange={e=>toggle(e.target.checked)}/>{t('رسم الفتحة','Opening sketch')}</label>
    </div>
    {system&&<>
      <div className="pc-toolbar"><button type="button" className="primary" disabled={!targets.length} onClick={()=>apply(system)}>{t('تطبيق النظام على التحديد','Apply system to selection')} · {targets.length}</button>
      <input type="search" value={q} onChange={e=>type(e.target.value)} placeholder={t('بحث في القطاعات','Search profiles')}/></div>
      <small>{system.descriptions?.join(' · ')}</small>
      <div className="ec-hd-chips">{roles.map(r=><span key={r.id}><bdi>{[r.code,r.name,r.role,'R'+r.revision].filter(Boolean).join(' · ')}</bdi></span>)}</div>
      <small>{t('يتم حفظ اسم النظام ضمن المواصفات. أكّد كود كل قطاع والزجاج في أمر التشغيل قبل الإرسال.','The profile specification records the system name. Confirm each profile code and glass in the work order before transfer.')}</small>
    </>}
  </div>
  {show&&(spec.width_mm>0&&spec.height_mm>0?<Drawing row={{F:spec.width_mm/10,G:spec.height_mm/10,H:spec.leaves,B:spec.tag,fixedHeight:spec.fixed_height_mm/10,I:spec.fixed_position}} t={t}/>:<small>{t('حدد فتحة بمقاسات','Select a measured opening')}</small>)}
 </div>
}