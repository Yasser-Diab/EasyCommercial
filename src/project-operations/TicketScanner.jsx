import {useEffect,useRef,useState} from 'react';
import {Dialog,newKey} from '../certificates/shared.jsx';
import {listenForTicket,normalizeTicket} from './ticket-reader.mjs';
import {ErrorMessage,useOperationsApi} from './shared.jsx';
import {currentUnit,shownLength} from './length-units.mjs';
import ShipmentEntry from './ShipmentEntry.jsx';

function Reader({t,onCode,busy,vehicle}){
 const handler=useRef(onCode);handler.current=onCode;
 useEffect(()=>{
   if(!vehicle)return;
   const dialog=input.current?.closest('dialog');
   if(dialog)return listenForTicket(v=>handler.current(v),dialog);
 },[vehicle]);
 const video=useRef(null),input=useRef(null);
 const [camera,setCamera]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!camera)return;
  let cancelled=false,stream,timer;
  async function start(){
   try{
    const detector=new BarcodeDetector({formats:['code_128','qr_code']});
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
    if(cancelled){stream.getTracks().forEach(track=>track.stop());return;}
    video.current.srcObject=stream;await video.current.play();
    async function detect(){
     if(cancelled)return;
     try{
      const [hit]=await detector.detect(video.current);
      if(cancelled)return;
      if(hit){setCamera(false);handler.current(hit.rawValue);return;}
      timer=setTimeout(detect,180);
     }catch{if(!cancelled)setCamera(false);}
    }
    detect();
   }catch(cause){setError(cause.message);setCamera(false);}
  }
  start();
  return ()=>{cancelled=true;clearTimeout(timer);stream?.getTracks().forEach(track=>track.stop());};
 },[camera]);
 return <div className="pc-stack">
  <div className="pc-toolbar">
   <input style={{maxWidth:335}} dir="ltr" ref={input} type="text" autoComplete="off" placeholder={t('امسح الباركود أو أدخل رمز التيكت','Scan or enter ticket code')} onKeyDown={e=>{
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();onCode(e.currentTarget.value);e.currentTarget.value='';}
   }}/>
   <button type="button" disabled={busy} onClick={()=>{onCode(input.current.value);input.current.value='';input.current.focus();}}>{t('مسح التيكت','Scan ticket')}</button>
   {'BarcodeDetector' in window&&navigator.mediaDevices&&<button type="button" onClick={()=>setCamera(v=>!v)}>{camera?t('إغلاق الكاميرا','Stop camera'):t('الكاميرا','Camera')}</button>}
  </div>
  {camera&&<video ref={video} style={{maxWidth:360,width:'100%'}} playsInline muted/>}
  <ErrorMessage error={error}/>
 </div>;
}
export function VehicleScanner({t,request,endpoint,amounts,setAmounts,data,set,manualRows,autoCode}){
 const [rows,setRows]=useState([]),[error,setError]=useState(null),[busy,working]=useState(false);
 const id=useRef(newKey()),queue=useRef(Promise.resolve()),started=useRef(false);
 const latest=useRef({});latest.current={amounts,rows};
 const path=endpoint+'/tickets/reserve';
 const savedRequest=useRef(request),alive=useRef(false);
 savedRequest.current=request;
 useEffect(()=>{
   alive.current=true;
   return ()=>{
     alive.current=false;
     const session=id.current;
     queue.current.then(()=>{
       if(!alive.current&&latest.current.rows.length)
         return savedRequest.current(path,{method:'POST',body:{session,clear:true}}).catch(()=>{});
     });
   };
 },[path]);
 const key=r=>{
  if(!manualRows)return r.part_id;
  const matched=manualRows.filter(m=>m.part_id===r.part_id);
  return matched.length===1?matched[0].id:null;
 };
 function change(action){
  working(true);
  queue.current=queue.current.then(async()=>{
   setError(null);
   const send=body=>request(path,{method:'POST',body:{...body,session:id.current}});
   const next=(await send(action)).allocations;
   if(next.some(r=>!key(r))||manualRows?.some(m=>next.filter(r=>r.part_id===m.part_id).length>m.available)){
    if(action.code)await send({undo:action.code});
    throw Error(t('القطعة غير متاحة في أمر التحميل الحالي','Piece is unavailable in this loading plan'));
   }
   const updated={...latest.current.amounts};
   for(const r of latest.current.rows)delete updated[key(r)];
   for(const r of next){
    const k=key(r);
    if(latest.current.amounts[k]>0&&!latest.current.rows.some(old=>key(old)===k)){
      if(action.code)await send({undo:action.code});
      throw Error(t('امسح الكمية اليدوية أولاً','Clear the manual amount before scanning this part'));
    }
    updated[k]=Number(updated[k]||0)+1;
   }
   latest.current={rows:next,amounts:updated};setRows(next);setAmounts(updated);
   set('scan_session',id.current);set('scan_codes',[...new Set(next.map(r=>r.code))]);
  }).catch(setError).finally(()=>working(false));
 }
 useEffect(()=>{if(autoCode&&!started.current){started.current=true;change({code:autoCode});}},[autoCode]);
 useEffect(()=>{
  if(!rows.length)return;
  const timer=setInterval(()=>change({}),240000);return()=>clearInterval(timer);
 },[rows.length]);
 return <fieldset className="pc-stack">
  <legend>{t('تحميل بالباركود','Load by barcode')} · {rows.length}</legend>
  <Reader vehicle t={t} busy={busy} onCode={v=>v.trim()&&change({code:normalizeTicket(v)})}/>
  <ErrorMessage error={error}/>
  {rows.length>0&&<div className="pc-toolbar"><span role="status">{t('محجوز لهذه السيارة حتى التأكيد','Reserved for this vehicle pending confirmation')}</span>
   <button type="button" disabled={busy} onClick={()=>change({undo:rows.at(-1).code})}>{t('تراجع عن آخر مسح','Undo last scan')}</button>
  </div>}
 </fieldset>;
}

