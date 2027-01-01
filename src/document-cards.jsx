import {useDocumentAccess} from './employee-permissions.jsx'
import React,{useState,useEffect} from 'react'
import {FileText, ReceiptText, Pencil, Copy, Trash2, Settings2, Plus, Search, ArrowUpRight, SlidersHorizontal} from 'lucide-react'
import {useDebounce} from './certificates/shared.jsx'
import {CardServices,collectCards,cardScope,customerChoices,reportFile,reportRequest,useCardOutput} from './card-output.jsx'
import ReportStudio,{studioDefaults} from './report-studio.jsx'
import {currentUnit} from './project-operations/length-units.mjs'
import './document-cards.css'
import {useCardView} from './card-view.jsx'

export function CardAction({icon:Icon,label,onClick,danger,disabled,primary=false}) {
  return <button type="button" title={label} aria-label={label} className={'ec-action'+(danger?' danger':'')+(primary?' ec-open':'')}
    disabled={disabled} onClick={onClick}><Icon size={17} aria-hidden="true"/>{primary&&label}</button>
}

export function RecordCard({icon:Icon=FileText,number,title,subtitle,status,children,actions,onOpen,id}) {
  return <article className="ec-record" data-record={id} data-clickable={!!onOpen} onClick={event=>{
    if(event.target.closest('button,a,input,select,textarea,.ec-record-actions'))return
    const selection=window.getSelection()
    if(!selection?.isCollapsed&&event.currentTarget.contains(selection?.anchorNode))return
    onOpen?.()
  }}>
    <div className="ec-record-head"><Icon size={19} aria-hidden="true"/>{onOpen?<button type="button" className="ec-record-id" onClick={onOpen}><bdi>{number}</bdi></button>:<strong><bdi>{number}</bdi></strong>}
      {status&&<span className="ec-badge">{status}</span>}</div>
    <div className="ec-record-title"><strong><bdi>{title}</bdi></strong>{subtitle&&<small><bdi>{subtitle}</bdi></small>}</div>
    {children}
    <div className="ec-record-actions">{actions}</div>
  </article>
}
export function documentRef(doc){
  return doc.operation_no || String(doc.document_no||doc.id).padStart(6,'0')
}

