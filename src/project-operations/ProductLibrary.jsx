import {useState,useEffect} from 'react'
import {Dialog} from '../certificates/shared.jsx'
import {useOperationsApi} from './shared.jsx'
import {Picker} from './HendasaMaterials.jsx'
import {Drawing} from './HendasaGrid.jsx'
import './product-library.css'

export const productChoices=t=>[
 ['aluminum_window',t('شباك ألومنيوم','Aluminum window')+' · HD','windows'],
 ['aluminum_door',t('باب ألومنيوم','Aluminum door')+' · HD','doors'],
 ['shutter',t('شيش حصيرة','Rolling shutter')+' · EC','roller_shutters'],
 ['flyscreen',t('سلك مستقل','Flyscreen')+' · EC','flyscreens'],
 ['handrail',t('درابزين','Handrail')+' · EC','railings'],
 ['',t('فئة أخرى','Other category')+' · EC','']
]
export const fromHD=kind=>kind==='aluminum_window'||kind==='aluminum_door'
export const hdManaged=new Set(['system','profile','profile_brand','infill','glass_type','glass_thickness','glass_color','glazing','outside_glass','outside_thickness','inside_glass','inside_thickness','interlayer','layers','spacer_thickness','cavity','frame','threshold','hinge','handle','roller','lock','lock_brand','lock_left','lock_right','central_lock_handle','cylinder','closer','accessories','screen','screen_type','screen_leaves','leaves','fixed_panels'])
const locationKeys=new Set(['quantity','width_mm','height_mm','depth_mm','tag','floor','room','drawing_ref','building','responsible','priority','required_date','site_notes','workshop_notes','measurement_status','color','finish','subframe','viewing','perimeter','trim_type','trim_size_cm'])
export function productUpdate(row,kind,t,configuration){
 const category=productChoices(t).find(x=>x[0]===kind)?.[2]||''
 const switched=row.technical.product_kind!==kind
 const keep=key=>!switched||locationKeys.has(key)&&(!['subframe','viewing','perimeter','trim_type','trim_size_cm'].includes(key)||fromHD(kind))
 const technical=Object.fromEntries(Object.keys(row.technical).filter(k=>!keep(k)).map(k=>[k,null]))
 if(fromHD(kind)){
   for(const key of hdManaged)if(key!=='system')technical[key]=null
   if(!row.technical.viewing)technical.viewing='Inside'
 }
 return {category,system:configuration?.system||'',technical:{...technical,product_kind:kind||null,hd_selection:null,...configuration?.technical}}
}
export function useECOptions(request){
 const [rows,set]=useState([])
 useEffect(()=>{if(!request)return;const c=new AbortController()
 request('/product-options',{signal:c.signal}).then(r=>{if(!c.signal.aborted&&Array.isArray(r))set(r)}).catch(()=>set([]))
 return()=>c.abort()},[request])
 return rows
}
export function ecOptions(rows,key,kind){
 const group=({mounting:'rail_bases',handrail_profile:'top_rails',accessories:'accessories',screen_material:'flyscreens',screen_configuration:'flyscreens'})[key]||
  (kind==='shutter'&&['shutter_slat','shutter_box','shutter_axle','motor_model','motor_brand','end_spec','guide_spec','hanger_spec','profile'].includes(key)?'shutters':
  kind==='handrail'&&['profile','anchors','base_shoe','gaskets'].includes(key)?'handrails':kind==='flyscreen'&&key==='profile'?'flyscreens':'')
 return group?rows.filter(r=>r.category===group).map(r=>[r.code,r.label].filter(Boolean).join(' · ')):[]
}
function useLocal(request,url){
 const [result,set]=useState({})
 useEffect(()=>{
   const c=new AbortController()
   if(url)request(url,{signal:c.signal}).then(data=>{if(!c.signal.aborted)set({url,data})}).catch(e=>{if(!c.signal.aborted)set({url,error:e.message})})
   return()=>c.abort()
 },[url,request])
 return url&&result.url===url?result:{}
}
function Status({result,t}){
 return result.error?<p role="alert">{result.error}</p>:!result.data?<small>…</small>:null
}
export function HDDirectory({api,user,t}){
 const request=useOperationsApi(api,user?.certificate_session)
 const [open,toggle]=useState(false),[id,choose]=useState('')
 const available=useLocal(request,open?'/hendasa/catalogues':'')
 const project=available.data?.find(p=>String(p.id)===id)||available.data?.[0]
 return <details onToggle={e=>toggle(e.currentTarget.open)}><summary>{t('مكتبة هندسة · القطاعات والزجاج والإكسسوارات','HD library · Profiles, glass and accessories')}</summary>
 {open&&<div className="pc-stack ec-products"><Status result={available} t={t}/>
 {available.data?.length===0&&<small>{t('لا يوجد مشروع مرتبط تمت مزامنته ضمن صلاحياتك','No synchronized HD project within your access')}</small>}
 {project&&<><label>{t('المشروع','Project')}<select value={project.id} onChange={e=>choose(e.target.value)}>{available.data.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name} · R{p.revision}</option>)}</select></label>
 <MaterialDirectory key={project.id} path={'/projects/'+project.id} {...{request,t}}/></>}</div>}
 </details>
}
function MaterialDirectory({path,request,t}){
 const [kind,choose]=useState('profile'),[q,search]=useState(''),[query,set]=useState(''),[system,pick]=useState('')
 const catalog=useLocal(request,path+'/hendasa/worksheets?profiles=1')
 useEffect(()=>{const timer=setTimeout(()=>set(q),200);return()=>clearTimeout(timer)},[q])
 const result=useLocal(request,path+'/hendasa/materials?'+new URLSearchParams({kind,q:query,system}))
 return <>
 <div className="pc-toolbar">
 <select aria-label={t('الخامة','Material')} value={kind} onChange={e=>{choose(e.target.value);pick('')}}>
 {['profile','glass','accessory','set'].map((k,i)=><option key={k} value={k}>{t(['القطاعات','الزجاج والتكوينات','الإكسسوارات','المجموعات'][i],['Profiles','Glass and recipes','Accessories','Sets'][i])}</option>)}</select>
 {kind==='profile'&&<select aria-label={t('النظام','System')} value={system} onChange={e=>pick(e.target.value)}><option value="">{t('كل الأنظمة','All systems')}</option>{catalog.data?.profiles?.map(p=><option key={p.family+p.name} value={p.name}>{p.name} · {p.family}</option>)}</select>}
 <input type="search" value={q} onChange={e=>search(e.target.value)} placeholder={t('بحث بالاسم أو الكود','Search name or code')}/></div>
 <Status result={result} t={t}/>{result.data?.length===0&&<small>{t('لا توجد نتائج','No matches')}</small>}
 <div className="ec-product-cards">{result.data?.map(m=><article key={m.id} title={m.id}><strong>{[m.code,m.name].filter(Boolean).join(' · ')}</strong><small>{[m.system,m.spec?.category||m.role,'R'+m.revision].filter(Boolean).join(' · ')}</small></article>)}</div>
 {result.data?.length===80&&<small>{t('أول ٨٠ نتيجة · حدد البحث للمزيد','First 80 matches · Refine your search for more')}</small>}</>
}
const description=m=>[m?.code,m?.name].filter(Boolean).join(' · ')
export function ProductSelect({row,t,onChange,disabled=false}){
 return <select aria-label={t('المنتج','Product')} className="ec-product-select" value={row.technical?.product_kind||''} disabled={disabled} onChange={e=>onChange(e.target.value)}>
 {productChoices(t).map(([v,text])=><option key={v} value={v}>{text}</option>)}</select>
}
export function HDConfiguration({kind,rows,request,path,t,close,apply}){
 const catalog=useLocal(request,path+'/hendasa/worksheets?profiles=1'),tech=rows[0].technical||{}
 const prior=tech.hd_selection
 const [sheet,choose]=useState(prior?.worksheet||''),[system,pick]=useState(prior?.materials.frame.system||'')
 const [selected,set]=useState(prior?.materials||{}),[problem,report]=useState(null)
 const [leaves,leaf]=useState(tech.leaves??1),[panels,fixed]=useState(tech.fixed_panels??0)
 const [screen,mesh]=useState(['Fixed','Sliding','Inset hinged leaf'].includes(tech.screen)?tech.screen:tech.screen==='ثابت'?'Fixed':'')
 const [count,quantity]=useState(tech.screen_leaves||1),[locks,bind]=useState(prior?.locks||{})
 const [confirmed,confirm]=useState(false),[sketch,show]=useState(false)
 const current=catalog.data?.systems.find(x=>x.id===sheet&&x.complete!==false),family=current?.family
 const profiles=catalog.data?.profiles?.filter(x=>x.family===family)||[]
 const ready=current&&profiles.some(p=>p.name===system)
 const needs=['frame',...(Number(leaves)>0?['leaf']:[]),...(Number(panels)>0?['fixed']:[]),...(screen?['screen']:[]),'glass']
 const extras=Object.keys(selected).filter(k=>k.startsWith('accessory'))
 const next=Array.from({length:10},(_,i)=>'accessory'+i).find(k=>!selected[k])
 const lockNames=family==='sliding'&&Number(leaves)>=2?['lock_right','lock_left',...(Number(leaves)>2?['central_lock_handle']:[])]:[]
 const valid=ready&&confirmed&&[leaves,panels,...(screen?[count]:[])].every(v=>v!==''&&Number.isSafeInteger(+v)&&+v>=0)&&(+leaves+ +panels>0)&&(!screen||+count>0)&&
   (screen!=='Inset hinged leaf'||family==='hinged'&&+leaves>0)&&needs.every(k=>selected[k])&&lockNames.every(k=>selected[locks[k]])
 function reset(){set({});bind({});confirm(false);report(null)}
 function save(){
   if(!valid)return
   const materials=Object.fromEntries([...needs,...extras].map(k=>{const {id,revision,name,code,system}=selected[k];return [k,{id,revision,name,code,system}]}))
   const hd_selection={worksheet:sheet,revision:catalog.data.revision,project:Number(path.split('/').pop()),name:current.name,family,materials,locks:Object.fromEntries(lockNames.map(k=>[k,locks[k]]))}
   const category=productChoices(t).find(c=>c[0]===kind)[2]
   apply({system:'hd-route-'+category+'-'+(+leaves?family:'fixed'),technical:{hd_selection,profile:system,infill:description(materials.glass),accessories:extras.map(k=>description(materials[k])).join(' / '),
     leaves:+leaves,fixed_panels:+panels,screen:screen||'لا',screen_leaves:screen?+count:null,screen_type:description(materials.screen),panel_counts:null,
     ...Object.fromEntries(['lock_left','lock_right','central_lock_handle'].map(k=>[k,description(selected[hd_selection.locks[k]])]))}})
 }
 return <Dialog wide {...{t}} onClose={close} title={productChoices(t).find(c=>c[0]===kind)[1]+' · '+rows.length}>
 <div className="pc-stack ec-products"><Status result={catalog} t={t}/>
 {catalog.data&&!catalog.data.systems.length&&<p role="alert">{t('لا توجد مكتبة متزامنة لهذا المشروع. راجع ربط هندسة.','No synchronized catalogue for this project. Check the HD link.')}</p>}
 {!!catalog.data?.systems.length&&<>
 <div className="ec-product-fields">
 <label>{t('ورقة حساب هندسة','HD calculation worksheet')} · R{catalog.data.revision}<select value={sheet} onChange={e=>{choose(e.target.value);pick('');mesh('');reset()}}><option value="">—</option>
 {catalog.data.systems.map(s=><option key={s.id} value={s.id} disabled={s.complete===false}>{s.name} · {s.family}</option>)}</select></label>
 <label>{t('نظام القطاعات في هندسة','HD profile system')}<select disabled={!current} value={system} onChange={e=>{pick(e.target.value);reset()}}><option value="">—</option>
 {profiles.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}</select></label></div>
 {ready&&<>
 <div className="ec-product-fields">
 <label>{t('الضلف المتحركة','Moving leaves')}<input type="number" min="0" value={leaves} onChange={e=>leaf(e.target.value)}/></label>
 <label>{t('الثوابت','Fixed panels')}<input type="number" min="0" value={panels} onChange={e=>fixed(e.target.value)}/></label>
 <label>{t('السلك','Flyscreen')}<select value={screen} onChange={e=>mesh(e.target.value)}><option value="">{t('بدون','None')}</option><option value="Fixed">{t('ثابت','Fixed')}</option><option value="Sliding">{t('جرار','Sliding')}</option>{family==='hinged'&&<option value="Inset hinged leaf">{t('ضلفة داخل ضلفة مفصلية','Leaf inside hinged leaf')}</option>}</select></label>
 {screen&&<label>{t('عدد ضلف السلك','Screens per opening')}<input type="number" min="1" value={count} onChange={e=>quantity(e.target.value)}/></label>}
 </div>
 <div className="ec-product-fields">{[...needs,...extras,...(next?[next]:[])].map(k=><div key={k} data-hd-role={k}><Picker {...{request,path,t,report,system,family}} role={k.startsWith('accessory')?'accessory':k} value={selected[k]} onChange={m=>{set({...selected,[k]:m});report(null)}}/>
 {extras.includes(k)&&<button type="button" onClick={()=>{const copy={...selected};delete copy[k];set(copy);bind(Object.fromEntries(Object.entries(locks).filter(([,v])=>v!==k)))}}>{t('إزالة','Remove')}</button>}</div>)}</div>
 {!!lockNames.length&&<div className="ec-product-fields">{lockNames.map((k,i)=><label key={k}>{t(['تسكيك يمين','تسكيك شمال','يد القفل الوسطى'][i],['Right lock','Left lock','Central lock handle'][i])}<select value={locks[k]||''} onChange={e=>bind({...locks,[k]:e.target.value})}><option value="">{t('أضف إكسسواراً ثم اختره','Add and select an accessory')}</option>{extras.map(a=><option key={a} value={a}>{description(selected[a])}</option>)}</select></label>)}</div>}
 {tech.width_mm>0&&tech.height_mm>0&&<><label className="pc-check"><input type="checkbox" checked={sketch} onChange={e=>show(e.target.checked)}/>{t('رسم الفتحة','Opening sketch')}</label>
 {sketch&&<div style={{maxWidth:240}}><Drawing row={{F:tech.width_mm/10,G:tech.height_mm/10,H:leaves,B:tech.tag,fixedHeight:tech.fixed_height_mm/10,I:tech.fixed_position}} t={t}/></div>}</>}
 <label className="pc-check"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{t('تأكدت من توافق ورقة الحساب مع نظام القطاعات المحدد','I verified that this worksheet matches the selected profile system')}</label>
 </>}
 {ready&&screen==='Inset hinged leaf'&&+leaves===0&&<small role="alert">{t('يلزم وجود ضلفة مفصلية للسلك الداخلي','An inset screen requires a hinged leaf')}</small>}
 {problem&&<small role="alert">{problem.message}</small>}
 <div className="pc-toolbar"><button type="button" className="primary" disabled={!valid} onClick={save}>{t('تطبيق على التحديد','Apply to selection')} · {rows.length}</button><small>{t('تظل مقاسات كل فتحة وموقعها كما هي','Each opening keeps its own dimensions and location')}</small></div>
 </>}
 </div></Dialog>
}
