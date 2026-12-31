import {StageColumns,LetterControls} from './PaymentReportControls.jsx'
import {useState} from 'react'
import {ArrowUp,ArrowDown,Copy,Save,Plus,Trash2} from 'lucide-react'
import IsoIpcProjectSetup from './IsoIpcProjectSetup.jsx'
import schema from '../../server/certificate-studio/schema.json'
import './payment-designer.css'

export default function PaymentDesigner({certificate,t,request,options,change,settings,setSettings,ready,canManageProject}){
  const [chosen,choose]=useState(''),[name,setName]=useState(''),[tab,setTab]=useState('sections')
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
  const c={...schema.defaults,...options.studio}
  const title=key=>t(...(tab==='cover'&&schema.coverLabels[key]||schema.labels[key]))
  const templates=settings?.templates||[]
  const apply=value=>{change(value);setMessage('');setError('')}
  const patch=changes=>apply({...options,studio:{...c,...changes}})
  const select=id=>{
    choose(id)
    const template=templates.find(p=>p.id===Number(id))
    setName(template?.name||'')
    const next=template?.options||{studio:{},language:certificate.header?.locale||'ar'}
    apply({...next,studio:{...next.studio,fileIds:c.fileIds,support:c.support}})
  }
  async function upload(event){
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    setBusy(true);setError('')
    try{
      if(file.size>10*1024*1024)throw new Error(t('الحد الأقصى 10 ميجابايت','Maximum size is 10 MB'))
      const base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(file)
      })
      const result=await request('/'+certificate.id+'/iso-ipc/attachments',{method:'POST',body:{name:file.name,mime:'application/pdf',base64}})
      const id=result.id.slice(7)
      setSettings(old=>({...old,files:[...old.files,{name:result.label,id}]}))
      patch({fileIds:[...(c.fileIds||[]),id]})
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  async function save(mode){
    setBusy(true);setError('');setMessage('')
    try{
      if(mode==='certificate'){
        const saved=await request('/'+certificate.id+'/report-settings',{method:'PUT',body:{version:certificate.version,revision:settings.revision,options}})
        setSettings({...settings,revision:saved.revision})
        setMessage(t('تم حفظ تنسيق المستخلص','Certificate layout saved'))
      }else{
        const result=await request('/'+certificate.id+'/report-templates',{method:'POST',body:{options,name,templateId:mode==='edit'?chosen:null}})
        setSettings({...settings,templates:result.templates})
        choose(String(result.templates.find(p=>p.name===result.name)?.id||''))
        setName(result.name)
        setMessage(t('تم حفظ القالب','Template saved'))
      }
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function check(label,value,onChange,disabled=false){
    return <label className="pc-check"><input type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked)} disabled={disabled}/>{label}</label>
  }
  function flags(keys){
    return <div className="pc-designer-checks">{keys.map(k=><div key={k}>{check(title(k),(c.flags?.[k]??schema.defaults.flags[k])!==false,value=>patch({flags:{...c.flags,[k]:value}}))}</div>)}</div>
  }
  function field(key,label,props={}){
    return <label>{label}<input {...props} value={c[key]??''} onChange={e=>patch({[key]:e.target.value})}/></label>
  }
  const order=c.order?.[tab]||schema.sets[tab]
  const move=(i,n)=>{
    const next=[...order]
    next.splice(n,0,...next.splice(i,1))
    patch({order:{...c.order,[tab]:next}})
  }
  function columns(){
    return <div className="pc-edit-cols">{order.map((key,i)=>{
      const config=c.columns?.[tab]?.[key]||{}
      const update=changes=>patch({columns:{...c.columns,[tab]:{...c.columns?.[tab],[key]:{...config,...changes}}}})
      const required=tab==='header'&&['customer','project'].includes(key)
      const hidden=config.hidden??schema.hidden[tab]?.includes(key)
      return <div key={key} className="pc-edit-col">
        <div>{check(title(key),!hidden,on=>update({hidden:!on}),required)}
          <button type="button" aria-label={t('رفع ','Move up ')+title(key)} disabled={!i} onClick={()=>move(i,i-1)}><ArrowUp size={15}/></button>
          <button type="button" aria-label={t('خفض ','Move down ')+title(key)} disabled={i===order.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={15}/></button>
        </div>
        {!hidden&&tab==='sections'&&key!=='cover'&&check(t('بدء صفحة جديدة','Start a new page'),config.newPage,on=>update({newPage:on}))}
        {!hidden&&<div>
          <input maxLength={100} placeholder={title(key)} aria-label={t('تسمية ','Label for ')+title(key)} value={config.label||''} onChange={e=>update({label:e.target.value})}/>
          {tab!=='sections'&&<>
            <select aria-label={t('محاذاة ','Align ')+title(key)} value={config.align||''} onChange={e=>update({align:e.target.value})}>
              <option value="">{t('تلقائي','Auto')}</option><option value="start">{t('بداية','Start')}</option>
              <option value="center">{t('وسط','Center')}</option><option value="end">{t('نهاية','End')}</option>
            </select>
            <input type="number" placeholder="%" aria-label={t('عرض % ','Width % ')+title(key)} value={config.width??''} min={1} max={100} onChange={e=>update({width:e.target.value||null})}/>
          </>}
        </div>}
      </div>
    })}</div>
  }
  function groups(key){
    const keys=c[key]
    return <><strong>{t('التجميع حسب','Group by')}</strong><div className="pc-designer-checks">{schema.groups.map(k=>{
      const required=k==='unit'||key==='coverGroups'&&schema.defaults.coverGroups.includes(k)
      return <div key={k}>{check(title(k),required||keys.includes(k),on=>patch({[key]:on?[...keys,k]:keys.filter(a=>a!==k)}),required)}</div>
    })}</div><small>{t('تظهر حقول التجميع المختارة فقط عند توفر بياناتها. لا تُجمع وحدات القياس المختلفة.','Only selected groups with data are shown. Different units are always kept separate.')}</small></>
  }
  function editor(key,label,initial,fields){
    const rows=c[key]||[]
    return <div className="pc-rule-list"><strong>{label}</strong>
      {rows.map((row,i)=><div key={i} className="pc-rule">
        {fields(row,p=>patch({[key]:rows.map((a,j)=>i===j?{...a,...p}:a)}))}
        <button type="button" aria-label={t('إزالة','Remove')} onClick={()=>patch({[key]:rows.filter((_,j)=>j!==i)})}><Trash2 size={15}/></button>
      </div>)}
      <button type="button" disabled={rows.length>=(key==='signatories'?12:60)} onClick={()=>patch({[key]:[...rows,initial]})}><Plus size={15}/>{label}</button>
    </div>
  }
  const isStudio=!options.layout||options.layout==='studio'
  return <section className="pc-designer" data-localized>
    <strong>{t('استوديو المستخلصات','Payment Certificate Studio')}</strong>
    <div className="pc-template-line">
      <select aria-label={t('قوالبي','My templates')} value={chosen} onChange={e=>select(e.target.value)}>
        <option value="">{t('تنسيق مخصص','Custom layout')}</option>
        {templates.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button type="button" onClick={()=>select('')}>{t('افتراضي','Reset')}</button>
    </div>
    <div className="pc-template-line">
      <input value={name} maxLength={80} placeholder={t('اسم القالب','Template name')} onChange={e=>setName(e.target.value)}/>
      {chosen&&<button type="button" disabled={busy||!ready||!name.trim()} onClick={()=>save('edit')}><Save size={15}/>{t('تحديث','Update')}</button>}
      <button type="button" disabled={busy||!ready||!name.trim()} onClick={()=>save('new')}><Copy size={15}/>{chosen?t('حفظ نسخة','Save copy'):t('حفظ قالب','Save template')}</button>
    </div>
    {settings?.canSave&&<button className="primary" type="button" disabled={busy||!ready} onClick={()=>save('certificate')}><Save size={16}/>{t('حفظ التنسيق لهذا المستخلص','Save layout for this certificate')}</button>}
    <small>{t('تُحفظ القوالب لحسابك. يُحفظ تنسيق المستخلص كنسخة مستقلة. تفاصيل الدفعات حسب صلاحية النسخة عند التصدير.','Templates are personal. Certificate layouts are independent copies. Receipt details depend on access at export.')}</small>
    {message&&<span role="status">{message}</span>}{error&&<span role="alert">{error}</span>}
    {isStudio&&<>
      <select className="pc-design-category" aria-label={t('تخصيص','Customize')} value={tab} onChange={e=>setTab(e.target.value)}>
        <option value="sections">{t('الأقسام وترتيب الصفحات','Sections & order')}</option>
        <option value="header">{t('بيانات الترويسة','Header fields')}</option>
        {['cover','summary','detail','finance','receipts'].map(k=><option key={k} value={k}>{title(k)}</option>)}
        <option value="payment">{t('أعمدة مراحل الدفع','Payment stage columns')}</option>
        <option value="letter">{title('letter')}</option>
        <option value="commercial">{t('تسميات الدفعات والمراحل','Transaction & stage labels')}</option>
        <option value="style">{t('الهوية والطباعة','Branding & typography')}</option>
        <option value="approvals">{t('المرفقات والتوقيعات والتذييل','Supporting documents, approvals & footer')}</option>
      </select>
      {tab==='cover'&&check(t('عرض المرحلة أسفل النسبة','Show payment stage below percentage'),c.stageBelow,on=>patch({stageBelow:on}))}
      {tab==='cover'&&check(t('دمج المطالبات المتطابقة','Consolidate matching claims'),c.consolidate,on=>patch({consolidate:on}))}
      {(tab==='summary'||tab==='cover'&&c.consolidate)&&groups(tab+'Groups')}
      {tab==='payment'&&<StageColumns {...{certificate,c,t,patch,check}}/>}
      {tab==='letter'&&<LetterControls {...{c,t,patch,check}}/>}
      {tab==='finance'&&flags(['position','balances','words','holds','stages'])}
      {tab==='finance'&&check(t('إخفاء الحركات الصفرية','Hide zero transactions'),c.hideZeros,on=>patch({hideZeros:on}))}
      {tab==='receipts'&&<small>{t('تفاصيل الدفعات متاحة حسب الصلاحية وخيارات النسخة فقط.','Payment details depend on access and the selected output variant.')}</small>}
      {order&&tab!=='sections'&&<small>{t('اترك العرض فارغًا للضبط التلقائي. العرض نسبة مئوية قابلة للتعديل حسب المحتوى.','Leave widths blank for automatic fitting. Percentage widths adapt to the available space.')}</small>}
      {order&&columns()}
      {tab==='commercial'&&<>
        <small>{t('تُحدّد القيم والنسب التعاقدية في إعدادات المشروع. هذه التسميات للطباعة فقط.','Set contractual values and percentages in project settings. These labels affect printing only.')}</small>
        {field('advance',t('تفاصيل الدفعة المقدمة','Advance payment details'))}
        {editor('stages',t('وصف لنسبة مطالبة دون مرحلة','Describe an unassigned claim percentage'),{name:'',percent:''},(r,edit)=><>
          <input type="number" min="0" max="100" step="any" placeholder="%" value={r.percent} onChange={e=>edit({percent:e.target.value})}/>
          <input placeholder={title('stage')} value={r.name} onChange={e=>edit({name:e.target.value})}/></>)}
        <datalist id="pc-transactions">{[...new Set(['ordinary_collections','advance_recovery','advance_receipts','reversed_advance_recovery','vat','works_insurance','final_insurance','social_insurance','other',
          ...(certificate.totals?.components||[]).map(r=>r.label||r.category).filter(Boolean)])].map(k=><option key={k} value={k}>{schema.labels[k]?title(k):k}</option>)}</datalist>
        {editor('transactions',t('قاعدة عرض حركة','Transaction display rule'),{match:'',label:'',condition:'nonzero'},(r,edit)=><>
          <input list="pc-transactions" placeholder={t('النوع أو الاسم','Type or name')} value={r.match} onChange={e=>edit({match:e.target.value})}/>
          <input placeholder={t('التسمية','Label')} value={r.label} onChange={e=>edit({label:e.target.value})}/>
          <select aria-label={t('شرط العرض','Display condition')} value={r.condition} onChange={e=>edit({condition:e.target.value})}><option value="nonzero">{t('غير صفر','Non-zero')}</option><option value="current">{t('حركة حالية','Current activity')}</option><option value="always">{t('دائمًا','Always')}</option><option value="hide">{t('إخفاء','Hide')}</option></select></>)}
      </>}
      {tab==='style'&&<>
       <IsoIpcProjectSetup projectId={certificate.project_id||certificate.project?.id} projectName={certificate.project?.name} request={request} t={t} canManage={canManageProject} onSaved={()=>apply({...options})}/>
       {flags(['company','contractor','client','consultant','projectLogo','qr'])}
       {field('company',t('اسم الشركة','Company name'))}{field('subtitle',t('السطر الثاني','Subtitle'))}
       <small>{t('تملأ شعارات الغلاف عرض الصفحة بارتفاع لا يقل عن ١٥٪ من ارتفاعها. المقاسات التالية للترويسة المختصرة.','Cover logos use a full-width band at least 15% of the page height. These dimensions apply to compact headers.')}</small>
       <div className="pc-designer-checks">
        {field('logoWidth',t('عرض الشعار بالملليمتر','Logo width (mm)'),{type:'number',min:15,max:60})}
        {field('logoHeight',t('ارتفاع الشعار بالملليمتر','Logo height (mm)'),{type:'number',min:8,max:28})}
        <label>{t('الخط','Font')}<select value={c.font} onChange={e=>patch({font:e.target.value})}>{['Arial','Tahoma','Segoe UI','Calibri','Times New Roman'].map(v=><option key={v}>{v}</option>)}</select></label>
        {field('size',t('الحجم','Size (pt)'),{type:'number',min:8,max:13,step:0.5})}
        <label>{t('وزن العناوين','Heading weight')}<select value={c.weight} onChange={e=>patch({weight:+e.target.value})}>{[400,500,600,700].map(v=><option key={v}>{v}</option>)}</select></label>
        {field('padding',t('تباعد الصفوف','Row spacing (mm)'),{type:'number',min:.5,max:3,step:.05})}
        {field('border',t('سُمك الحدود','Border (mm)'),{type:'number',min:0,max:.6,step:.01})}
        {[['accent','العناوين','Accent'],['text','النص','Text'],['head','رؤوس الأعمدة','Headers'],['row','الصفوف','Rows'],['line','الحدود','Borders'],['total','المجاميع','Totals']].map(([k,a,b])=><div key={k}>{field(k,t(a,b),{type:'color'})}</div>)}
       </div>
      </>}
      {tab==='approvals'&&<>
        {flags(['signers','stamp','pages','website','document','prepared','software'])}
        <small>{t('تُستخدم توقيعات المشروع إذا تُركت القائمة فارغة.','An empty list uses the project signatories.')}</small>
        {editor('signatories',title('signers'),{name:'',title:''},(r,edit)=><>
          <input placeholder={t('الاسم','Name')} value={r.name} onChange={e=>edit({name:e.target.value})}/>
          <input placeholder={t('المنصب أو الاعتماد','Role or approval')} value={r.title} onChange={e=>edit({title:e.target.value})}/></>)}
        <label>{title('support')}<textarea rows={3} maxLength={1200} value={c.support||''} onChange={e=>patch({support:e.target.value})}/></label>
        <small>{t('تُلحق ملفات PDF المختارة في نهاية المستخلص وتُدرج أسماؤها في Excel. لا تُحفظ المرفقات في القوالب.','Selected PDFs are appended at the end. Excel lists their names. Templates exclude attachments.')}</small>
        {settings?.files?.map(file=><div key={file.id}>{check(file.name,c.fileIds?.includes(file.id),on=>patch({fileIds:on?[...(c.fileIds||[]),file.id]:c.fileIds.filter(k=>k!==file.id)}))}</div>)}
        {settings?.canSave&&<label>{t('إرفاق مستند PDF','Add supporting PDF')}<input type="file" accept="application/pdf" onChange={upload} disabled={busy}/></label>}
      </>}
    </>}
  </section>
}
