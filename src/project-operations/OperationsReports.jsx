import {Activity,ArrowUpRight,RefreshCw,Search} from 'lucide-react'
import {RecordCard,CardAction} from '../document-cards.jsx'
import {useCardView} from '../card-view.jsx'
import {useCardOutput,collectCards,reportRequest,reportFile,cardScope,customerChoices} from '../card-output.jsx'
import {currentUnit,shownLength,lengthLabel} from './length-units.mjs';
import ProjectExportFolder,{exportContext,exportFileOptions} from '../project-export-folder.jsx';
import {useEffect,useRef,useState} from "react";
import {ReportPageSetup,ReportPdfPreview,useReportPageSetup,savedPageSetup,pageSetupFromResponse} from "../report-page-setup.jsx";
import {queryString,useDebounce,useResource,localDate} from "../certificates/shared.jsx";
import {DimensionPair,ErrorMessage,Page,Pick,Table,Text,display,panelNames,quantity,percentage} from "./shared.jsx";

const stageNames={installation:["التركيب","Installation"],specifications:["استكمال المواصفات","Specifications"],measurement:["اعتماد المقاسات","Measurements"],materials:["اعتماد الخامات","Materials"],
  manufacturing:["التصنيع","Manufacturing"],qc:["فحص ما قبل الشحن","Pre-shipment QC"],loading:["التحميل","Loading"],maintenance:["الصيانة","Maintenance"],
  completed:["مكتمل","Completed"],review:["مراجعة التعديلات","Changes to review"],rejected:["مرفوض","Rejected"]};
const unit=(name,locale)=>locale==="ar"?({"m²":"م²","l.m":"م.ط",Pcs:"عدد",kg:"كجم","m³":"م³",ton:"طن","Lump sum":"مقطوعية"}[name]||name):name;

export function useOrderOutput(props,kind,rows,filters={},pending=false,summary){
  const {request,t,can,workspaceScope,uiLanguage,ctx,path}=props
  const work=kind==='manufacturing'||kind==='installation'
  const project=work?ctx?.project:workspaceScope?.project
  const list=work?path+'/orders':kind==='delivery'?'/delivery-notes':'/loading-orders'
  return useCardOutput({t,kind,enabled:can('export'),scope:cardScope(work?ctx?.customer:workspaceScope?.customer,project),choices:customerChoices(rows),
    batchDisabled:pending||!rows?.length,summary,
    all:(selected,signal)=>collectCards(page=>request(list+queryString({...filters,...(!work?{customer_id:selected.id,project_id:project?.id}:{}),page})),signal),
    async load(row,format,signal,services){
      let endpoint=list+'/'+row.id
      const options={locale:uiLanguage,summary_unit:currentUnit(),card_output:true,kind}
      if(kind==='loading'&&row.kind!=='manual'){
        endpoint='/projects/'+row.project_id+'/orders/'+row.order_id
        Object.assign(options,{loading_reference:row.reference,drawings:true})
      }
      if(kind==='installation')endpoint+='/installation'
      if(kind==='manufacturing'){
        if(row.kind==='maintenance'&&row.maintenance_mode!=='factory')options.kind='maintenance'
        else Object.assign(options,{classification:'automatic',drawings:true})
      }
      const setupKey=kind==='manufacturing'||options.loading_reference?'order:'+endpoint:'operations:/api/project-operations'+endpoint+'/pdf'
      options.page_setup=savedPageSetup(setupKey)
      const response=await reportRequest(services,'project-operations'+endpoint+'/'+format,options,signal)
      return reportFile(response,row.reference+'.'+format,work?ctx.customer.name||ctx.customer.display_name:row.customer,work?project.name:row.project)
    }})
}

