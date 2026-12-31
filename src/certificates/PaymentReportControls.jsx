import {ArrowUp,ArrowDown} from 'lucide-react';
import schema from '../../server/certificate-studio/schema.json';

export function StageColumns({certificate,c,t,patch,check}){
  const h={...schema.defaults.stageHeader,...c.stageHeader};
  const setHeader=diff=>patch({stageHeader:{...h,...diff}});
  const plan=certificate.rule_settings?.payment_stages;
  const stages=new Map((plan?.enabled?plan.stages:[]).map(s=>[s.id,s]));
  for(const line of certificate.lines||[])for(const s of line.stage_results||[])if(!stages.has(s.id))stages.set(s.id,s);
  const custom=c.stageColumns||[];
  const rows=[...new Set([...custom.map(s=>s.id),...stages.keys()])].filter(id=>stages.has(id)).map(id=>custom.find(s=>s.id===id)||{id});
  const move=(i,d)=>{const next=rows.slice();next.splice(i+d,0,...next.splice(i,1));patch({stageColumns:next});};
  const options=Object.entries(schema.stageModes).map(([key,label])=><option value={key} key={key}>{t(...label)}</option>);
  return <>
    <small>{t('تتبع الكميات والأوزان إصدار المستخلص. لتعديل طريقة الحساب، افتح إعدادات المشروع ← مراحل الدفع.','Stage weights follow the certificate version. Change calculation mode in Project settings → Payment stages.')}</small>
    {check(t('إظهار أعمدة المراحل','Show stage columns'),c.flags?.stages!==false,v=>patch({flags:{...c.flags,stages:v}}))}
    <label>{t('مراحل الغلاف','Cover stage values')}<select value={c.coverStageDisplay} onChange={e=>patch({coverStageDisplay:e.target.value})}>{options}</select></label>
    <label>{t('مراحل الحصر التفصيلي','Detail stage values')}<select value={c.detailStageDisplay} onChange={e=>patch({detailStageDisplay:e.target.value})}>{options}</select></label>
    <label>{t('محتوى مراحل ملخص الكميات','Summary stage values')}<select value={c.stageDisplay} onChange={e=>patch({stageDisplay:e.target.value})}>{options}</select></label>
    <label>{t('فترة ملخص المراحل','Summary stage period')}<select value={c.stagePeriod} onChange={e=>patch({stagePeriod:e.target.value})}>
      {['previous','current','cumulative'].map(k=><option key={k} value={k}>{t(...schema.labels[k])}</option>)}</select></label>
    <details>
      <summary>{t('ترويسة المراحل','Stage headers')}</summary>
      {check(t('أسماء المراحل','Stage names'),h.names,v=>setHeader({names:v}),!h.weights&&!h.labels)}
      {check(t('صف النسب التعاقدية','Contract weight row'),h.weights,v=>setHeader({weights:v}),!h.names&&!h.labels)}
      {h.weights&&check(t('عنوان النسبة بجوار الوزن','Rate caption beside weight'),h.rate,v=>setHeader({rate:v}))}
      {check(t('عناوين الأعمدة الفرعية','Subcolumn labels'),h.labels,v=>setHeader({labels:v}),!h.names&&!h.weights)}
      {check(t('إظهار وحدة القياس الفعلية لكل مرحلة','Show the measurement unit for each stage'),h.units,v=>setHeader({units:v}))}
      {check(t('عنوان الفترة مرة واحدة','Show period once above table'),h.period,v=>setHeader({period:v}))}
      {[['rateText','النسبة','Rate'],['qtyText','الكمية','Qty.'],['countText','العدد','Count'],['valueText','القيمة','Value']].map(([k,a,b])=>
        <label key={k}>{t(a,b)}<input dir="auto" maxLength={40} placeholder={t(a,b)} value={h[k]||''} onChange={e=>setHeader({[k]:e.target.value})}/></label>)}
    </details>
    {check(t('عدد القطع على الغلاف','Item count on cover'),c.showStageCount!==false,v=>patch({showStageCount:v}))}
    {check(t('ملاحظات المراحل على الغلاف','Stage notes on cover'),c.showStageNotes,v=>patch({showStageNotes:v}))}
    {check(t('إظهار المراحل الصفرية','Show zero stages'),c.zeroStages,v=>patch({zeroStages:v}))}
    {check(t('حركة الكميات والقيم لكل مرحلة','Stage movement history'),c.stageHistory,v=>patch({stageHistory:v}))}
    {c.stageHistory&&check(t('عرض عدد القطع بدلاً من الكمية المقاسة في حركة المراحل','Use piece counts in stage movement history'),c.stageHistoryCount,v=>patch({stageHistoryCount:v}))}
    {rows.map((col,i)=>{
      const stage=stages.get(col.id);
      const change=diff=>patch({stageColumns:rows.map(r=>col===r?{...r,...diff}:r)});
      return <div className="pc-edit-col" key={col.id}>
        <div>{check(stage.name+' · '+stage.percent+'%',!col.hidden,v=>change({hidden:!v}))}
          <button type="button" aria-label={t('رفع ','Move up ')+stage.name} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button>
          <button type="button" aria-label={t('خفض ','Move down ')+stage.name} disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button></div>
        {!col.hidden&&<select aria-label={stage.name} value={col.display||''} onChange={e=>change({display:e.target.value})}>
          <option value="">{t('مثل الملخص','Use summary setting')}</option>{options}</select>}
        {stage.note&&<small dir="auto">{stage.note}</small>}
      </div>;
    })}
  </>;
}