export default function DocumentCards({api,kind,workflow,language,customer,project,view,setView,refreshKey,canDelete,canEdit,canCreate,onNew,onTools,onOpen,onEdit,onCopy,onDelete,saveStudioFile}){
  const t=(ar,en)=>language==='ar'?ar:en
  const [result,setResult]=useState(null),[error,setError]=useState(''),[pending,setPending]=useState(false)
  const [studio,setStudio]=useState(null)
  const services=React.useContext(CardServices)
  const {term='',offset=0}=view||{}
  const q=useDebounce(term)
  const cards=useCardView(kind,t,['numberDesc','newest','oldest','reference','project','customer'])
  const params=new URLSearchParams({type:workflow.documentType,cards:'1',offset,card_sort:cards.sort})
  if (workflow.documentStatus)params.set('status',workflow.documentStatus)
  if(cards.filter)params.set(workflow.documentStatus?'card_filter':'status',cards.filter)
  if (customer)params.set('party_id',customer.id)
  if (project)params.set('workspace_project',project.name)
  if(q.trim())params.set('q',q.trim())
  const query=params.toString()
  useEffect(()=>{
    if(term!==q)return
    let active=true
    setPending(true);setError('')
    api.request('/api/documents?'+query).then(data=>{
      if(!active)return
      if(!Array.isArray(data?.items))throw Error(t('يلزم تحديث خادم التطبيق لعرض البطاقات','Update the EasyCommercial server to load document cards'))
      if(!data.items.length && offset>0){setView({term,offset:Math.max(0,offset-24)});return}
      setResult({...data,query})
    }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setPending(false)})
    return ()=>{active=false}
  },[api,query,refreshKey,term,q])
  const initial=doc=>({language:doc.report_language||services.defaultReportLanguage||language,dimension:currentUnit()})
  const output=useCardOutput({t,kind,scope:cardScope(customer,project),choices:customerChoices(result?.items),batchDisabled:pending||result?.query!==query||term!==q||!result?.items?.length,
    all:(selected,signal)=>collectCards((page,count)=>{
      const filters=new URLSearchParams(query)
      filters.set('offset',count);filters.set('party_id',selected.id)
      return api.request('/api/documents?'+filters)
    },signal),
    async load(doc,format,signal){
      const post=(action,options)=>reportRequest(services,'report-studio/'+action,{type:kind,document_id:doc.id,...options},signal)
      const config=studioDefaults(await (await post('settings')).json(),initial(doc))
      const {stamp,revision}=await (await post('preview',{config,check_only:true})).json()
      const response=await post(format,{config,stamp,revision,issue:false})
      return reportFile(response,documentRef(doc)+'.'+format,doc.display_name||doc.customer_name,doc.project||(doc.card?.projects?.length===1?doc.card.projects[0]:''))
    }})
  const ready=result?.query===query && term===q
  const money=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
  const page=delta=>{setView({term,offset:offset+delta});document.querySelector('.ec-shell>.workspace')?.scrollTo(0,0)}
  return <section className="ec-cards ec-documents" data-localized>
    <div className="ec-cap"><div><h2>{kind==='invoice'?t('الفواتير','Invoices'):t('عروض الأسعار','Price offers')}</h2>
      </div>
      <label className="ec-search"><Search size={17}/><input type="search" dir="auto" value={term} aria-label={t('البحث في المستندات','Search documents')}
        placeholder={t('الرقم، العميل، المشروع، المبنى أو الوحدة','Number, customer, project, building or unit')} onChange={e=>setView({term:e.target.value,offset:0})}/></label>
      <button type="button" data-report-tools onClick={onTools}><SlidersHorizontal size={16}/>{t('أدوات التقارير','Report tools')}</button>
      {canCreate&&<button type="button" className="primary" onClick={onNew}><Plus size={16}/>{t('ادخال جديد','New Entry')}</button>}
    </div>
    {cards.tools(workflow.documentStatus?
      [['project',t('مرتبط بمشروع','With project')],['unassigned',t('بدون مشروع','Without project')]]:
      [['approved',t('معتمد','Approved')],['draft',t('مسودة','Draft')],['paid',t('مسدد','Paid')],['cancelled',t('ملغى','Cancelled')]],
      ()=>setView({term,offset:0}),workflow.documentStatus?t('كل العروض','All offers'):t('كل الحالات','All statuses'))}
    {output.controls}
    {studio&&<ReportStudio type={kind} id={studio.id} initial={initial(studio)} session={services.session}
      url={(services.apiBase||'').replace(/\/$/,'')+'/api/report-studio'} api={api} t={t} uiLanguage={language}
      save={saveStudioFile} onClose={()=>setStudio(null)}/>}
    {error&&<p role="alert">{error}</p>}
    {!ready&&!error&&<p role="status">{t('جارٍ تحميل المستندات…','Loading documents…')}</p>}
    {ready&&<><div className="ec-records" data-layout={cards.layout} aria-busy={pending}>
      {result.items.map(doc=>{
        const {projects,locations,locationCount,quantity,total}=doc.card
        const party={id:doc.party_id,display_name:doc.display_name||doc.customer_name,base_name:doc.base_name||doc.customer_name,category:doc.party_category}
        const open=()=>onOpen(doc,party)
        const places=locations.join(' / ')||doc.building_unit
        const status=({draft:t('مسودة','Draft'),approved:t('معتمد','Approved'),cancelled:t('ملغى','Cancelled'),paid:t('مسدد','Paid')})[doc.status]||doc.status
        return <RecordCard key={doc.id} id={doc.id} icon={kind==='invoice'?ReceiptText:FileText} number={documentRef(doc)}
          title={projects.join(' / ')||doc.project||party.display_name} subtitle={doc.project||projects.length?party.display_name:null}
          onOpen={()=>output.preview(doc)} status={status} actions={<>
            <div className="ec-export-row">
              <button type="button" className="ec-action" aria-label={t('إعدادات الإخراج','Report settings')} title={t('إعدادات الإخراج','Report settings')} onClick={()=>setStudio(doc)}>
                <Settings2 size={16}/>{t('الإعدادات','Settings')}
              </button>
              {output.actions(doc)}
            </div>
            <CardAction primary label={t('فتح','Open')} icon={ArrowUpRight} onClick={open}/>
            {canEdit&&<CardAction label={t('تعديل','Edit')} icon={Pencil} onClick={()=>onEdit(doc,party)}/>}
            {canCreate&&<CardAction label={t('نسخ إلى مستند جديد','Copy to new entry')} icon={Copy} onClick={()=>onCopy(doc,party)}/>}
            {canDelete&&<CardAction label={t('حذف المستند','Delete document')} icon={Trash2} danger onClick={()=>onDelete(doc)}/>}
          </>}>
          {places&&<div className="ec-places"><bdi>{places}</bdi>{locationCount>3&&<bdi> +{locationCount-3}</bdi>}</div>}
          <div className="ec-record-data"><span><small>{doc.entry_date?.slice(0,10)||doc.created_at?.slice(0,10)}</small>{quantity>0&&<span>{t('العدد','Count')} <bdi>{quantity}</bdi></span>}</span>
            <span><small>{t('الإجمالي','Total')}</small><strong dir="ltr">{total==null?'—':money.format(total)+' '+(doc.currency||'EGP')}</strong></span></div>

        </RecordCard>
      })}
    </div>
    {!result.items.length&&!error&&<p>{t('لا توجد مستندات مطابقة.','No matching documents.')}</p>}
    {(offset>0||result.hasMore)&&<div className="ec-pager">
      <button disabled={!offset} onClick={()=>page(-24)}>{t('السابق','Previous')}</button>
      <bdi>{offset+1}–{offset+result.items.length}</bdi>
      <button disabled={!result.hasMore} onClick={()=>page(24)}>{t('التالي','Next')}</button>
    </div>}</>}
  </section>
}


