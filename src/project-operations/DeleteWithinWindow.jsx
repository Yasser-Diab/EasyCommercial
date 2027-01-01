import {useDocumentAccess} from '../employee-permissions.jsx'
import {Trash2} from 'lucide-react'
import {useState} from 'react';
export default function DeleteWithinWindow({request,endpoint,version,kind,shipments,editable=true,can,t,onDeleted,children,confirmMessage}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const allowed=useDocumentAccess();
 const type=endpoint.includes('fabrication')?'fabrication':endpoint.includes('requests/')?'inspections':endpoint.includes('loading-orders/')?'loading':endpoint.includes('delivery-notes/')?'delivery':'work';
 if(!allowed(type,'delete')||(shipments?.length&&!allowed('delivery','delete')))return null;
 if(!can('scopeEdit')||!can('scopeRelease'))return null;
 const related=shipments?.map(({id,version})=>({id,version}));
 const warning=related?.length?t(
  'سيتم حذف أمر التحميل وجميع أذون التسليم المرتبطة به ('+related.length+'). لحذف إذن واحد فقط، افتحه من أذون التسليم. هل تريد المتابعة؟',
  'Delete this loading order and all linked Delivery Notes ('+related.length+')? To delete just one note, open it in Delivery Notes.'
 ):null;
 return <div className="pc-delete-document"><button type="button" className="danger" disabled={busy||!editable} title={!editable?t('انتهت مهلة الحذف (24 ساعة)','The 24-hour deletion allowance has expired'):undefined} onClick={async()=>{
  if(!window.confirm(confirmMessage||warning||t('حذف هذا المستند؟ تُستعاد كميات الشحن المرتبطة، وتُراجع كميات التركيب التابعة لها. يحتفظ سجل النظام بعملية الحذف.','Delete this document? Related shipment balances are restored and dependent installation quantities are reconciled. The system retains a deletion record.')))return;
  setBusy(true);setError('');try{await request(endpoint,{method:'DELETE',body:{version,kind,shipments:related}});onDeleted?.();}catch(cause){setError(cause.message);}finally{setBusy(false);}
 }}><Trash2 size={16}/>{children||t('حذف المستند','Delete document')}</button>{error&&<p role="alert">{error}</p>}</div>;
}
