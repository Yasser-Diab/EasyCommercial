import {lazy,Suspense,useCallback,useState} from 'react';
import {Building2,ContactRound,FileSliders,Image,Plus,Pencil,Save,Trash2,ShieldAlert,Check} from 'lucide-react';
import {Combobox,Dialog,Field,Problem,ProjectDetailsFields,queryString,useCertificateApi,useDebounce,useResource} from './shared.jsx';
import {confirmDiscard,useUnsavedChanges} from '../unsaved-changes.js';
import {LogoInput} from '../report-logos.jsx';
import './certificates.css';
import './customer-settings.css';

const SettingsForm=lazy(()=>import('./CertificateOperations.jsx').then(m=>({default:m.SettingsForm})));
const groups=[
  ['هوية العميل','Identity',[
    ['name','اسم العميل','Customer name'],['display_name','الاسم الظاهر','Display name'],
    ['alternate_name','الاسم باللغة الأخرى','Name in other language'],['code','كود العميل','Customer code'],
    ['category','نوع العميل','Customer type'],['legal_name','الاسم القانوني / الضريبي','Registered / tax name']]],
  ['التواصل والعناوين','Contacts and addresses',[
    ['phone','هاتف الشركة','Company phone'],['mobile','الهاتف المحمول','Mobile'],['email','البريد الإلكتروني','Email'],['website','الموقع الإلكتروني','Website'],
    ['contact_name','مسؤول التواصل','Contact name'],['contact_position','وظيفة مسؤول التواصل','Contact position'],
    ['contact_phone','هاتف مسؤول التواصل','Contact phone'],['contact_email','بريد مسؤول التواصل','Contact email'],
    ['country','الدولة','Country'],['city','المدينة','City'],['postal_code','الرمز البريدي','Postal code'],
    ['address','عنوان المقر الرئيسي','Head office address'],['billing_address','عنوان المراسلات والفواتير','Billing address'],
    ['print_contact','بيانات التواصل المطبوعة','Printed contact']]],
  ['التسجيل الضريبي والملاحظات','Registration and notes',[
    ['tax_no','رقم التسجيل الضريبي','Tax registration no.'],['commercial_registration','رقم السجل التجاري','Commercial registration no.'],
    ['vat_registration','رقم تسجيل القيمة المضافة','VAT registration no.'],['tax_office','المأمورية الضريبية','Tax office'],['notes','ملاحظات العميل','Customer notes']]]
];
const opsFields=[
  ['owner','المالك','Owner'],['main_contractor','المقاول الرئيسي','Main contractor'],['consultant','الاستشاري','Consultant'],['approval_party','جهة الاعتماد','Approval authority'],
  ['location','الموقع','Location'],['building','المبنى','Building'],['site_phone','هاتف الموقع','Site phone'],
  ['quotation_ref','مرجع العرض','Quotation reference'],['finishing','التشطيب','Finishing'],['drawing_ref','مرجع الرسومات','Drawing reference'],
  ['drawing_revision','مراجعة الرسومات','Drawing revision'],['status','حالة المشروع','Project status'],
  ['start_date','تاريخ البدء','Start date'],['delivery_date','تاريخ التسليم','Delivery date'],['notes','الملاحظات','Notes']
];
const labels={
  approved:['أعمال أو مستندات معتمدة','Approved work or documents'],payments:['دفعات أو تحصيلات مرتبطة','Payments or collections'],
  certificates:['مستخلصات مسجلة','Payment certificates'],history:['حركات سابقة','Historical records'],work:['أعمال وأوامر تشغيل','Work or work orders'],
  items:['بنود تشغيل','Operational work items'],loading:['أوامر تحميل','Loading orders'],delivery:['أذون تسليم','Delivery notes'],
  inspections:['طلبات فحص واستلام','Inspection requests'],fabrication:['أوامر تصنيع','Fabrication orders'],
  linked:['مستندات مرتبطة بالتشغيل','Operational document links'],shared:['سجلات مرتبطة بأطراف أخرى','Shared records'],
  permission:['مسودات تتطلب صلاحية حذف','Drafts requiring delete permission']
};
const logos=[['customer','العميل','Customer'],['project','المشروع','Project'],['consultant','الاستشاري','Consultant'],['contractor','المقاول','Contractor']];
const loadText=t=>t('جارٍ التحميل…','Loading…');

