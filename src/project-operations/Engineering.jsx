import {useHDLibrary} from '../workspace-recovery.js'
import {useEffect,useState} from 'react';
import {useUnsavedChanges} from '../unsaved-changes.js'
import HendasaMaterials from './HendasaMaterials.jsx';
import {ErrorMessage} from './shared.jsx';
import {currentUnit,convertLength} from './length-units.mjs';

const issues={
 review_required:['مطلوب مراجعة هندسية','Engineering review required'],
 reference_rule_mismatch:['قواعد الحساب تحتاج مراجعة هندسة','HD calculation rules require review'],
 ec_material_revision_mismatch:['تغير إصدار الخامات. راجع اختياراتك بعد المزامنة.','Materials have changed. Review your selections after sync.'],
 profile_mapping_not_verified:['راجع توافق القطاعات','Verify profile compatibility'],
 glass_recipe_not_verified:['راجع تكوين الزجاج','Verify glass composition'],
 accessory_mapping_not_verified:['راجع الإكسسوارات','Verify accessories'],
 approved_material_set_missing:['تحتاج الخامات إلى اعتماد هندسة','HD material approval required'],
 subframe_unqualified:['راجع خصم الحلق الفرعي في هندسة','Check subframe deductions in HD'],
 new_commercial_revision:['تم استبدال المراجعة بإصدار أحدث','Superseded by a newer revision'],
 engineering_review_required:['مطلوب اعتماد هندسة','Engineering review required'],
 unqualified_opening_case:['تحتاج مراجعة هندسية','Requires engineering review'],
 unreviewed_technical_fields:['راجع الخامات والمقاسات في هندسة','Review the selected materials and readings in HD'],
 approved_set_missing:['لا توجد مجموعة حساب معتمدة','No approved calculation set'],
 technical_length:['راجع طول وصف المواصفات','Review long technical descriptions'],
 schedule_not_reconciled:['راجع كشف القطع','Check the cutting schedule'],
 pilot_release_pending:['الإصدار معلق','Release pending'],
 base_order:['يشترط أمر تصنيع أساسي مفرج عنه','Select a released base manufacturing order'],
 started:['بدأ العمل الفعلي. استخدم ملحقًا.','Physical work started. Use an appendix.'],
 dimensions:['راجع مقاسات الموقع الأصلية','Check original survey readings'],
 subframe:['الحلق الفرعي يحتاج مراجعة هندسية','Subframe requires engineering review'],
 mapping:['اعتمد ربط القطاعات والزجاج لهذا النظام','Check the approved profile and glass bindings'],
 approvals:['راجع اعتماد المعاينة والتصنيع لكل بند','Verify survey and manufacturing approval for every row'],
 case:['المعاينة الحالية لجرار ضلفتين ببار منفصل دون ثابت أو سلك','Pilot supports two sliding leaves, separate bar, no fixed panels or screen'],
 scope:['راجع عدد بنود الأمر','Check order size'],quantity:['راجع الكمية','Check allocated quantity']
};
const states={preview:['معاينة حسابية','Calculation preview'],queued:['في الانتظار','Queued'],received:['تم الاستلام','Received'],held:['موقوف','On hold'],stale:['تم تغيير البيانات','Outdated']};
const empty={kind:'profile',code:'',name:'',system:'',role:''};
export default function Engineering({request,endpoint,t,can,path,revision}){
 const [open,toggle]=useState(false),[data,update]=useState(null),[error,report]=useState(null),[selection,choose]=useState(''),[refresh,setRefresh]=useState(0);
 const [proposal,edit]=useState(empty),[busy,working]=useState(false),[confirmed,confirm]=useState(false),[msg,message]=useState('');
 const [dirty,change]=useState(false),[matches,remote]=useState([]);
 const [useHD,setHD]=useHDLibrary(path);
 useUnsavedChanges(dirty,{navigation:true});
 const [q,search]=useState(''),[ec,local]=useState([]);
 useEffect(()=>{
   if(!open||!q.trim()){local([]);remote([]);return;}
   const controller=new AbortController();
   const timer=setTimeout(()=>Promise.all(['library','materials'].map(part=>
     request(path+'/hendasa/'+part+'?q='+encodeURIComponent(q),{signal:controller.signal})))
    .then(([items,hd])=>{if(!controller.signal.aborted){local(items);remote(hd);}}).catch(e=>{if(!controller.signal.aborted)report(e);}),250);
   return()=>{clearTimeout(timer);controller.abort();};
 },[open,q,request,path]);
 const url=endpoint+'/hendasa',unit=currentUnit();
 useEffect(()=>{
   if(!open||dirty)return;
   const c=new AbortController();
   const load=()=>request(url+'?set='+encodeURIComponent(selection),{signal:c.signal}).then(r=>{if(!c.signal.aborted){update(r);report(null);}}).catch(e=>{if(!c.signal.aborted)report(e);});
   load();const timer=setInterval(load,30000);
   return ()=>{clearInterval(timer);c.abort();};
 },[url,revision,open,selection,refresh,request,dirty]);
 useEffect(()=>confirm(false),[data?.digest,selection,open]);
 async function send(route,body,success){
  working(true);report(null);message('');
  try{await request(route,{method:'POST',body});message(success);confirm(false);setRefresh(n=>n+1);return true;}
  catch(e){report(e);}finally{working(false);}
 }
 const label=key=>Object.hasOwn(issues,key)?t(...issues[key]):key;
 const selected=selection||data?.selection||'@engineering-review';
 const reviewOnly=selected==='@engineering-review';
 const measure=value=>{
   if(value==null)return '—';
   const [n,d='1']=String(value).split('/');
   return convertLength(Number(n)/Number(d),'mm',unit);
 };
 const sets=data?.items.filter(r=>r.kind==='set')||[];
 const alreadySent=data?.setId===selected&&data?.state&&data.state!=='stale';
 const linked=!!data?.groups?.some(g=>g.pinned);
 const ready=(!reviewOnly||useHD||linked)&&!alreadySent&&!dirty&&data?.selection===selected&&selected&&data?.complete&&data?.connected&&data?.issues.length===0&&data.rows.every(r=>!r.issues.length);
 const byId=new Map((data?.items||[]).map(row=>[row.id,row]));
 const spec=byId.get(selected)?.spec;
 const layers=byId.get(spec?.recipe)?.spec?.layers;
 return <details className="pc-panel" onToggle={e=>{if(e.target===e.currentTarget)toggle(e.target.open);}}>
  <summary><strong>{t('المراجعة الهندسية','Engineering review')} · Hendasa</strong></summary>
  <ErrorMessage error={error}/>{msg&&<p role="status">{msg}</p>}
  {(open||dirty)&&data&&<section className="pc-stack" style={{marginBlock:12}}>
   <div className="pc-toolbar"><b>{t('المشروع','Project')} {data.project}</b>
    <span className="pc-chip">{data.connected?t('تم تفعيل الربط','Connection enabled'):t('الربط متوقف','Disconnected')}</span>
    {data.connected&&data.complete&&<bdi>HD · R{data.catalogRevision} · {data.systems.length} {t('نظام','systems')} · {Object.values(data.counts).reduce((n,v)=>n+v,0)} {t('صنف','materials')}</bdi>}
    {data.estimate?.estimate&&<bdi>HD #{data.estimate.estimate}</bdi>}
    {!!data.rejected&&<small role="alert">{t('رسائل رفضتها هندسة وتحتاج مراجعة','Events rejected by HD for review')} · {data.rejected}</small>}
    {!!data.pending&&<small>{t('بانتظار المزامنة','Pending sync')} · {data.pending}</small>}
    {data.synced&&<small>{data.synced} UTC</small>}
    {data.state&&<b>R{data.revision} · {t(...states[data.state])}</b>}
    {data.admin&&<button type="button" disabled={busy||dirty||!data.available&&!data.connected} onClick={()=>send(path+'/hendasa/connection',{enabled:!data.connected},t('تم تحديث الربط','Connection updated'))}>{data.connected?t('إيقاف الربط','Disconnect'):t('تفعيل الربط التجريبي للمشروع','Enable project pilot')}</button>}
   </div>
   {data.error&&<p role="alert">{data.error}</p>}
   {data.connected&&!data.complete&&!data.error&&<small>{t('جارٍ تحميل مكتبة هندسة','Syncing the HD catalogue…')}</small>}
   {data.systems.length>0&&<details><summary>{t('أنظمة وأشكال هندسة','HD systems and worksheets')}</summary>
    {data.systems.map(s=><p key={s.id}><bdi>{s.name} · {s.family}</bdi> {s.complete?'':t('غير مكتمل','Incomplete')} · {s.descriptions.join(' · ')}</p>)}
   </details>}
   {!data.available&&<small>{t('مفتاح التوقيع غير متوفر على السيرفر','Server signing key unavailable')}</small>}
   <p className="pc-caption">{t('معاينة فقط. لا تمنح إذنًا بالتصنيع. لا يتم إرسال الأسعار أو الحسابات.','Preview only. Cannot release production. Prices and accounts are excluded.')}</p>
   <label>{t('مجموعة القطاعات والزجاج للأمر','Profile and glass set for this order')}
    <select disabled={dirty||busy} value={selected} onChange={e=>{choose(e.target.value);update(null);}}><option value="@engineering-review">{t('مسودة مراجعة هندسية · تحديد الخامات لكل مجموعة','Engineering draft · choose materials by group')}</option>
     {sets.map(r=><option key={r.id} value={r.id}>{r.system} · {r.name} · R{r.revision}</option>)}</select></label>
   {reviewOnly&&<label className="pc-check"><input type="checkbox" disabled={dirty||linked} checked={useHD||linked} onChange={e=>{setHD(e.target.checked)}}/>{t('استخدام مكتبة هندسة للقطاعات والزجاج والإكسسوارات','Use HD library for profiles, glass & accessories')}</label>}
    {data.excluded>0&&<small>{t('بنود محلية خارج إرسال هندسة','Local EC rows excluded from HD transfer')} · {data.excluded}</small>}
   {reviewOnly&&(useHD||linked)&&<HendasaMaterials {...{data,path,request,t,can,send,url,busy,dirty,change,report}}/>}
   {spec&&<div className="pc-toolbar">{[spec.frame,spec.leaf,spec.recipe,...(Array.isArray(spec.accessories)?spec.accessories:[])].map(id=><span key={id}>{byId.get(id)?.code} · {byId.get(id)?.name||'—'}</span>)}</div>}
   {Array.isArray(layers)&&layers.length>0&&<div className="pc-toolbar">
     <strong>{t('من الخارج إلى الداخل','Outside to inside')}</strong>
     {layers.map((pane,i)=>{
       const material=byId.get(pane?.glass);
       return <span key={i} style={{borderInlineStart:'4px solid var(--accent, #42a9b3)',paddingInlineStart:8}}>
         {i+1} · <bdi>{material?.code}</bdi> {material?.name||t('زجاج غير مرتبط','Unresolved glass')}
         {Number(pane?.gapMm)>0&&<small> · {t('فراغ','Gap')} <bdi>{Number(pane.gapMm)} mm</bdi></small>}
       </span>;
     })}
   </div>}
   {data.issues.map(i=><small key={i}>{label(i)}</small>)}
   <div style={{overflow:'auto',maxHeight:310}}><table><thead><tr>{[t('الفتحة','Opening'),t('العدد','Qty'),t('قطاع / زجاج / أقفال الأمر','EC profile / glass / locks'),t('الموقع','Survey')+' ('+unit+')',t('المراجعة','Review')].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{data.rows.map((r,i)=><tr key={r.row}><td>{r.tag||r.row}</td><td>{r.quantity}</td><td>{[data.display[i]?.profile,data.display[i]?.glass,data.display[i]?.locks].filter(Boolean).join(' · ')}</td><td dir="ltr">{[r.survey.width,r.survey.height].map(v=>convertLength(v,'mm',unit)).join(' × ')}</td><td>{r.issues.map(label).join(' · ')||'✓'}</td></tr>)}</tbody></table></div>
   {can('release')&&ready&&<div className="pc-toolbar"><label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{t('أؤكد المجموعة والقياسات الأصلية لكل الوحدات','Confirm the set and original readings for all units')}</label><button type="button" className="primary" disabled={busy||!confirmed} onClick={()=>send(url,{digest:data.digest,setId:selected,confirmed},t('تمت إضافة المعاينة للطابور','Preview queued'))}>{t('إرسال للهندسة','Send to engineering')}</button></div>}
   {data.setId===selected&&data.results.map(r=><div key={r.row}><b>{r.tag}</b> · {r.state==='geometry_preview'&&['frame','sash','glass'].map((k,i)=><span key={k}>{[t('حلق','Frame'),t('ضلفة','Sash'),t('زجاج','Glass')][i]} <bdi>{['Width','Height'].map(d=>measure(r.dimensions[k+d])).join(' × ')} {unit}</bdi> · </span>)}{[...new Set(r.issues.map(label))].join(' · ')}</div>)}
   {data.queries.filter(ev=>ev.type!=='order.received'&&ev.payload.revision===data.revision&&data.state!=='stale').map(ev=><p key={ev.id}>{label(String(ev.payload.message||ev.type))}</p>)}
   <details><summary>{t('مكتبة القطاعات والزجاج والإكسسوارات','Profiles, glass and accessories')} · {Object.values(data.counts).reduce((a,b)=>a+b,0)}</summary>
    <input placeholder={t('الكود أو الاسم','Code or name')} value={q} onChange={e=>search(e.target.value)}/>
    {q.trim()&&<div style={{overflow:'auto',maxHeight:210}}><b>EasyCommercial</b>{ec.map((r,i)=><div className="pc-toolbar" key={i}><bdi>{r.code} · {r.name} · {r.system}</bdi>{data.connected&&can('edit')&&<button type="button" onClick={()=>edit({kind:r.kind,code:r.code||'',name:r.name||'',system:r.system||'',role:r.role||''})}>{t('إعداد اقتراح','Prepare proposal')}</button>}</div>)}</div>}
    <div style={{overflow:'auto',maxHeight:250}}><b>Hendasa</b>{(q.trim()?matches:data.items).map(r=><p key={r.id}><b>{r.code}</b> · {r.name} · {r.system} · {r.role||r.kind} · R{r.revision}</p>)}</div>
    {data.connected&&can('edit')&&<div className="pc-toolbar"><select value={proposal.kind} onChange={e=>edit({...proposal,kind:e.target.value})}>{['profile','accessory','glass','recipe','set'].map(k=><option key={k}>{k}</option>)}</select>
     {Object.keys(proposal).slice(1).map((k,i)=><input key={k} placeholder={[t('الكود','Code'),t('الاسم','Name'),t('النظام','System'),t('الدور','Role')][i]} value={proposal[k]} onChange={e=>edit({...proposal,[k]:e.target.value})}/>)}
     <button type="button" disabled={busy||!proposal.code||!proposal.name} onClick={()=>send(path+'/hendasa/proposals',proposal,t('تم تسجيل الاقتراح','Proposal queued'))}>{t('اقتراح مادة','Propose material')}</button></div>}
   </details>
  </section>}
 </details>;
}