export default function TicketScanner(props){
 const direct=useOperationsApi(props.api,props.session);
 const {request=direct,t,can}=props;
 const [card,show]=useState(null),[error,setError]=useState(null),[note,setNote]=useState(''),[loading,load]=useState(false);
 async function open(value){
  setError(null);setNote('');
  try{
   const code=normalizeTicket(value);
   if(!/^EC1-\d{20}$/.test(code))throw Error(t('رمز غير صالح','Invalid ticket code'));
   const ticket=await request('/fabrication/tickets/'+code);
   const endpoint='/projects/'+ticket.project_id+'/orders/'+ticket.order_id;
   const path=endpoint+'/tickets/'+code;
   if(ticket.standalone_id||ticket.draft)show({ticket,history:[]});
   else show({...await request(path),path,endpoint});
  }catch(cause){setError(cause);}
 }
 async function review(decision){
  try{
   const review=await request(card.path+'/review',{method:'POST',body:{decision,note}});
   show({...card,review});setNote('');setError(null);
  }catch(cause){setError(cause);}
 }
 useEffect(()=>props.initialCode?undefined:listenForTicket(open),[request,props.initialCode]);
 useEffect(()=>{if(props.initialCode)open(props.initialCode);},[props.initialCode]);
 function close(){show(null);load(false);props.onDismiss?.();}
 const c=card?.ticket;
 return <>{!props.initialCode&&<details className="pc-panel"><summary>{t('بطاقة الفتحة والباركود','Opening ticket and barcode')}</summary><Reader t={t} onCode={open}/></details>}
 {!card&&error&&(props.initialCode?<Dialog t={t} title={t("الباركود","Ticket")} onClose={close}><ErrorMessage error={error}/></Dialog>:<ErrorMessage error={error}/>)}
 {card&&!loading&&<Dialog t={t} title={[c.tag,c.location].filter(Boolean).join(' • ')||c.code} onClose={close}>
  <section className="pc-stack">
   <bdi>{c.order_reference} · {c.project} · R{c.revision}</bdi>
   <strong>{c.description}</strong><span>{c.scope||c.kind} · {t('وحدة','Unit')} {c.unit} · <bdi>{c.opening_mm?.map(shownLength).join(' × ')} {currentUnit()}</bdi></span>
   {card.history.map((h,i)=><div key={i}>{h.reference} · {h.kind} · {h.loading_date}</div>)}
   {card.review&&<p role="status">{card.review.decision} · {card.review.note}</p>}
   <ErrorMessage error={error}/>
   {card.path&&can('qc')&&<><label>{t('ملاحظة الفحص','Inspection note')}<input value={note} onChange={e=>setNote(e.target.value)}/></label>
    <div className="pc-toolbar">{can('release')&&<button type="button" onClick={()=>review('approved')}>{t('اعتماد الوحدة','Approve unit')}</button>}
     <button type="button" disabled={!note.trim()} onClick={()=>review('hold')}>{t('إيقاف مع تسجيل العيب','Hold and record defect')}</button></div>
    <small>{t('اعتماد الوحدة لا يغني عن فحص ما قبل الشحن.','Unit review still requires the pre-shipment inspection.')}</small></>}
   {card.path&&can('load')&&can('release')&&<button className="primary" type="button" onClick={()=>load(true)}>{t('تحميل على سيارة','Load onto vehicle')}</button>}
  </section>
 </Dialog>}
 {loading&&<ShipmentEntry {...props} request={request} order={{id:c.order_id}} endpoint={card.endpoint} confirm autoCode={c.code} close={close}/>}</>;
}