export function PdfOutput({kind,filters,apiBase,session,t,uiLanguage,can,saveNativeReport,shareNativeReport,disabled,endpoint,reportType='project-operations',fixedPageSetup,onFixedPageSetupChange}) {
  const [pdf,setPdf]=useState(null),[error,setError]=useState(null),[busy,setBusy]=useState(false);
  const [reportLanguage,setReportLanguage]=useState(uiLanguage);
  const [pageSetup,setPageSetup]=useReportPageSetup("operations:"+(endpoint||kind)),[detected,setDetected]=useState(null);
  const setupKey=JSON.stringify(fixedPageSetup||pageSetup),fresh=pdf?.setupKey===setupKey;
  const abort=useRef(null),frame=useRef(null);
  const filterKey=JSON.stringify(filters);
  useEffect(()=>{abort.current?.abort();setPdf(null);setBusy(false);},[filterKey,endpoint]);
  useEffect(()=>()=>abort.current?.abort(),[]);
  useEffect(()=>()=>{if(pdf)URL.revokeObjectURL(pdf.url);},[pdf]);
  async function preview(){
    abort.current?.abort();const controller=new AbortController();abort.current=controller;setBusy(true);setError(null);
    try{
      const response=await fetch(`${apiBase.replace(/\/$/,"")}${endpoint||`/api/project-operations/reports/${kind}/pdf`}`,{method:"POST",signal:controller.signal,
        headers:{"Content-Type":"application/json",Authorization:`Bearer ${session}`},body:JSON.stringify({summary_unit:currentUnit(),...filters,locale:reportLanguage,page_setup:fixedPageSetup?null:pageSetup})});
      if(!response.ok)throw new Error((await response.json().catch(()=>null))?.error||`HTTP ${response.status}`);
      const blob=await response.blob(),disposition=response.headers.get("content-disposition")||"";
      const encoded=disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const name=encoded?decodeURIComponent(encoded):disposition.match(/filename="([^"]+)"/)?.[1]||kind+".pdf";
      if(!controller.signal.aborted)setPdf({blob,name,url:URL.createObjectURL(blob),setupKey,exportContext:exportContext(response),detected:pageSetupFromResponse(response)});
    }catch(cause){if(!controller.signal.aborted)setError(cause);}finally{if(!controller.signal.aborted)setBusy(false);}
  }
  async function output(print=false){
    try{
      const bytes=new Uint8Array(await pdf.blob.arrayBuffer());
      if(print&&window.priceOfferDesktop?.openReportPreview)await window.priceOfferDesktop.openReportPreview({bytes,fileName:pdf.name});
      else if(!print&&window.priceOfferDesktop?.saveReportFile)await window.priceOfferDesktop.saveReportFile({bytes,fileName:pdf.name,format:"pdf",reportType,...exportFileOptions(pdf.exportContext,apiBase)});
      else if(print&&shareNativeReport)await shareNativeReport(pdf.blob,pdf.name);
      else if(!print&&saveNativeReport)await saveNativeReport(pdf.blob,pdf.name,{reportType});
      else if(print){if(frame.current?.contentWindow){frame.current.contentWindow.focus();frame.current.contentWindow.print();}else window.open(pdf.url,"_blank","noopener");}
      else{const link=document.createElement("a");link.href=pdf.url;link.download=pdf.name;link.click();}
    }catch(cause){setError(cause);}
  }
  return <div className="pc-stack"><div className="pc-toolbar">
    <Pick label={t("لغة التقرير","Report language")} value={reportLanguage} placeholder="" items={[["ar","العربية"],["en","English"]]}
      onChange={value=>{abort.current?.abort();setBusy(false);setReportLanguage(value);setPdf(null);}}/>
    {can("export")&&<button type="button" disabled={busy||disabled} onClick={preview}>{busy?t("جارٍ إعداد PDF…","Preparing PDF…"):t("معاينة PDF","PDF Preview")}</button>}
    {pdf&&<><button type="button" disabled={!fresh} onClick={()=>output()}>{t("تنزيل PDF","Download PDF")}</button>
      {shareNativeReport&&<button type="button" disabled={!fresh} onClick={()=>shareNativeReport(pdf.blob,pdf.name).catch(e=>{if(!/cancel/i.test(e.message))setError(e)})}>{t('مشاركة PDF','Share PDF')}</button>}
      <button type="button" disabled={!fresh} onClick={()=>output(true)}>{t("فتح للطباعة","Open for printing")}</button>
      <button type="button" onClick={()=>setPdf(null)}>{t("إغلاق المعاينة","Close preview")}</button></>}
  </div>{!fixedPageSetup&&<ReportPageSetup value={pageSetup} onChange={setPageSetup} detected={pdf?.detected||detected} t={t} disabled={busy}/>} {pdf&&!fresh&&<p role="status">{t("حدّث المعاينة لتطبيق إعدادات الصفحة الجديدة قبل التنزيل.","Refresh the preview to apply the new page settings before downloading.")}</p>}<ProjectExportFolder context={pdf?.exportContext} {...{apiBase,t}}/><ErrorMessage error={error}/>{pdf&&<ReportPdfPreview blob={pdf.blob} url={pdf.url} setup={fixedPageSetup||pageSetup||pdf.detected} onSetupChange={fixedPageSetup?onFixedPageSetupChange:setPageSetup} onDetected={setDetected} t={t}/>}{pdf&&!shareNativeReport&&<iframe className="report-print-frame" ref={frame} src={pdf.url} title={t("نسخة الطباعة","Print copy")} aria-hidden="true" tabIndex={-1}/>}</div>;
}