export default function CustomersData({api,session,uiLanguage,initialCustomer,initialProject,onChanged}){
  const request=useCertificateApi(api,session),t=useCallback((ar,en)=>uiLanguage==='ar'?ar:en,[uiLanguage]);
  const [selected,setSelected]=useState(initialCustomer||null),[search,setSearch]=useState(''),[revision,reload]=useState(0);
  const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[notice,notify]=useState(''),[panel,show]=useState(null);
  const q=useDebounce(search);
  const choices=useResource(request,'/customers'+queryString({q}),revision);
  const path=selected?'/customers/'+selected.id:null;
  const {data,pending,error}=useResource(request,path?path+'/workspace':null,revision);
  const [section,setSection]=useState('profile');
  const customer=data?.customer;
  function discard(){return !busy&&(!dirty||confirmDiscard());}
  function choose(item){
    if(!discard())return;
    setDirty(false);setSelected(item);setSearch('');notify('');setSection('profile');show(null);
  }
  function changed(message,next=customer,project=null){
    show(null);setDirty(false);setSelected(next);notify(message);reload(v=>v+1);
    onChanged?.({id:customer.id,customer:next,project,notice:message});
  }
  const count=data?data.projects.length+data.discovered.length:0;
  const common={request,t,path,close:()=>show(null)};
  return <div className="pc-workspace ec-customer-editor" dir={t('rtl','ltr')} data-localized>
    <section className="pc-panel pc-stack">
      <div className="ec-customer-heading">
        <div><h2>{t('بيانات العملاء','Customer details')}</h2>
          {customer&&<div className="ec-owner-name"><bdi>{customer.display_name}</bdi><bdi className="pc-chip">{customer.code}</bdi></div>}</div>
        <Combobox label={t('العميل','Customer')} selected={customer||selected} options={choices.data||[]} onSelect={choose} disabled={busy}
          onSearch={setSearch} onClear={()=>choose(null)} t={t}/>
        {data?.can_delete&&<button type="button" className="ec-remove-customer" disabled={busy||dirty} onClick={()=>show({kind:'delete'})}>
          <Trash2 size={16}/>{t('حذف العميل','Delete customer')}</button>}
      </div>
      {notice&&<p role="status" className="ec-settings-notice"><Check size={16}/>{notice}</p>}
      {pending&&<p role="status">{loadText(t)}</p>}
      <Problem error={choices.error||error} t={t}/>
      {error&&<button type="button" onClick={()=>reload(n=>n+1)}>{t('إعادة المحاولة','Retry')}</button>}
      {data&&<>
        <nav className="ec-customer-nav" aria-label={t('إعدادات العميل','Customer settings')}>
          {['profile','projects'].map(key=><button key={key} type="button" aria-pressed={section===key} onClick={()=>{
            if(section!==key&&discard()){setDirty(false);notify('');setSection(key);}
          }}>{key==='profile'?<><ContactRound size={17}/>{t('بيانات العميل','Customer profile')}</>:<><Building2 size={17}/>{t('المشروعات','Projects')} <bdi>{count}</bdi></>}</button>)}
          {data.can_edit&&<button type="button" disabled={busy} onClick={()=>show({kind:'logos'})}><Image size={16}/>{t('الشعارات','Logos')}</button>}
          {data.can_defaults&&<button type="button" onClick={()=>show({kind:'defaults'})}><FileSliders size={16}/>{t('إعدادات المستخلصات','Certificate defaults')}</button>}
        </nav>
        {section==='profile'?<CustomerForm key={customer.id+':'+revision} data={customer} {...{request,t,setDirty,setBusy}} canEdit={data.can_edit}
          saved={next=>changed(t('تم حفظ بيانات العميل.','Customer details saved.'),next)}/>:
          <ProjectList {...{data,t,show,initialProject}}/>}
      </>}
    </section>
    {data&&panel?.kind==='project'&&<ProjectDialog {...common} project={panel.project} sourceName={panel.sourceName} readOnly={panel.readOnly}
      canOps={data.can_ops} saved={project=>changed(t('تم حفظ المشروع.','Project saved.'),customer,project)}/>}
    {data&&panel?.kind==='delete'&&<DeleteCustomer {...common} customer={customer} done={()=>changed(t('تم حذف العميل','Deleted customer')+' · '+customer.display_name,null)}/>}
    {data&&['logos','defaults'].includes(panel?.kind)&&<CustomerOptions {...common} {...panel} customer={customer}
      saved={()=>{show(null);notify(t('تم حفظ الإعدادات.','Settings saved.'));}}/>}
  </div>;
}

