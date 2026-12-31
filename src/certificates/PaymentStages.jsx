import {useState} from 'react';
import {ArrowUp,ArrowDown,Trash2,Plus,Save} from 'lucide-react';
import {Field, Money, Problem, newKey, useResource} from './shared.jsx';
import {checkPlan} from '../../server/payment-stages.mjs';

export default function PaymentStages({value,onChange,request,t,disabled}){
  const plan=value||{enabled:false,sequential:true,entry:'auto',stages:[]};
  const rows=plan.stages;
  const set=diff=>onChange({...plan,...diff});
  const update=(index,diff)=>set({stages:rows.map((s,i)=>i===index?{...s,...diff}:s)});
  const move=(i,step)=>{
    const stages=[...rows];
    stages.splice(i+step,0,...stages.splice(i,1));
    set({stages});
  };
  const [name,setName]=useState(''),[error,setError]=useState(),[saving,setSaving]=useState(false);
  const [version,reload]=useState(0),[message,notify]=useState('');
  const presets=useResource(request,disabled?null:'/payment-stage-presets',version);
  const {total,errors}=checkPlan({...plan,enabled:true});
  async function save(){
    setSaving(true);setError(null);
    try{
      await request('/payment-stage-presets',{method:'PUT',body:{name,plan}});
      reload(v=>v+1);notify(t('تم حفظ القالب','Preset saved'));
    }catch(e){setError(e);}finally{setSaving(false);}
  }
  return <fieldset className="pc-stack pc-stage-plan" disabled={disabled||saving}>
    <legend>{t('مراحل الدفع','Payment stages')}</legend>
    <div className="pc-form">
      <Field label={t('طريقة الحساب','Calculation mode')}><select value={plan.enabled?'stages':'direct'} onChange={e=>set({enabled:e.target.value==='stages'})}>
        <option value="direct">{t('نسبة مباشرة','Direct percentage')}</option>
        <option value="stages">{t('مراحل الدفع','Payment stages')}</option>
      </select></Field>
      <Field label={t('قوالب المراحل المحفوظة','Saved stage presets')}><select value="" onChange={e=>{
        const preset=presets.data?.find(r=>r.name===e.target.value);
        if(preset){onChange(preset.plan);setName(preset.name);notify('');}
      }}><option value="">{t('تحميل قالب…','Load preset…')}</option>
        {presets.data?.map(r=><option key={r.name}>{r.name}</option>)}</select></Field>
    </div>
    {plan.enabled&&<>
      <div className="pc-toolbar">
        <label className="pc-check"><input type="checkbox" checked={plan.sequential} onChange={e=>set({sequential:e.target.checked})}/>{t('يشترط إتمام المرحلة السابقة لكل قطعة','Require the preceding stage for each piece')}</label>
        <Field label={t('إدخال الإنجاز','Stage entry')}><select value={plan.entry} onChange={e=>set({entry:e.target.value})}>
          <option value="auto">{t('تحديد للقطعة الواحدة وكميات للباقي','Checkbox for single items, quantities otherwise')}</option>
          <option value="quantity">{t('كميات فقط','Quantities only')}</option>
        </select></Field>
      </div>
      {rows.map((s,i)=><div className="pc-stage-definition" key={s.id}>
        <Field label={t('اسم المرحلة','Stage name')+' '+(i+1)}><input dir="auto" maxLength={100} value={s.name} onChange={e=>update(i,{name:e.target.value})}/></Field>
        <Field label={t('الوزن %','Weight %')}><input dir="ltr" inputMode="decimal" value={s.percent} onChange={e=>update(i,{percent:e.target.value})}/></Field>
        <Field label={t('ملاحظة اختيارية','Optional note')}><input dir="auto" maxLength={600} value={s.note||''} onChange={e=>update(i,{note:e.target.value})}/></Field>
        <div className="pc-toolbar">
          <button type="button" aria-label={t('تحريك لأعلى','Move up')} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button>
          <button type="button" aria-label={t('تحريك لأسفل','Move down')} disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button>
          <button type="button" aria-label={t('حذف المرحلة','Remove stage')} onClick={()=>set({stages:rows.filter(r=>r!==s)})}><Trash2 size={15}/></button>
        </div>
      </div>)}
      <div className="pc-toolbar">
        <button type="button" onClick={()=>set({stages:[...rows,{id:newKey(),name:'',percent:'',note:''}]})}><Plus size={16}/>{t('إضافة مرحلة','Add stage')}</button>
        <strong aria-live="polite"><bdi>{total}% / 100%</bdi></strong>
        {!!errors.length&&<small>{t('أدخل أسماء مختلفة وأوزانًا موجبة مجموعها 100% بالضبط.','Use unique names and positive weights totaling exactly 100%.')}</small>}
      </div>
      <p className="pc-caption">{t('أدخل الكميات التراكمية لكل بند. تبقى أوزان البنود المعتمدة مرتبطة بالإصدار الأصلي.','Enter quantities to date per line. Previously certified items retain their original weights.')}</p>
      <div className="pc-toolbar">
        <input aria-label={t('اسم القالب','Preset name')} placeholder={t('اسم القالب','Preset name')} value={name} maxLength={100} onChange={e=>{setName(e.target.value);notify('');}}/>
        <button type="button" disabled={!!errors.length||!name.trim()} onClick={save}><Save size={16}/>{presets.data?.some(x=>x.name===name.trim())?t('تحديث القالب','Update preset'):t('حفظ كقالب','Save preset')}</button>
        <small role="status">{message}</small>
      </div>
    </>}
    <Problem error={error||presets.error} t={t}/>
  </fieldset>;
}

export function StageReview({rows,t,currency,locale}){
  const [selected,select]=useState('');
  const items=rows.filter(row=>row.stage_results?.length);
  if(!items.length)return null;
  const line=items.find(row=>row._gridId===selected)||items[0];
  return <details className="pc-stage-review">
    <summary>{t('حركة مراحل الدفع حسب البند','Stage movements by item')}</summary>
    <Field label={t('البند','Item')}><select value={line._gridId} onChange={event=>select(event.target.value)}>
      {items.map((row,i)=><option value={row._gridId} key={row._gridId}>{[i+1,row.building_unit,row.floor_apartment,row.work_item,row.description].filter(Boolean).join(' · ')}</option>)}
    </select></Field>
    <div className="pc-table-scroll"><table className="pc-table">
      <thead><tr><th>{t('مرحلة الدفع','Payment stage')}</th><th>{t('السابق','Previous')}</th><th>{t('الحالي','Current')}</th><th>{t('التراكمي','Cumulative')}</th></tr></thead>
      <tbody>{line.stage_results.map(s=><tr key={s.id}>
        <th scope="row">{s.name} · <bdi>{s.percent}%</bdi>{s.note&&<small dir="auto">{s.note}</small>}</th>
        {['previous','current','cumulative'].map(p=><td key={p}>
          {line.mode!=='direct'&&<bdi>{s[p+'_qty']} {t('قطعة','pcs')}</bdi>}
          {['area','linear','direct'].includes(line.mode)&&<bdi> {line.mode!=='direct'?' · ':''}{Number(s[p+'_measured'].toFixed(6))} {line.mode==='area'?'m²':line.mode==='linear'?'m':line.unit}</bdi>}
          <strong><Money value={s[p]} {...{currency,locale}}/></strong>
        </td>)}
      </tr>)}</tbody>
    </table></div>
  </details>;
}
