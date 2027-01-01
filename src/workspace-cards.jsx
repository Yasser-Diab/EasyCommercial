import {CustomerReport} from './customer-report.jsx'
import React,{useState,useEffect} from 'react'
import {LockKeyhole,Pin,PinOff,Eye,EyeOff,ArrowUp,ArrowDown,UsersRound,Building2,FileText,ReceiptText,FileCheck2,ClipboardList,PanelsTopLeft,Truck,Wallet,HardHat,ChartNoAxesCombined,Settings2,Plus,BookOpen,PackageCheck,ShieldCheck,Wrench,ChevronLeft,ChevronRight,ArrowLeft,ArrowRight,ContactRound,Search,FileSpreadsheet} from 'lucide-react'
import {useCertificateApi,useResource,useDebounce,queryString} from './certificates/shared.jsx'
import './workspace-cards.css'

const modules=[
 ['customers',UsersRound,'العملاء','Customers','ملفات العملاء والمشروعات','Customer files & projects'],
 ['offer',FileText,'عروض الأسعار','Price offers','الأسعار والمراجعات','Pricing & revisions','blue'],
 ['invoice',ReceiptText,'الفواتير','Invoices','الفواتير وحالات السداد','Billing & payment status','blue'],
 ['progress-certificates',FileCheck2,'المستخلصات','Certificates','المستخلصات و ISO-IPC','Certificates & ISO-IPC','violet'],
 ['project-operations',Building2,'المشروعات','Projects','جدول الكميات والفحوصات','BOQ & inspections'],
 ['work',ClipboardList,'أوامر التشغيل','Work orders','المقاسات والاعتمادات','Surveys & approvals','amber'],
 ['hd',PanelsTopLeft,'هندسة التخصيمات · HD','Hendasa · HD','المقايسات والقص والتصنيع','Estimates, cutting & production'],
 ['loading',Truck,'أوامر التحميل','Loading orders','الشحنات ومتابعة التحميل','Shipments & loading','amber'],
 ['delivery',PackageCheck,'أذون التسليم','Delivery notes','سجل شحنات السيارات','Vehicle shipment history','amber'],
 ['installation',Wrench,'التركيب','Installation','متابعة تركيب الفتحات','Site installation','blue'],
 ['statement',BookOpen,'كشف الحساب','Account statements','المعاملات والأرصدة','Transactions & balances','violet'],
 ['payments',Wallet,'الدفعات','Payments','التحصيلات والسداد','Collections & payments','violet'],
 ['contractor',HardHat,'المقاولون','Contractors','الأعمال والمستحقات','Work & dues','amber'],
 ['quantities',FileSpreadsheet,'الكميات المنتجة','Produced quantities','قياس الإنتاج','Production records','blue'],
 ['retentions',ShieldCheck,'المحتجزات','Retentions','الخصم والإفراج','Deductions & releases','violet'],
 ['analytics',ChartNoAxesCombined,'تقارير الأداء','Analytics','التحليلات وسجل العملاء','Analytics & customer history','blue'],
 ['entry',Plus,'ادخال جديد','New Entry','عروض الأسعار والفواتير','Offers & invoices'],
 ['inspections',ShieldCheck,'الفحص والاستلام','Inspections','طلبات الفحص واستلام الخامات','IR & MIR','violet'],
 ['progress',ChartNoAxesCombined,'متابعة التشغيل','Work progress','حالة الأوامر ومراحل التشغيل','Production stages & status','blue'],
 ['takeoff',FileSpreadsheet,'حصر الكميات','Quantity takeoff','التقارير والكميات','Schedule & reports','amber'],
 ['settings',Settings2,'الإعدادات','Settings','الشركة والمستخدمون','Company & users'],
 ['customer-data',ContactRound,'بيانات العميل','Customer details','التواصل وبيانات المشروعات','Contact & project settings','blue']
]
import {useCardView} from './card-view.jsx'
export const operationViews={inspections:'inspections',progress:'progress',takeoff:'quantities','project-operations':'projects',work:'projects',installation:'projects',hd:'fabrication',loading:'loading',delivery:'delivery'}
export const workspaceTitle=(key,en)=>modules.find(m=>m[0]===key)?.[en?3:2]
export function WorkspaceCards({prefsKey,canOpenTab,api,session,uiLanguage,scope,setScope,selectCustomer,canOps,canCert,canRetain,open,directory,entryDirty,resumeHD}){
 const en=uiLanguage==='en',t=(a,b)=>en?b:a,customer=directory&&scope?.customer
 const Next=en?ChevronRight:ChevronLeft,Arrow=en?ArrowRight:ArrowLeft
 const [term,setTerm]=useState(scope?.term||''),[offset,setOffset]=useState(scope?.offset||0)
 const [loaded,append]=useState(scope?.loaded||[])
 const request=useCertificateApi(api,session)
 const q=useDebounce(term)
 const directoryView=useCardView('customers',t)
 const modulesView=useCardView(directory?'customer-menu':'desktop',t,['default','name'])
 const options=useResource(request,directory&&!customer?'/customers'+queryString({q,offset,limit:25,...directoryView.params}):null)
 const projects=useResource(request,customer?'/projects'+queryString({customer_id:customer.id,all:1}):null)
 useEffect(()=>{
   if(options.data)append(previous=>[...previous.slice(0,offset),...options.data.slice(0,24)])
 },[options.data,offset])
 const items=q===term&&(!options.pending||offset)?loaded:[],project=scope?.project
 const [editing,edit]=useState(false)
 const [prefs,save]=useState(()=>{try{return JSON.parse(localStorage.getItem(prefsKey))||{}}catch{return {}}})
 const [notice,explain]=useState('')
 const {order=[],pinned=[],hidden=[]}=prefs
 const keys=Array.from(new Set([...order,...modules.map(m=>m[0])]))
 const locked=key=>!canOpenTab(key)
 const allowed=modules.filter(([key])=>directory?
    !['customers','entry','contractor','analytics','settings','quantities','retentions','progress','takeoff'].includes(key):
    !['entry','customer-data'].includes(key)&&(editing||!hidden.includes(key)))
 if(!directory)allowed.sort(([a],[b])=>Number(pinned.includes(b))-Number(pinned.includes(a))||keys.indexOf(a)-keys.indexOf(b))
 function update(next){save(next);try{localStorage.setItem(prefsKey,JSON.stringify(next))}catch{explain(t('تعذر حفظ التخصيص','Unable to save preferences'))}}
 function toggle(key,list,field){update({...prefs,[field]:list.includes(key)?list.filter(k=>k!==key):[...list,key]})}
 function move(key,target){
   if(!target||key===target)return
   const next=keys.filter(k=>k!==key)
   next.splice(keys.indexOf(target),0,key)
   update({...prefs,order:next,pinned:pinned.includes(target)?[...new Set([...pinned,key])]:pinned.filter(k=>k!==key)})
 }
 const shown=editing?allowed:modulesView.arrange(allowed,{name:m=>m[en?3:2],status:m=>locked(m[0])?'locked':'available'})
 const resume=entryDirty?'entry':canOps&&resumeHD?'hd':''
 return <section className="ec-cards" data-localized>
  {directory&&<div className="ec-cap">
   {canOpenTab('customer-report')&&canOps&&canRetain&&<CustomerReport {...{t,customer,project,request}} filters={{q:term,...directoryView.params}} locale={uiLanguage}/>}
   {customer?<><div>
     <h2>{customer.display_name}</h2><small>{customer.code}</small></div>
     <select aria-label={t('المشروع','Project')} value={project?.id||''} onChange={e=>setScope({...scope,project:projects.data?.find(p=>String(p.id)===e.target.value)})}>
       <option value="">{t('كل المشروعات','All projects')}</option>{project&&!projects.data&&<option value={project.id}>{[project.code,project.name].filter(Boolean).join(' · ')}</option>}{projects.data?.map(p=><option key={p.id} value={p.id}>{[p.code,p.name].filter(Boolean).join(' · ')}</option>)}
     </select></>:<><h2>{t('كل العملاء','All customers')}</h2><label className="ec-search"><Search size={18}/><input type="search" aria-label={t('بحث عن عميل','Find customer')} placeholder={t('الاسم أو كود العميل','Customer name or code')} value={term} onChange={e=>{setTerm(e.target.value);setOffset(0)}}/></label>
     <button type="button" onClick={()=>open('customer-data')}>{t('بيانات العملاء','Customer details')}</button></>}
  </div>}
  {(options.error||projects.error)&&<p role="alert">{(options.error||projects.error).message}</p>}
  {!directory&&<div className="ec-arrange">
    {resume&&<button className="ec-link" onClick={()=>open(resume,null,true)}>{t('متابعة','Resume')} · {resume==='hd'?resumeHD:workspaceTitle(resume,en)}<Arrow size={15}/></button>}
    {editing&&<button onClick={()=>update({})}>{t('استعادة الكل','Reset layout')}</button>}
    <button onClick={()=>edit(!editing)}><Settings2 size={15}/>{editing?t('تم','Done'):t('تخصيص سطح المكتب','Customize desktop')}</button>
  </div>}
  {directory&&!customer?directoryView.tools([['code',t('له كود','With code')],['missing',t('بدون كود','Without code')]],()=>{setOffset(0);append([])},t('كل العملاء','All customers')):
    !editing&&modulesView.tools([['available',t('متاح','Available')],['locked',t('مقفل','Locked')]],undefined,t('كل الشاشات','All screens'))}
  {notice&&<div role="status">{notice}</div>}
  {directory&&!customer?<>{options.pending&&<p role="status">{t('جارٍ البحث…','Searching…')}</p>}
   {!options.pending&&!options.error&&q===term&&!items.length&&<p>{t('لا يوجد عملاء مطابقون','No matching customers')}</p>}
   <div className="ec-tiles" data-layout={directoryView.layout}>{items.map(c=><button className="ec-tile" key={c.id} onClick={()=>selectCustomer({customer:c,term,loaded,offset})}><span><ContactRound/><Next/></span><strong>{c.display_name}</strong><small>{[c.code,c.alternate_name].filter(Boolean).join(' · ')}</small></button>)}</div>
   {options.data?.length===25&&<button disabled={q!==term} onClick={()=>setOffset(n=>n+24)}>{t('عرض المزيد','Load more')}</button>}</>:
   <div className="ec-tiles" data-layout={editing?"grid":modulesView.layout}>{!shown.length&&<p>{t("لا توجد شاشات مطابقة","No matching screens")}</p>}{shown.map(([key,Icon,ar,english,subAr,subEn,tone],i)=>{
     const pin=pinned.includes(key)&&!directory,hide=hidden.includes(key)&&!directory,lock=locked(key)
     const tools=[[pin?PinOff:Pin,pin?t('إلغاء التثبيت','Unpin'):t('تثبيت','Pin'),()=>toggle(key,pinned,'pinned')],
       [hide?Eye:EyeOff,hide?t('إظهار','Show'):t('إخفاء','Hide'),()=>toggle(key,hidden,'hidden')],
       [ArrowUp,t('تقديم','Earlier'),()=>move(key,allowed[i-1]?.[0]),!i],[ArrowDown,t('تأخير','Later'),()=>move(key,allowed[i+1]?.[0]),i===allowed.length-1]]
     return <div key={key} className={'ec-tile-box'+(hide?' ec-hidden-tile':'')} draggable={editing}
       onDragStart={e=>e.dataTransfer.setData('application/ec-card',key)}
       onDragOver={e=>{if(editing)e.preventDefault()}} onDrop={e=>{const src=e.dataTransfer.getData('application/ec-card');if(editing&&keys.includes(src))move(src,key)}}>
       <button type="button" data-nav-id={lock||editing?undefined:key} className={'ec-tile '+(tone||'')} disabled={lock} onClick={()=>{if(!editing)open(key,customer?scope:null)}}>
         <span><Icon/>{pin&&<Pin size={15}/>}{lock?<LockKeyhole aria-label={t('مقفل','Locked')}/>:<Next/>}</span>
         <strong>{t(ar,english)}</strong><small>{lock?t('يتطلب صلاحية الوصول','Access required'):t(subAr,subEn)}</small></button>
       {editing&&<div>{tools.map(([Glyph,label,click,disabled])=><button key={label} title={label} disabled={disabled} onClick={click}><Glyph size={15}/></button>)}</div>}
     </div>
   })}</div>}
 </section>
}