export function CustomerForm({data,request,t,canEdit,saved,setDirty,setBusy:onBusy}){
  const [changes,change]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(null);
  const draft={...data,...changes},dirty=!!Object.keys(changes).length;
  useUnsavedChanges(dirty,{navigation:true});
  function update(key,value){
    const next={...changes,[key]:value};
    if(value===(data[key]??''))delete next[key];
    change(next);setDirty?.(!!Object.keys(next).length);
  }
  async function save(event){
    event.preventDefault();if(!dirty||!canEdit||busy)return;
    setBusy(true);onBusy?.(true);setError(null);
    try{
      const next=await request('/customers/'+data.id,{method:'PUT',body:{...changes,stamp:data.stamp}});
      change({});setDirty?.(false);await saved(next);
    }catch(cause){setError(cause);}
    finally{setBusy(false);onBusy?.(false);}
  }
  return <form className="pc-stack ec-owner-form" onSubmit={save}>
    {!canEdit&&<p className="pc-caption">{t('عرض فقط','Read only')}</p>}
    {groups.map(([ar,en,fields])=><fieldset key={en} disabled={!canEdit||busy}>
      <legend>{t(ar,en)}</legend>
      <div className="pc-form">{fields.map(([key,arabic,english])=><Field key={key} label={t(arabic,english)} className={key==='notes'?'pc-span':''}>
        {key==='category'?<select value={draft.category||''} onChange={e=>update(key,e.target.value)}>
          <option value="">—</option><option value="retail">{t('فرد','Individual')}</option><option value="corporate">{t('شركة','Company')}</option></select>:
        key==='notes'?<textarea rows={2} maxLength={4000} dir="auto" value={draft.notes||''} onChange={e=>update(key,e.target.value)}/>:
          <input name={key} dir={['code','email','contact_email','website','mobile','phone','contact_phone'].includes(key)?'ltr':'auto'}
            inputMode={key.includes('phone')||key==='mobile'?'tel':key.includes('email')?'email':undefined}
            required={key==='name'||key==='code'} maxLength={key==='code'?80:key==='address'||key==='billing_address'?2000:600}
            value={draft[key]??''} onChange={e=>update(key,e.target.value)}/>}
      </Field>)}</div>
    </fieldset>)}
    <Problem error={error} t={t}/>
    {canEdit&&<div className="pc-toolbar"><button type="submit" className="primary" disabled={!dirty||busy}><Save size={16}/>{t('حفظ بيانات العميل','Save customer data')}</button>
      {dirty&&<button type="button" disabled={busy} onClick={()=>{change({});setDirty?.(false);setError(null);}}>{t('إلغاء التعديلات','Discard changes')}</button>}</div>}
  </form>;
}

function ProjectList({data,t,show,initialProject}){
  const [term,search]=useState('');
  const rows=[...data.projects,...data.discovered.map(name=>({name,sourceName:name}))].filter(p=>
    [p.name,p.alternate_name,p.address,p.code,p.contract_ref,p.customer_project_code].some(v=>v&&String(v).toLowerCase().includes(term.trim().toLowerCase())));
  if(initialProject?.id)rows.sort((a,b)=>Number(b.id===initialProject.id)-Number(a.id===initialProject.id));
  return <section className="pc-stack">
    <div className="pc-toolbar ec-project-search">
      <input type="search" aria-label={t('بحث في المشروعات','Search projects')} placeholder={t('اسم المشروع أو الكود أو العقد','Project name, code or contract')} value={term} onChange={e=>search(e.target.value)}/>
      {data.can_add&&<button type="button" className="primary" onClick={()=>show({kind:'project'})}><Plus size={16}/>{t('مشروع جديد','New project')}</button>}
    </div>
    {!rows.length&&<p className="pc-caption">{term?t('لا توجد نتائج','No results'):t('لا توجد مشروعات مرتبطة بهذا العميل.','No linked projects yet.')}</p>}
    <div className="ec-client-projects">{rows.map(p=><article key={p.id||'legacy:'+p.name}>
      <div className="ec-project-title"><h3 dir="auto">{p.name}</h3><bdi className="pc-chip">{p.code||t('من المستندات','From documents')}</bdi></div>
      <div className="pc-caption" dir="auto">{[p.alternate_name,p.customer_project_code,p.address,p.contract_ref,p.contract_date].filter(Boolean).join(' · ')}</div>
      <div className="pc-toolbar">
        <button type="button" onClick={()=>show({kind:'project',project:p.id?p:null,sourceName:p.sourceName,readOnly:!data.can_manage})}>
          <Pencil size={15}/>{data.can_manage?t('تعديل المشروع','Edit project'):t('عرض البيانات','View details')}</button>
        {p.id&&data.can_manage&&<>
          <button type="button" onClick={()=>show({kind:'logos',project:p})}><Image size={15}/>{t('الشعارات','Logos')}</button>
          <button type="button" onClick={()=>show({kind:'defaults',project:p})}><FileSliders size={15}/>{t('المستخلصات','Certificates')}</button>
        </>}
      </div>
    </article>)}</div>
  </section>;
}

