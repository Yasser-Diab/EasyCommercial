import {VehicleScanner} from './TicketScanner.jsx';
import {shownLength} from './length-units.mjs';
import ShipmentSignatures from './ShipmentSignatures.jsx';
import {TransportFields} from '../company-library.jsx';
import {useEffect,useMemo,useState} from 'react';
import {Dialog,newKey,localDate} from '../certificates/shared.jsx';
import {Text,ErrorMessage,useAction} from './shared.jsx';
import ShipmentGrid,{retainShipmentNoteOnSubmit,shipmentNotesForSubmit} from './ShipmentGrid.jsx';
import ApprovalReview from './ApprovalReview.jsx';
import {PdfOutput} from './OperationsReports.jsx';
export default function ManualShipmentEntry(props){
 const {manualOrderId,noteId,request,t,reload,close,can}=props;
 const [dirty,setDirty]=useState(false),[itemNotes,setItemNotes]=useState({});
 const [prepared,setPrepared]=useState(null),[amounts,setAmounts]=useState({}),[error,setError]=useState(null),[result,setResult]=useState(null),[review,setReview]=useState(false);
 const [data,setData]=useState(()=>({command_key:newKey(),loading_date:localDate(),vehicle_plate:'',driver_name:'',loading_lead:'',notes:'',reason:''}));
 const endpoint='/loading-orders/'+manualOrderId;
 async function load(){const value=await request(noteId?'/delivery-notes/'+noteId:endpoint+'/shipment-preparation',{method:noteId?'GET':'POST',...(noteId?{}:{body:{}})});setPrepared(value);return value;}
 useEffect(()=>{let active=true;request(noteId?'/delivery-notes/'+noteId:endpoint+'/shipment-preparation',{method:noteId?'GET':'POST',...(noteId?{}:{body:{}})}).then(value=>{if(!active)return;setPrepared(value);if(noteId)setAmounts(value.amounts);setData(old=>({...old,loading_date:noteId?value.loading_date:old.loading_date,vehicle_plate:value.vehicle_plate||'',vehicle_plate_en:value.vehicle_plate_en||'',driver_name:value.driver_name||'',vehicle_id:value.vehicle_id,driver_id:value.driver_id,driver_code:value.driver_code,vehicle_model:value.vehicle_model||'',signatures:value.signatures||[],loading_lead:value.loading_lead||'',notes:value.notes||'',version:value.version,order_version:noteId?value.order.version:value.version}));}).catch(cause=>{if(active)setError(cause);});return()=>{active=false;};},[endpoint,noteId]);
 const hasOpeningParts=prepared?.rows?.some(row=>row.component_parts?.length),componentIds=new Set((prepared?.rows||[]).flatMap(row=>(row.component_parts||[]).map(p=>p.part_id)));
 const parts=useMemo(()=>(prepared?.rows||[]).flatMap(row=>row.component_parts?.length?row.component_parts.map(part=>({...part,tag:row.tag,location:row.location,notes:row.notes,description:row.label,size:[row.width_mm,row.height_mm].filter(Boolean).map(shownLength).join(' × ')})):[{part_id:row.id,kind:'manual',custom:true,integer:row.work_integer,description:row.label,label:row.label,tag:row.tag,location:row.location,notes:row.notes,width_mm:row.width_mm,height_mm:row.height_mm,unit:row.unit,required:row.quantity,loaded:row.loaded,remaining:row.available}]),[prepared]);
 const action=useAction(request,value=>{setResult(value);reload();});
 const set=(key,value)=>{setDirty(true);setData(old=>({...old,[key]:value}));};
 return <Dialog dirty={dirty&&!result} t={t} wide title={noteId?t('تعديل إذن التسليم','Edit Delivery Note')+' · '+(result?.reference||prepared?.reference||''):t('تأكيد شحنة أمر التحميل اليدوي','Confirm manual order shipment')} onClose={close}>
  <ErrorMessage error={error||action.error}/>{!prepared&&!error&&<p role="status">{t('جارٍ تحميل الكميات…','Loading quantities…')}</p>}
  {prepared&&<form className="pc-stack" onPointerDownCapture={retainShipmentNoteOnSubmit} onSubmit={event=>{event.preventDefault();action.run(noteId?'/delivery-notes/'+noteId:endpoint+'/shipments',noteId?'PATCH':'POST',{...data,item_notes:shipmentNotesForSubmit(event.currentTarget,itemNotes),correction:prepared.edit_window?.correction_required===true,items:Object.entries(amounts).filter(([id,quantity])=>!componentIds.has(id)&&Number(quantity)>0).map(([row_id,quantity])=>({row_id,quantity})),parts:Object.entries(amounts).filter(([id,quantity])=>componentIds.has(id)&&Number(quantity)>0).map(([part_id,quantity])=>({part_id,quantity}))});}}>
   <fieldset className="pc-stack" disabled={!can('load')||!can('release')||action.busy||Boolean(result)}><p><bdi>{noteId?prepared.order.reference:prepared.reference}</bdi></p><div className="pc-form">
    <Text type="date" required label={t('تاريخ الشحنة','Shipment date')} value={data.loading_date} onChange={value=>set('loading_date',value)}/>
    <TransportFields api={props.api} session={props.session} t={t} value={data} onChange={v=>{setDirty(true);setData(v);}}/>
    <Text required label={t('مسؤول التحميل','Loading lead')} value={data.loading_lead} onChange={value=>set('loading_lead',value)}/>
    <Text label={t('ملاحظات','Notes')} value={data.notes} onChange={value=>set('notes',value)}/>
   </div>
    {!noteId&&!result&&prepared.work_order_id&&<VehicleScanner {...{request,t,amounts,setAmounts,data,set}} endpoint={'/projects/'+prepared.project_id+'/orders/'+prepared.work_order_id} manualRows={prepared.rows}/>}
    <ShipmentSignatures {...{request,t}} value={data.signatures||[]} onChange={v=>set('signatures',v)} disabled={action.busy||Boolean(result)}/>
   <p className="pc-caption">{t('حدد البنود لتحميل المتبقي أو أدخل كمية جزئية لكل بند. الكميات المرتبطة بأمر تشغيل تخصم من رصيده أيضًا.','Select items to load their available balance or enter partial quantities. Linked work components also consume their work-order balance.')} {t('ملاحظات البنود اختيارية وتُحفظ لهذه السيارة فقط.','Item notes are optional and are saved for this vehicle only.')}</p>
   {prepared.edit_window?.correction_required&&noteId&&<Text required label={t('سبب التصحيح','Correction reason')} value={data.reason} onChange={value=>set('reason',value)}/>}
   <ShipmentGrid {...{parts,amounts,t,itemNotes}} onNotesChange={v=>{setDirty(true);setItemNotes(v);}} manual={!hasOpeningParts} onChange={v=>{setDirty(true);setAmounts(v);}} disabled={!can('load')||!can('release')||action.busy||Boolean(result)}/>
   <button type="submit" className="primary" disabled={!Object.values(amounts).some(value=>Number(value)>0)}>{noteId?t('حفظ إذن التسليم','Save Delivery Note'):t('تأكيد الشحنة وإنشاء إذن تسليم','Confirm shipment and create Delivery Note')}</button>
   </fieldset>
  </form>}
  {(error||action.error)&&prepared&&(prepared.work_order_id||prepared.order?.work_order_id)&&can('release')&&<button type="button" onClick={()=>setReview(true)}>{t('مراجعة التعديلات وتجديد الاعتمادات','Review changes and renew approvals')}</button>}
  {review&&<ApprovalReview {...{request,t}} endpoint={'/projects/'+prepared.project_id+'/orders/'+(prepared.work_order_id||prepared.order.work_order_id)} close={()=>setReview(false)} saved={async()=>{await load();setError(null);action.clearError();reload();}}/>}
  {result&&<div className="pc-stack"><p role="status">{noteId?t('تم حفظ تعديلات إذن التسليم.','Delivery Note changes saved.'):t('تم حفظ الشحنة وإنشاء إذن التسليم.','Shipment saved and Delivery Note created.')}</p><PdfOutput {...props} kind="delivery" filters={{}} endpoint={'/api/project-operations/delivery-notes/'+result.id+'/pdf'}/><button type="button" onClick={close}>{t('إغلاق','Close')}</button></div>}
 </Dialog>;
}