export function LetterControls({c,t,check,patch}){
  const v={...schema.defaults.letter,...c.letter};
  const set=diff=>patch({letter:{...v,...diff}});
  const show=!c.columns?.sections?.letter?.hidden&&!!c.columns?.sections?.letter;
  const enable=on=>patch({columns:{...c.columns,sections:{...c.columns?.sections,letter:{...c.columns?.sections?.letter,hidden:!on}}}});
  return <>
    {check(t(...schema.labels.letter),show,enable)}
    <small>{t('غيّر موقع الخطاب من قائمة ترتيب الأقسام.','Move the letter in Sections & order.')}</small>
    <label>{t('لغة الخطاب','Letter language')}<select value={v.language} onChange={e=>set({language:e.target.value})}>
      <option value="report">{t('لغة التقرير','Match report')}</option><option value="ar">العربية</option><option value="en">English</option><option value="both">العربية + English</option>
    </select></label>
    <label>{t('الجهة المرسل إليها','Recipient')}<input dir="auto" maxLength={200} value={v.recipient||''} placeholder={t('اسم العميل','Client name')} onChange={e=>set({recipient:e.target.value})}/></label>
    {check(t('جدول المبالغ','Amount table'),v.amounts!==false,amounts=>set({amounts}))}
    {v.amounts!==false&&<small>{t('ضع {amounts} في موضع الجدول بين المقدمة والخاتمة.','Place {amounts} between the introduction and closing to position the table.')}</small>}
    <small dir="ltr">{'{recipient} · {client} · {contractClause} · {project} · {contract} · {number} · {date} · {gross} · {additions} · {deductions} · {collections} · {previous} · {net} · {outstanding} · {company} · {signatory} · {position}'}</small>
    {['bodyAr','bodyEn'].map(key=><label key={key}>{key==='bodyAr'?'نص الخطاب':'Letter wording'}
      <textarea dir={key==='bodyAr'?'rtl':'ltr'} rows={7} maxLength={6000} value={v[key]} onChange={e=>set({[key]:e.target.value})}/></label>)}
    <button type="button" onClick={()=>set({bodyAr:schema.defaults.letter.bodyAr,bodyEn:schema.defaults.letter.bodyEn})}>{t('استعادة النص الافتراضي','Restore default wording')}</button>
    <label>{t('حجم الخط','Letter font size')}<input type="number" min={8} max={16} value={v.size} onChange={e=>set({size:e.target.value})}/></label>
    <label>{t('محاذاة النص','Text alignment')}<select value={v.align} onChange={e=>set({align:e.target.value})}>
      <option value="start">{t('البداية','Start')}</option><option value="center">{t('الوسط','Center')}</option><option value="justify">{t('ضبط','Justify')}</option>
    </select></label>
    <label>{t('موضع التوقيع','Signature placement')}<select value={v.signature} onChange={e=>set({signature:e.target.value})}>
      <option value="start">{t('البداية','Start')}</option><option value="center">{t('الوسط','Center')}</option><option value="end">{t('النهاية','End')}</option><option value="none">{t('بدون توقيع','No signature')}</option>
    </select></label>
    {v.signature!=='none'&&<>
      <label>{t('المفوض بالتوقيع','Authorized signatory')}<input dir="auto" maxLength={100} value={v.name||''} placeholder={t('أول موقّع','First signatory')} onChange={e=>set({name:e.target.value})}/></label>
      <label>{t('المنصب','Position')}<input dir="auto" maxLength={100} value={v.position||''} onChange={e=>set({position:e.target.value})}/></label>
      {check(t('ختم الشركة','Company stamp'),v.stamp,stamp=>set({stamp}))}
    </>}
  </>;
}
