import {currentUnit} from './length-units.mjs';
import {useMemo,useState} from 'react';
import DataEntryGrid from '../data-entry-grid.jsx';
import {newKey} from '../certificates/shared.jsx';
import {ErrorMessage,useAction} from './shared.jsx';
import {openingDescription} from './terminology.js';
const kinds=[['hangers','العلاقات','Hangers'],['guides','المسارات','Guide tracks'],['ends','النهايات','End pieces'],['remote','الريموت','Remote'],['switch','المفاتيح','Switches'],['receiver','الرسيفر','Receiver'],['motor','الموتور','Motor'],['other','أخرى','Other']];
export default function AccessoryLinks({order,endpoint,request,t,can,reload}){
 const [rows,setRows]=useState(order.loading_settings?.accessory_links||[]),[saved,setSaved]=useState(false),[unit,setUnit]=useState(currentUnit);
 const action=useAction(request,()=>{setSaved(true);reload();}),sources=order.items.filter(row=>row.specification.category==='accessories'),parents=order.items.filter(row=>row.specification.category==='roller_shutters'||row.specification.category==='louvers'&&['louvers-8','louvers-9','louvers-10'].includes(row.specification.system));
 const sourceById=new Map(sources.map(row=>[row.id,row])),name=row=>[row.specification.technical.tag,openingDescription(row.specification)].filter(Boolean).join(' · '),factor={mm:1,cm:10,m:1000}[unit];
 const columns=useMemo(()=>[
  {key:'source_id',label:t('بند الإكسسوار من المستند','Source accessory item'),width:290,options:sources.map(row=>({value:row.id,label:name(row)})),display:value=>sources.find(row=>row.id===Number(value))?name(sources.find(row=>row.id===Number(value))):''},
  {key:'parent_id',label:t('فتحة الشيش المرتبطة','Related shutter'),width:290,options:parents.map(row=>({value:row.id,label:name(row)})),display:value=>parents.find(row=>row.id===Number(value))?name(parents.find(row=>row.id===Number(value))):''},
  {key:'kind',label:t('المكون','Component'),options:kinds.map(([value,ar,en])=>({value,label:t(ar,en)})),display:value=>{const kind=kinds.find(row=>row[0]===value);return kind?t(kind[1],kind[2]):'';}},
  {key:'placement',label:t('مكان التجهيز','Preparation'),options:[{value:'site',label:t('منفصل للتركيب بالموقع','Loose for site installation')},{value:'assembly',label:t('داخل الوحدة المجمعة','Fitted inside assembled unit')}],display:value=>value==='assembly'?t('داخل الوحدة المجمعة','Fitted inside assembled unit'):t('منفصل للموقع','Loose for site')},
  {key:'quantity',label:t('الكمية المخصصة الإجمالية','Total assigned quantity'),type:'number'},
  {key:'source_unit',label:t('الوحدة','Unit'),editable:false,display:(_,row)=>{const source=sourceById.get(Number(row.source_id));return source?.specification.technical.accessory_unit||source?.specification.commercial.unit||'';}},
  {key:'piece_count',label:t('عدد قطع المسارات (اختياري)','Guide piece count (optional)'),type:'number',available:row=>row.kind==='guides'},
  {key:'length_mm',label:t('طول القطعة','Piece length')+' ('+unit+')',type:'length',display:value=>value==null||value===''?'':Number(value)/factor,editValue:value=>value==null||value===''?'':Number(value)/factor,parse:value=>Number(value)*factor},
  {key:'shared_group',label:t('مجموعة إكسسوار مشترك (اختياري)','Shared accessory group (optional)'),width:240},
 ],[order.items,t,unit]);
 if(!parents.length||!sources.length)return null;
 const update=next=>{setRows(next.map(row=>{const previous=rows.find(old=>old.id===row.id);return previous&&previous.kind!==row.kind&&row.kind==='motor'?{...row,placement:'assembly'}:row;}));setSaved(false);};
 return <details className="ops-section pc-stack ops-accessory-links"><summary>{t('ربط إكسسوارات المستند بفتحات الشيش','Assign source accessories to shutters')} · {rows.length}</summary>
  <p className="pc-caption">{t('تظل كميات المستند محفوظة. أدخل الكمية الإجمالية المخصصة لهذه الفتحة. للريموت المشترك أضف صفًا لكل فتحة بنفس اسم المجموعة والكمية؛ يحسب مرة واحدة. المكونات داخل الوحدة المجمعة لا تظهر كخانات تحميل منفصلة.','Source quantities stay preserved. Enter the total quantity assigned to this shutter. For a shared remote, add a row for each shutter with the same group name and quantity; it is counted once. Factory-fitted components have no separate loading checkbox.')}</p>
  <label>{t('وحدة الطول','Length unit')} <select value={unit} onChange={event=>setUnit(event.target.value)}>{['cm','mm','m'].map(value=><option key={value}>{value}</option>)}</select></label>
  <DataEntryGrid {...{t,rows,columns}} storageKey="shutter-accessory-links" disabled={!can('edit')||action.busy||order.status==='closed'} onChange={update} onInsert={(before,count)=>{const next=[...rows],index=next.findIndex(row=>row.id===before);next.splice(index<0?next.length:index,0,...Array.from({length:count},()=>({id:newKey(),source_id:sources[0]?.id,parent_id:parents[0]?.id,kind:'other',placement:'site',quantity:'',shared_group:'',length_mm:''})));update(next);}}/>
  <ErrorMessage error={action.error}/>{saved&&<p role="status">{t('تم حفظ الروابط والكميات.','Assignments and quantities saved.')}</p>}
  {can('edit')&&<button type="button" className="primary" disabled={action.busy||order.status==='closed'} onClick={()=>action.run(endpoint+'/accessory-links','PATCH',{version:order.loading_settings_version,rows})}>{t('حفظ ربط الإكسسوارات','Save accessory assignments')}</button>}
 </details>;
}