function ProjectDialog({project,sourceName,path,request,t,canOps,readOnly,close,saved}){
  const [changes,set]=useState({}),[ops,edit]=useState({}),[busy,wait]=useState(false),[error,fail]=useState(null);
  const draft={currency:'EGP',name:sourceName||'',...project,...changes};
  const dirty=!!(Object.keys(changes).length||Object.keys(ops).length);
  const title=readOnly?t('بيانات المشروع','Project details'):project||sourceName?t('تعديل المشروع','Edit project'):t('مشروع جديد','New project');
  async function save(event){
    event.preventDefault();if(readOnly||busy)return;
    wait(true);fail(null);
    try{
      const result=await request(path+'/projects',{method:'POST',body:{
        ...(project?{id:project.id,stamp:project.stamp}:{source_name:sourceName}),
        changes:{...changes,...(!project&&{name:draft.name,currency:draft.currency}),...(Object.keys(ops).length>0&&{operations:ops})}
      }});
      saved(result);
    }catch(e){fail(e);}finally{wait(false);}
  }
  return <Dialog {...{t,title,dirty}} wide onClose={()=>!busy&&close()}>
    <form className="pc-stack ec-owner-form" onSubmit={save}>
      {sourceName&&<p className="pc-caption">{t('هذا الاسم وارد في المستندات. الحفظ يربطه بمشروع لهذا العميل.','This name was found on documents. Saving links them to a project for this customer.')}</p>}
      <fieldset disabled={readOnly||busy}><legend>{t('بيانات المشروع والعقد','Project and contract')}</legend>
        <ProjectDetailsFields {...{draft,t}} editableCode creating={!project} onChange={(key,value)=>set({...changes,[key]:value})}/>
      </fieldset>
      {project?.operations&&<fieldset disabled={readOnly||busy||!canOps}><legend>{t('التنفيذ والموقع','Operations and site')}</legend>
        <div className="pc-form">{opsFields.map(([key,ar,en])=><Field key={key} label={t(ar,en)}>
          <input dir="auto" type={key.endsWith('_date')?'date':'text'} value={ops[key]??project.operations[key]??''}
            onChange={e=>edit({...ops,[key]:e.target.value})}/>
        </Field>)}</div>
      </fieldset>}
      <Problem error={error} t={t}/>
      {!readOnly&&<div className="pc-toolbar"><button className="primary" type="submit" disabled={busy||(!dirty&&!sourceName)}>
        <Save size={16}/>{t('حفظ بيانات المشروع','Save project details')}</button></div>}
    </form>
  </Dialog>;
}