export function StatementCards({api,language,customer,project,term,setTerm,onSelect,onOpen}){
  const t=(a,b)=>language==='ar'?a:b
  const [records,setRecords]=useState(null),[error,setError]=useState(null)
  const q=useDebounce(term)
  const path=customer?'/api/documents/statement?'+new URLSearchParams({party_id:customer.id,...(project?{project:project.name}:{})}):
    '/api/parties?'+new URLSearchParams({role:'customer',q})
  useEffect(()=>{
    let active=true
    setRecords(null);setError(null)
    api.request(path).then(data=>{
      if(!active)return
      if(!customer)return setRecords(data)
      const projects=new Map()
      for(const row of data.statementRows||[]){
        const name=row.project||''
        if(!name)continue
        const group=projects.get(name)||{name,debit:0,credit:0}
        group.debit+=Number(row.debit)||0;group.credit+=Number(row.credit)||0
        projects.set(name,group)
      }
      const all={name:project?.name||'',debit:data.totals.debit,credit:data.totals.credit}
      setRecords(project?[all]:[all,...projects.values()])
    }).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[api,path])
  const allowed=useDocumentAccess()
  const output=useCardOutput({t,kind:'statement',enabled:!!customer&&allowed('statement','create'),scope:cardScope(customer,project),
    all:records?async()=>shown:null,batchDisabled:!records?.length,
    async load(item,format,signal,services){
      const params=new URLSearchParams({party_id:customer.id,report_language:services.defaultReportLanguage||language,
        ...(item.name?{project:item.name}:{})})
      const response=await reportRequest(services,'documents/statement/'+format+'?'+params,null,signal)
      const name=[t('كشف حساب','Statement'),customer.display_name,item.name].filter(Boolean).join(' - ')+'.'+format
      return {...await reportFile(response,name,customer.display_name,item.name),filename:name}
    }})
  const directory=useCardView('statement-parties',t,['name','newest','oldest'])
  const balances=useCardView('statement-balances',t,['default','name','amount'])
  const view=customer?balances:directory
  const shown=view.arrange(records,{name:r=>r.display_name||r.name,date:r=>r.created_at,amount:r=>r.debit-r.credit,
    status:r=>customer?(r.debit>r.credit?'debit':r.credit>r.debit?'credit':'settled'):(r.phone||r.email?'contact':'missing')})
  const amount=n=>Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
  return <section className="ec-cards" data-localized>
    <div className="ec-cap"><h2>{t('كشف الحساب','Account statements')}</h2>
      {!customer&&<label className="ec-search"><Search size={17}/><input type="search" value={term} onChange={e=>setTerm(e.target.value)} placeholder={t('بحث عن عميل','Find customer')}/></label>}
      <button type="button" onClick={()=>onOpen(project?.name||'')}>{t('أدوات التقارير','Report tools')}</button>
    </div>
    {view.tools(customer?[['debit',t('مدين','Debit')],['credit',t('دائن','Credit')],['settled',t('مسدد','Settled')]]:
      [['contact',t('بيانات اتصال متاحة','With contact details')],['missing',t('بدون بيانات اتصال','No contact details')]])}
    {output.controls}
    {error?<p role="alert">{error}</p>:!records?<p role="status">{t('جارٍ التحميل…','Loading…')}</p>:!shown.length?<p>{t('لا توجد نتائج','No results')}</p>:null}
    <div className="ec-records" data-layout={view.layout}>{shown.map(item=>{
      const open=()=>customer?onOpen(item.name):onSelect(item)
      return <RecordCard key={customer?item.name:item.id} icon={ReceiptText} onOpen={customer?()=>output.preview(item):open}
        number={customer?(item.name||t('كل المشروعات','All projects')):item.display_name}
        title={customer?.display_name||item.code} actions={<>{output.actions(item)}<CardAction primary label={customer?t('إعدادات الإخراج','Report settings'):t('فتح','Open')} icon={customer?Settings2:ArrowUpRight} onClick={open}/></>}>
        {customer&&<><dl><dt>{t('مدين','Debit')}</dt><dd>{amount(item.debit)}</dd><dt>{t('دائن','Credit')}</dt><dd>{amount(item.credit)}</dd></dl>
          <div className="ec-record-data"><span>{t('الرصيد','Balance')}</span><strong dir="ltr">{amount(item.debit-item.credit)} EGP</strong></div></>}
      </RecordCard>
    })}</div>
  </section>
}
