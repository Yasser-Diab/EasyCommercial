import {useState} from 'react';
import {catalogueSystemName} from '../../server/fabrication/profile-names.mjs';
import {Dialog} from '../certificates/shared.jsx';
import {ErrorMessage,Text} from './shared.jsx';
export default function DeleteProfile({request,t,profile,onDeleted}){
 const [review,setReview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(null);
 const [code,setCode]=useState(''),[system,setSystem]=useState(''),[reason,setReason]=useState(''),[ack,setAck]=useState(false);
 async function inspect(){setBusy(true);setError(null);try{setReview(await request('/fabrication/profiles/delete-review',{method:'POST',body:{system:profile.system,code:profile.code}}));}catch(cause){setError(cause);}finally{setBusy(false);}}
 const systemName=catalogueSystemName(profile.system),ready=code.trim()===profile.code&&system.trim()===systemName&&reason.trim().length>=10&&ack;
 return <><button type="button" className="danger profile-delete-button" disabled={busy} onClick={inspect}>{t('حذف القطاع…','Delete profile…')}</button>{!review&&<ErrorMessage error={error}/>}
 {review&&<Dialog t={t} title={t('تأكيد حذف القطاع من المكتبة','Confirm removal from the library')} onClose={()=>!busy&&setReview(null)}><form className="pc-stack profile-delete-review" onSubmit={async event=>{event.preventDefault();if(!ready)return;setBusy(true);setError(null);try{await request('/fabrication/profiles',{method:'DELETE',body:{system:profile.system,code:profile.code,confirmation_token:review.confirmation_token,confirmation_code:code,confirmation_system:profile.system,reason,acknowledged:ack}});onDeleted();}catch(cause){setError(cause);}finally{setBusy(false);}}}>
 <div className="profile-delete-target"><strong dir="auto">{profile.code}</strong><span dir="auto">{systemName}</span><p>{profile.label}</p></div>
 <p>{t('سيختفي القطاع من كل اختيارات المكتبة. ستحتاج المسودات التي تستخدمه إلى اختيار بديل قبل إصدار جديد. تظل الإصدارات السابقة محفوظة كما صدرت.','This profile will disappear from all library choices. Drafts using it will need a replacement before a new issue. Previous issued documents retain their saved data.')}</p>
 <dl className="profile-delete-impact">{[['draft_orders','مسودات تستخدم القطاع','Draft orders using this profile'],['calculation_rules','قواعد حساب مرتبطة','Linked calculation rules'],['issued_revisions','إصدارات سابقة محفوظة','Previous issued revisions retained']].map(([key,ar,en])=><div key={key}><dt>{t(ar,en)}</dt><dd>{review.impact[key]}</dd></div>)}</dl>
 <Text label={t('اكتب كود القطاع للتأكيد','Type the profile code to confirm')} value={code} onChange={setCode}/><Text label={t('اكتب اسم النظام للتأكيد','Type the system name to confirm')} value={system} onChange={setSystem}/><Text label={t('سبب الحذف (١٠ أحرف على الأقل)','Deletion reason (at least 10 characters)')} value={reason} onChange={setReason}/>
 <label className="profile-delete-ack"><input type="checkbox" checked={ack} onChange={event=>setAck(event.target.checked)}/>{t('راجعت أثر الحذف وأفهم ضرورة تعديل المسودات المرتبطة.','I reviewed the impact and understand that linked drafts need updating.')}</label>
 <ErrorMessage error={error}/><div className="pc-toolbar"><button type="submit" className="danger" disabled={busy||!ready}>{t('تأكيد حذف القطاع','Confirm profile deletion')}</button><button type="button" disabled={busy} onClick={()=>setReview(null)}>{t('الاحتفاظ بالقطاع','Keep profile')}</button></div>
 </form></Dialog>}</>;
}