function DeleteCustomer({customer,path,request,t,close,done}){
  const [checked,confirm]=useState(false),[busy,wait]=useState(false),[error,fail]=useState(null),[revision,reload]=useState(0);
  const plan=useResource(request,path+'/removal',revision),data=plan.data;
  async function remove(){
    if(!data||data.blocked||busy||(data.drafts.length&&!checked))return;
    wait(true);fail(null);
    try{
      await request(path,{method:'DELETE',body:{stamp:data.stamp,confirm_customer:true,delete_drafts:checked}});
      done();
    }catch(e){fail(e);confirm(false);reload(n=>n+1);}finally{wait(false);}
  }
  return <Dialog title={t('مراجعة حذف العميل','Review customer deletion')} t={t} dirty={false} onClose={()=>!busy&&close()}>
    <div className="pc-stack ec-customer-removal">
      <h3><bdi>{data?.name||customer.display_name}</bdi> · <bdi>{data?.code||customer.code}</bdi></h3>
      {plan.pending&&<p role="status">{t('جارٍ التحقق من المستندات والمشروعات…','Checking documents and projects…')}</p>}
      <Problem error={plan.error||error} t={t}/>
      {data&&(data.blocked?<>
        <strong><ShieldAlert size={17}/> {t('لا يمكن حذف العميل لوجود سجلات مرتبطة','Linked records prevent deletion')}</strong>
        <ul>{Object.keys(data.problems).map(key=><li key={key}>{t(...labels[key])}</li>)}</ul>
      </>:<>
        <p>{t('سيُحذف العميل نهائيًا مع بياناته وإعداداته ومشروعاته الفارغة. لا يمكن التراجع عن الحذف.','This permanently deletes the customer, their settings and empty projects. This cannot be undone.')}</p>
        {data.projects.length>0&&<div><strong>{t('المشروعات','Projects')} · {data.projects.length}</strong>
          <ul>{data.projects.map(p=><li key={p.id}><bdi>{p.code}</bdi> · <bdi>{p.name}</bdi></li>)}</ul></div>}
        {data.drafts.length>0&&<div className="ec-draft-warning">
          <strong>{t('تحذير — ستُحذف هذه المسودات وجميع بنودها نهائيًا','Warning — these drafts and all their lines will be permanently deleted')}</strong>
          <ul>{data.drafts.map(d=><li key={d.id}>{d.document_type==='invoice'?t('فاتورة','Invoice'):t('عرض سعر','Price offer')} <bdi>{d.operation_no||d.document_no}</bdi> · <bdi>{d.project}</bdi></li>)}</ul>
          <label className="pc-check"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>confirm(e.target.checked)}/>
            {t('أوافق على حذف جميع المسودات الموضحة أعلاه','Delete all drafts listed above')} ({data.drafts.length})</label>
        </div>}
      </>)}
      <div className="pc-toolbar">
        <button type="button" onClick={close} disabled={busy}>{t('إلغاء','Cancel')}</button>
        {data&&!data.blocked&&<button type="button" className="ec-remove-customer" onClick={remove} disabled={busy||!!(data.drafts.length&&!checked)}>
          <Trash2 size={16}/>{t('تأكيد الحذف النهائي','Confirm permanent deletion')}</button>}
      </div>
    </div>
  </Dialog>;
}

function CustomerOptions({customer,project,kind,path,request,t,close,saved}){
  const branding=kind==='logos';
  const url=branding?path+'/logos'+queryString({project_id:project?.id}):project?'/projects/'+project.id:path+'/settings';
  const {pending,data,error}=useResource(request,url);
  return <Dialog title={(branding?t('الشعارات','Logos'):t('إعدادات المستخلصات','Certificate settings'))+' · '+(project?.name||customer.display_name)}
    t={t} wide onClose={close}>
    {pending&&<p role="status">{loadText(t)}</p>}
    <Problem error={error} t={t}/>
    {data&&(branding?<LogoSettings {...{request,url,t,saved}} profile={data}/>:
      <Suspense fallback={<p>{loadText(t)}</p>}>
        <SettingsForm customerDefaults={!project} project={project?data:{id:customer.id,settings:data}} {...{t,request}} canManage onSaved={saved}/>
      </Suspense>)}
  </Dialog>;
}

function LogoSettings({request,url,profile,t,saved}){
  const [data,set]=useState(profile.data),[error,fail]=useState(null),[busy,wait]=useState(false);
  async function save(){
    wait(true);fail(null);
    try{await request(url,{method:'PUT',body:{data,version:profile.version}});saved();}
    catch(e){fail(e);}finally{wait(false);}
  }
  return <fieldset disabled={busy} className="pc-stack">
    <label className="pc-check"><input type="checkbox" checked={!!data.enabled} onChange={e=>set({...data,enabled:e.target.checked})}/>
      {t('إظهار الشعارات في التقارير','Show logos on reports')}</label>
    <div className="report-logo-cards">{logos.map(([key,ar,en])=><LogoInput key={key} label={t(ar,en)} t={t} value={data.logos?.[key]}
      onChange={value=>set({...data,logos:{...data.logos,[key]:value}})}/>)}</div>
    <Problem error={error} t={t}/>
    <div><button type="button" className="primary" onClick={save}><Save size={16}/>{t('حفظ الشعارات','Save logos')}</button></div>
  </fieldset>;
}
