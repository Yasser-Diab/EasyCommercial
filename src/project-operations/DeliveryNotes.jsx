import {Pencil} from 'lucide-react'
import {CardAction} from '../document-cards.jsx'
import React from 'react';
import DeleteWithinWindow from './DeleteWithinWindow.jsx';
import ManualShipmentEntry from './ManualShipmentEntry.jsx';
import {useRef,useState} from 'react';
import {useResource,queryString,Dialog} from '../certificates/shared.jsx';
import {Text,Table,Page,ErrorMessage} from './shared.jsx';
import {reportFile,reportRequest} from '../card-output.jsx';
import {currentUnit} from './length-units.mjs';
import {PdfOutput,useOrderOutput} from './OperationsReports.jsx';
import ShipmentEntry from './ShipmentEntry.jsx';
import {useCardView} from '../card-view.jsx'
export default function DeliveryNotes(props){const {request,t,active,revision,reload,can}=props,[search,setSearch]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[page,setPage]=useState(1),[selected,setSelected]=useState(props.workspaceScope?.selectedId||null),[edit,setEdit]=useState(false),[history,setHistory]=useState(null);
 React.useEffect(()=>setPage(1),[props.workspaceScope]);
 const view=useCardView('delivery',t,['newest','oldest','reference','project','customer'])
 const filters={...view.params,q:search,from,to,customer_id:props.workspaceScope?.customer?.id,project_id:props.workspaceScope?.project?.id}
 const list=useResource(request,active?'/delivery-notes'+queryString({...filters,page}):null,revision),detail=useResource(request,selected?'/delivery-notes/'+selected:null,revision);
 const [area,setArea]=useState('actual'),[minimum,setMinimum]=useState('1')
 const [summary,configure]=useState({grouping:'opening',scope:'all',show_remaining:true,show_components:false,show_sizes:true,show_tags:true})
 const option=(key,value)=>configure(previous=>({...previous,[key]:value}))
 const output=useOrderOutput(props,'delivery',list.data?.items,filters,list.pending,{
   options:<>
     <details className="ec-summary-options"><summary>{t('خيارات الحصر','Summary options')}</summary>
       <label>{t('التجميع','Grouping')}<select value={summary.grouping} onChange={e=>option('grouping',e.target.value)}>
         <option value="opening">{t('صف لكل فتحة','Whole openings')}</option>
         <option value="order">{t('حسب أمر التحميل','By loading order')}</option>
       </select></label>
       <label>{t('البنود','Items')}<select value={summary.scope} onChange={e=>option('scope',e.target.value)}>
         <option value="all">{t('جميع البنود','All items')}</option>
         <option value="openings">{t('الفتحات فقط','Openings only')}</option>
         <option value="completed">{t('فتحات مكتملة التحميل','Completed openings')}</option>
         <option value="partial">{t('فتحات لها أجزاء متبقية','Openings with parts remaining')}</option>
       </select></label>
       {[['show_remaining',t('ملاحظات الأجزاء المتبقية','Remaining parts notes')],['show_components',t('تفاصيل الأجزاء المحملة','Loaded part details')],
         ['show_sizes',t('المقاسات','Dimensions')],['show_tags',t('أكواد الفتحات','Opening tags')]].map(([key,label])=>
         <label key={key}><input type="checkbox" checked={summary[key]} onChange={e=>option(key,e.target.checked)}/>{label}</label>)}
     </details>
     <select aria-label={t('مساحة حصر التحميل','Loading summary area')} value={area} onChange={e=>setArea(e.target.value)}>
       <option value="actual">{t('مساحة فعلية','Actual area')}</option>
       <option value="minimum">{t('حد أدنى لكل فتحة','Minimum per opening')}</option>
       <option value="none">{t('بدون مساحة','Hide area')}</option>
     </select>
     {area==='minimum'&&<label>{t('الحد الأدنى م²','Minimum m²')} <input type="number" min="0.0001" step="any" value={minimum} onChange={e=>setMinimum(e.target.value)}/></label>}
   </>,
   invalid:area==='minimum'&&!(Number(minimum)>0&&Number.isFinite(Number(minimum))),
   async load(target,format,signal,services){
     const response=await reportRequest(services,'project-operations/delivery-summary/'+format,{
       ...filters,...summary,customer_id:target.id,kind:'delivery',locale:props.uiLanguage,summary_unit:currentUnit(),area,
       ...(area==='minimum'?{minimum_area:Number(minimum)}:{})
     },signal)
     return reportFile(response,t('حصر تحميل','Loading summary')+'.'+format,target.name,props.workspaceScope?.project?.name)
   }
 })
  const cached=useRef(null);if(detail.data)cached.current=detail.data;const current=String(detail.data?.id)===String(selected)?detail.data:(String(cached.current?.id)===String(selected)?cached.current:null);
 return <section className="pc-panel pc-stack"><h2>{t('أذون التسليم','Delivery Notes')}</h2><div className="pc-form"><Text label={t('بحث برقم الإذن أو أمر التشغيل أو المشروع أو العميل','Search note, work order, project or customer')} value={search} onChange={value=>{setSearch(value);setPage(1);}}/><Text type="date" label={t('من','From')} value={from} onChange={v=>{setPage(1);setFrom(v)}}/><Text type="date" label={t('حتى','Through')} value={to} onChange={v=>{setPage(1);setTo(v)}}/></div><ErrorMessage error={list.error||detail.error}/>
 {view.tools([['manual',t('يدوي','Manual')],['linked',t('مرتبط بأمر تشغيل','From work order')]],()=>setPage(1),t('كل الأنواع','All types'))}
 {output.controls}<Table layout={view.layout} outputs={output} records={list.data?.items} cards="delivery" t={t} headers={[t('إذن التسليم','Delivery Note'),t('التاريخ','Date'),t('العميل / المشروع','Customer / project'),t('الأمر المرتبط','Related order'),t('رقم السيارة','Vehicle plate'),t('السائق','Driver')]} rows={(list.data?.items||[]).map(row=>[row.id,[<button type="button" className="pc-name" onClick={()=>{setSelected(row.id);setHistory(null);setEdit(false);}}>{row.reference}</button>,row.loading_date,row.customer+' / '+row.project,row.work_order,row.vehicle_plate,row.driver_name,
  <>{can('edit')&&can('load')&&can('release')&&<CardAction icon={Pencil} label={t('تعديل أو تصحيح','Edit or correct')} onClick={()=>{setSelected(row.id);setHistory(null);setEdit(true)}}/>}
  </>]])} empty={t('لا توجد أذون تسليم مطابقة','No matching Delivery Notes')}/><Page data={list.data} onPage={setPage} t={t}/>
 {current&&!edit&&<Dialog t={t} title={current.reference} wide onClose={()=>setSelected(null)}><div className="pc-stack"><span>{current.loading_date} · {current.order.reference}</span><PdfOutput {...props} kind="delivery" filters={{...(history?{history_id:history}:{})}} endpoint={'/api/project-operations/delivery-notes/'+selected+'/pdf'}/>{can('edit')&&can('load')&&can('release')&&<button type="button" onClick={()=>setEdit(true)}>{current.edit_window.editable?t('تعديل','Edit'):t('إنشاء مستند تصحيح','Create correction document')}</button>}<DeleteWithinWindow {...{request,t,can}} endpoint={'/delivery-notes/'+selected} version={current.version} editable={current.edit_window.editable} onDeleted={()=>{setSelected(null);setEdit(false);reload();}}/><h3>{t('الإصدارات السابقة','Previous versions')}</h3>{current.history.map(row=><button type="button" key={row.id} onClick={()=>setHistory(row.id)}>{row.reference} · {row.created_at}</button>)}{history&&<button type="button" onClick={()=>setHistory(null)}>{t('الإصدار الحالي','Current version')}</button>}</div></Dialog>}
 {current&&edit&&can('edit')&&can("load")&&can("release")&&current.kind==='manual'&&<ManualShipmentEntry {...props} manualOrderId={current.manual_order_id} noteId={selected} close={()=>{setEdit(false);reload();}}/>}
 {current&&edit&&can('edit')&&can("load")&&can("release")&&current.kind!=='manual'&&<ShipmentEntry {...props} noteId={selected} correction={current.edit_window.correction_required} order={current.order} endpoint={'/projects/'+current.project_id+'/orders/'+current.order_id} people={[]} close={()=>{setEdit(false);reload();}}/>}
 </section>;
}