export function RunningProjects(props){
 const {request,t,active,revision,reload,onOpenProject}=props;
 const [search,setSearch]=useState(''),[page,setPage]=useState(1),[preferences,setPreferences]=useState({stages:[],responsibles:[],include_completed:false}),[ready,setReady]=useState(false),[excludeRejected,setExcludeRejected]=useState(false),q=useDebounce(search);
 useEffect(()=>{let live=true;request('/progress-preferences').then(value=>{if(live){setPreferences({stages:[],responsibles:[],include_completed:false,...value});setReady(true);}}).catch(()=>setReady(true));return()=>{live=false;};},[request]);
 function change(next){setPreferences(next);setPage(1);request('/progress-preferences',{method:'PATCH',body:next}).catch(()=>{});}
 const view=useCardView('progress',t,['newest','oldest','name','customer','loading','installation']);
 const filters={q,customer_id:props.workspaceScope?.customer?.id,project_id:props.workspaceScope?.project?.id,stages:preferences.stages.join(','),responsibles:preferences.responsibles.join(','),include_completed:preferences.include_completed?'1':'0',...view.params};
 const data=useResource(request,active&&ready?'/reports/progress'+queryString({...filters,page}):null,revision);
 const items=data.data?.items||[];
 return <section className="pc-panel pc-stack ops-progress" data-localized>
 <div className="ec-cap">
   <h2>{t('متابعة التشغيل','Work progress')} {data.data&&<small>· {data.data.total}</small>}</h2>
   <label className="ec-search"><Search size={17}/><input type="search" dir="auto" aria-label={t('بحث بالمشروع أو العميل','Search by project or customer')} placeholder={t('المشروع أو العميل أو رقم الأمر','Project, customer or order number')} value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/></label>
   {view.tools([['active',t('قيد التنفيذ','In progress')],['pending',t('بانتظار التركيب','Installation outstanding')],['rejected',t('يشمل أوامر مرفوضة','Has rejected orders')]],()=>setPage(1))}
   <button type="button" title={t('تحديث','Refresh')} aria-label={t('تحديث','Refresh')} onClick={reload}><RefreshCw size={17}/></button>
 </div>
 <div className="ec-progress-options">
 <details className="ops-stage-filter"><summary>{preferences.stages.length?preferences.stages.map(key=>display(stageNames,key,t)).join(' / '):t('تقرير عام — كل المراحل','General report — all stages')}</summary><div className="ops-stage-choices"><button type="button" onClick={()=>change({...preferences,stages:[]})}>{t('تقرير عام','General report')}</button>{Object.entries(stageNames).map(([key,names])=><label className="pc-check" key={key}><input type="checkbox" checked={preferences.stages.includes(key)} onChange={e=>change({...preferences,stages:e.target.checked?[...preferences.stages,key]:preferences.stages.filter(id=>id!==key)})}/>{t(...names)}</label>)}</div></details>
 <label className="pc-check ops-completed-check"><input type="checkbox" checked={preferences.include_completed} onChange={e=>change({...preferences,include_completed:e.target.checked})}/>{t('إظهار المشروعات المكتملة','Include completed projects')}</label>
 <details className="ops-progress-responsibles"><summary>{t('إظهار مسؤولي المراحل في التقرير','Show stage responsibilities in report')}</summary><div className="ops-stage-choices">{Object.entries(stageNames).filter(([key])=>!['completed','review','rejected'].includes(key)).map(([key,names])=><label className="pc-check" key={key}><input type="checkbox" checked={preferences.responsibles.includes(key)} onChange={e=>change({...preferences,responsibles:e.target.checked?[...preferences.responsibles,key]:preferences.responsibles.filter(id=>id!==key)})}/>{t(...names)}</label>)}</div></details>
 </div>
 <ErrorMessage error={data.error}/>
 {!items.length&&!data.error&&<p className="pc-empty">{data.pending||!ready?t('جارٍ التحميل…','Loading…'):t('لا توجد مشروعات مطابقة','No matching projects')}</p>}
 <div className="ec-records ec-progress-record" data-layout={view.layout} aria-busy={data.pending}>
   {items.map(item=>{
     const open=()=>onOpenProject(item);
     const {ordered,installed}=item.counts;
     const responsible=preferences.responsibles.filter(key=>item.responsibilities?.[key]?.length);
     return <RecordCard key={item.id} id={item.id} icon={Activity} number={item.name} title={item.customer} subtitle={item.code}
       onOpen={open} status={(item.active_stages||[item.stage]).map(key=>display(stageNames,key,t)).join(' / ')}
       actions={<CardAction primary icon={ArrowUpRight} label={t('فتح المشروع','Open project')} onClick={open}/>}>
       <div className="ec-meter">{t('التحميل','Loading')}<bdi dir="ltr">{percentage(item.loading_percent,item.percentage_precision)}</bdi>
         <progress aria-label={t('التحميل','Loading')} max={100} value={item.loading_percent||0}/></div>
       <div className="ec-meter install">{t('التركيب','Installation')}<bdi dir="ltr">{installed} / {ordered}</bdi>
         <progress aria-label={t('التركيب','Installation')} max={ordered||1} value={installed||0}/></div>
       {!!item.orders?.length&&<div className="ec-refs">{item.orders.map(order=><bdi key={order.id} data-rejected={!!order.rejected}>{order.reference}{order.rejected?' · '+t('مرفوض','Rejected'):''}</bdi>)}</div>}
       {!!responsible.length&&<dl>{responsible.flatMap(key=>[<dt key={'title'+key}>{display(stageNames,key,t)}</dt>,
         <dd key={key}>{item.responsibilities[key].map(person=>[person.name,person.title,person.order].filter(Boolean).join(' · ')).join(' / ')}</dd>])}</dl>}
     </RecordCard>
   })}
 </div>
 <Page data={data.data} onPage={setPage} t={t}/>
 <details className="ec-ops-tools"><summary>{t('طباعة تقرير التشغيل','Print progress report')}</summary>
   <label className="pc-check"><input type="checkbox" checked={excludeRejected} onChange={e=>setExcludeRejected(e.target.checked)}/>{t('استبعاد الأوامر المرفوضة من PDF فقط','Exclude rejected orders from PDF only')}</label>
   <PdfOutput key={queryString(filters)} {...props} kind="progress" filters={{...filters,exclude_rejected:excludeRejected?'1':'0'}} disabled={data.pending||!ready}/>
 </details></section>;
}

