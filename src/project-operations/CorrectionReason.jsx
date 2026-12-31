import {useState} from 'react';
import {Dialog} from '../certificates/shared.jsx';
export default function CorrectionReason({t,close,confirm}){
 const [reason,setReason]=useState('');return <Dialog t={t} title={t('سبب التعديل','Amendment reason')} onClose={close}><form className="pc-stack" onSubmit={e=>{e.preventDefault();if(reason.trim())confirm(reason.trim());}}><label className="pc-field"><span>{t('اذكر سبب التعديل؛ سيُحفظ مع الإصدار.','Enter the reason. It will be recorded with the revision.')}</span><textarea required autoFocus value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="submit" className="primary" disabled={!reason.trim()}>{t('متابعة','Continue')}</button><button type="button" onClick={close}>{t('إلغاء','Cancel')}</button></form></Dialog>;
}