export function QuantityTakeoff(props){
  const {request,t,active,revision,uiLanguage}=props;
  const [mode,setMode]=useState("project"),[project,setProject]=useState(String(props.workspaceScope?.project?.id||"")),[customer,setCustomer]=useState(String(props.workspaceScope?.customer?.id||"")),[page,setPage]=useState(1);
  const [from,setFrom]=useState(localDate().slice(0,8)+"01"),[to,setTo]=useState(localDate());
  const choices=useResource(request,active?"/report-options":null,revision);
  const ready=mode==="loading"||mode==="project"&&project||mode==="customer"&&customer;
  const filters={mode,project_id:mode==="customer"?"":project,customer_id:mode==="project"?"":customer,...(mode==="loading"?{from,to}:{})};
  const data=useResource(request,active&&ready?"/reports/quantities"+queryString({...filters,page}):null,revision);
  const change=(setter,value)=>{setter(value);setPage(1);};
  return <section className="pc-panel pc-stack"><h2>{t("حصر الكميات","Quantity takeoff")}</h2>
    <div className="pc-form"><Pick label={t("الحصر حسب","Takeoff by")} value={mode} required placeholder="" onChange={value=>change(setMode,value)}
      items={[["project",t("المشروع بالكامل","Whole project")],["customer",t("العميل","Customer")],["loading",t("التحميل المؤكد خلال فترة","Confirmed loading in a date range")]]}/>
      {mode!=="project"&&<Pick label={t("العميل","Customer")} value={customer} required={mode==="customer"} onChange={value=>{change(setCustomer,value);setProject("");}}
        placeholder={mode==="loading"?t("جميع العملاء","All customers"):"—"} items={(choices.data?.customers||[]).map(item=>[item.id,item.name])}/>}
      {mode!=="customer"&&<Pick label={t("المشروع","Project")} value={project} required={mode==="project"} onChange={value=>change(setProject,value)}
        placeholder={mode==="loading"?t("جميع المشروعات","All projects"):"—"} items={(choices.data?.projects||[]).filter(item=>mode!=="loading"||!customer||String(item.customer_id)===String(customer))
          .map(item=>[item.id,item.code+" · "+item.name+" · "+item.customer])}/>}
      {mode==="loading"&&<><Text type="date" label={t("من تاريخ","From date")} value={from} onChange={value=>change(setFrom,value)}/>
        <Text type="date" label={t("إلى تاريخ","Through date")} value={to} onChange={value=>change(setTo,value)}/></>}
    </div><ErrorMessage error={choices.error||data.error}/>
    {data.data&&<><div className="pc-cards">{data.data.totals.quantities.map(item=><div key={item.unit}><span>{unit(item.unit,uiLanguage)}</span><strong dir="ltr">{quantity(item.quantity)}</strong></div>)}
      <div><span>{mode==="loading"?t("فتحات مكتملة التحميل","Complete loaded openings"):t("العدد الفني","Technical count")}</span><strong dir="ltr">{quantity(data.data.totals.count)}</strong></div>
      <div><span>{t("المساحة التقديرية م²","Estimated area m²")}</span><strong dir="ltr">{quantity(data.data.totals.estimated_area)}</strong></div></div>
      {mode==="loading"&&<><div className="pc-toolbar">{Object.entries(data.data.totals.components).map(([kind,value])=><span className="pc-chip" key={kind}>{display(panelNames,kind,t)}: <bdi>{quantity(value)}</bdi></span>)}</div>
        <p className="pc-caption">{t("تُحصر الفتحات المكتملة بعد تحميل جميع مكوناتها؛ وتظهر مكونات التحميل الجزئي منفصلة.","Complete openings require all their components to be loaded; partial loading components are shown separately.")}</p></>}
      <Table headers={[t("المشروع","Project"),t("البند / الفتحة","Item / opening"),...(mode==="loading"?[t("أمر التشغيل / التحميل","Work / loading order")]:[]),t("كمية الأعمال","Work quantity"),
        t("الوحدة","Unit"),t("العدد","Count"),lengthLabel(t("المقاس","Size"),currentUnit(),uiLanguage)]}
        rows={data.data.items.map(item=>[item.key,[item.project,<>{item.tag&&<>{item.tag}<br/></>}{item.description}{item.manual&&mode!=="loading"&&<small className="pc-caption"><bdi>{[item.order,...item.loading_references].join(" / ")}</bdi></small>}</>,...(mode==="loading"?[<>{item.order}<small className="pc-caption">{item.loading_references.join(" / ")}</small></>]:[]),<bdi>{quantity(item.quantity)}</bdi>,
          unit(item.unit,uiLanguage),<bdi>{quantity(item.count)}</bdi>,item.width_mm!=null&&item.height_mm!=null?<DimensionPair values={[quantity(shownLength(item.width_mm)),quantity(shownLength(item.height_mm))]} locale={uiLanguage}/>:"—"]])}
        empty={t("لا توجد كميات في هذا النطاق.","No quantities in this scope.")}/><Page data={data.data} onPage={setPage} t={t}/></>}
    {ready&&<PdfOutput key={queryString(filters)} {...props} kind="quantities" filters={filters} disabled={data.pending||choices.pending}/>}
  </section>;
}
