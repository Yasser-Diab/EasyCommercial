import React,{useEffect,useState} from 'react';
import {Building2,LockKeyhole,LogOut,RefreshCw,ShieldCheck,Clock3,Plus,ChevronRight,ArrowLeft} from 'lucide-react';
import {ManualApproval} from '../ManualApproval.jsx';

function field(name,label,options={}) {
  return <label>{label}<input name={name} required maxLength={120} {...options}/></label>;
}
const day=ms=>new Date(ms).toISOString().slice(0,10);
const asDate=s=>Date.parse(s+'T23:59:59.999Z');
const minor=value=>Math.round(Number(value)*100);
const money=(n,c)=>new Intl.NumberFormat('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' '+c;
const statuses={pending:'في انتظار الموافقة',active:'نشط',expired:'منتهي',suspended:'موقوف',grace:'مهلة السداد',declined:'مرفوض'};
function RequestFields({t}){
  return <>
    {field('company',t('Company name','اسم الشركة'),{autoComplete:'organization'})}
    {field('contact',t('Contact name','اسم المسؤول'),{autoComplete:'name'})}
    {field('username',t('Login name','اسم الدخول'),{maxLength:70,autoComplete:'username'})}
  </>;
}
function Owner({data,call,t,en}) {
  const [section,setSection]=useState('companies'),[selected,select]=useState(null);
  const [filter,setFilter]=useState('all'),[editing,setEditing]=useState(null);
  const {companies,events,plans}=data;
  const chosen=companies.find(c=>c.id===selected);
  const tabs=[['companies',t('Companies','الشركات')],['plans',t('Plans','الباقات')],['history',t('Subscriptions & payments','الاشتراكات والمدفوعات')]];
  return <>
    <div className="heading"><h1><ShieldCheck/>{t('Platform settings','إعدادات المنصة')}</h1>
      <button onClick={()=>call()}><RefreshCw/>{t('Refresh','تحديث')}</button></div>
    <nav>{tabs.map(([id,label])=><button key={id} aria-pressed={section===id} onClick={()=>{setSection(id);select(null)}}>{label}</button>)}</nav>
    {section==='plans' && <div className="columns">
      <div>{plans.map(p=><button className="item" key={p.id} onClick={()=>setEditing(p)}><strong>{p.name}</strong><span>{p.seats} · {p.enabled?t('Enabled','مفعّلة'):t('Disabled','معطّلة')}</span><span>{money(p.monthly_minor,p.currency)} / {t('month','شهر')}</span></button>)}
        <button onClick={()=>setEditing(null)}><Plus/>{t('New plan','باقة جديدة')}</button></div>
      <form key={editing?.id||'new'} onSubmit={async e=>{
        e.preventDefault();const x=Object.fromEntries(new FormData(e.currentTarget));const form=e.currentTarget;
        if(await call('owner/plan',{id:editing?.id,name:x.name,enabled:x.enabled==='on',currency:x.currency.toUpperCase(),seats:Number(x.seats),monthly_minor:minor(x.monthly),annual_minor:minor(x.annual)})){form.reset();setEditing(null)}
      }}>
        <h2>{editing?.name||t('New plan','باقة جديدة')}</h2>
        {field('name',t('Plan name','اسم الباقة'),{defaultValue:editing?.name})}
        <div className="pair">
          {field('seats',t('Users','المستخدمون'),{type:'number',min:1,defaultValue:editing?.seats||1})}
          {field('currency',t('Currency','العملة'),{pattern:'[A-Za-z]{3}',defaultValue:editing?.currency||'EGP'})}
          {field('monthly',t('Monthly','سعر الشهر'),{type:'number',min:0,step:'.01',defaultValue:editing?editing.monthly_minor/100:''})}
          {field('annual',t('Annual','سعر السنة'),{type:'number',min:0,step:'.01',defaultValue:editing?editing.annual_minor/100:''})}
        </div>
        <label className="check"><input type="checkbox" name="enabled" defaultChecked={!editing||!!editing.enabled}/>{t('Available for activation','متاحة للتفعيل')}</label>
        <button className="primary">{t('Save plan','حفظ الباقة')}</button>
      </form>
    </div>}
    {section==='companies' && !chosen && <>
      <div className="filters">{['all','pending','active','suspended','expired','grace','declined'].map(k=>
        <button key={k} aria-pressed={k===filter} onClick={()=>setFilter(k)}>{k==='all'?t('All','الكل'):t(k,statuses[k])} · {companies.filter(c=>k==='all'||c.status===k).length}</button>)}</div>
      <div className="cards">{companies.filter(c=>filter==='all'||c.status===filter).map(c=>
        <button key={c.id} className="item" onClick={()=>select(c.id)}>
          <span className={'badge '+c.status}>{t(c.status,statuses[c.status])}</span>
          <strong>{c.name}</strong><span>{c.contact}</span><bdi>{c.email}</bdi>
          <span>{c.expires?day(c.expires):day(c.created_at)} <ChevronRight/></span>
        </button>)}</div>
      {!companies.length&&<p>{t('New applications will appear here.','تظهر طلبات الشركات الجديدة هنا.')}</p>}
    </>}
    {section==='companies' && chosen && <><button onClick={()=>select(null)}><ArrowLeft/>{t('All companies','كل الشركات')}</button>
      <Review key={chosen.id+':'+chosen.revision} t={t} company={chosen} plans={plans.filter(p=>p.enabled)} call={call} edit={()=>setSection('plans')}/></>}
    {section==='history' && <section className="events">{events.map(e=>{
      const plan=JSON.parse(e.terms).plan;
      return <article key={e.id}><b>{e.company_name||e.company}</b>
        <span>{en?e.action:({approve:'تفعيل',renew:'تجديد',suspend:'إيقاف',resume:'استئناف',decline:'رفض'})[e.action]}</span>
        <span>{day(e.at)}</span><bdi>{e.receipt}</bdi><strong>{plan&&money(e.amount_minor,plan.currency)}</strong></article>;
    })}{!events.length&&<p>{t('No decisions recorded yet.','لا توجد قرارات مسجلة بعد.')}</p>}</section>}
    {!chosen&&data.next[section]&&<button onClick={()=>call('owner/page',{list:section,before:data.next[section]})}>
      {t('Load more','عرض المزيد')}</button>}
  </>;
}
function Review({company:c,plans,call,t,edit}){
  const [planId,choose]=useState(c.plan),[cycle,setCycle]=useState(c.cycle||'month');
  const plan=plans.find(p=>p.id===planId)||plans[0];
  const latest=new Date(Math.max(Date.now(),c.expires||0));
  const startDay=latest.getUTCDate();
  latest.setUTCMonth(latest.getUTCMonth()+(cycle==='year'?12:1),1);
  const maximum=new Date(Date.UTC(latest.getUTCFullYear(),latest.getUTCMonth()+1,0)).getUTCDate();
  latest.setUTCDate(Math.min(startDay,maximum));
  const act=(action,extra={})=>call('owner/decision',{action,id:c.id,revision:c.revision,...extra});
  return <div className="columns">
    <article><span className={'badge '+c.status}>{t(c.status,statuses[c.status])}</span>
      <h2>{c.name}</h2><p>{c.contact}</p><bdi>{c.email}</bdi>
      {c.expires&&<p>{c.expires===253402214400000?t('Company administrator access','صلاحية إدارة الشركة'):t('Paid through','مدفوع حتى')+' '+day(c.expires)}</p>}
      <div className="filters">{[['pending','decline',t('Decline','رفض')],['active','suspend',t('Suspend','إيقاف')],['suspended','resume',t('Resume','استئناف')]].map(([s,a,l])=>s===c.state&&<button key={s} onClick={()=>{if(window.confirm(l+' · '+c.name+'?'))act(a)}}>{l}</button>)}</div>
    </article>
    {plan?<form onSubmit={e=>{
      e.preventDefault();const x=Object.fromEntries(new FormData(e.currentTarget));
      act(c.state==='pending'||c.state==='declined'?'approve':'renew',{plan:plan.id,cycle,amount_minor:minor(x.amount),receipt:x.receipt,expires:asDate(x.expires),grace_until:asDate(x.grace||x.expires),confirmed:x.confirmed==='on'});
    }}>
      <h2>{t('Payment confirmation','تأكيد السداد')}</h2>
      <div className="pair">
        <label>{t('Plan','الباقة')}<select value={plan.id} onChange={e=>choose(e.target.value)}>{plans.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
        <label>{t('Billing cycle','دورة السداد')}<select value={cycle} onChange={e=>setCycle(e.target.value)}><option value="month">{t('Monthly','شهري')}</option><option value="year">{t('Annual','سنوي')}</option></select></label>
      </div>
      <div key={plan.id+cycle} className="pair">
        {field('amount',t('Received','المبلغ المستلم')+' · '+plan.currency,{type:'number',min:0,step:'.01',defaultValue:(cycle==='month'?plan.monthly_minor:plan.annual_minor)/100})}
        {field('receipt',t('Receipt reference','مرجع التحصيل'))}
        {field('expires',t('Paid through','مدفوع حتى'),{type:'date',defaultValue:day(latest)})}
        {field('grace',t('Grace through (optional)','نهاية المهلة (اختياري)'),{required:false,type:'date'})}
      </div>
      <label className="check"><input name="confirmed" type="checkbox" required/>{t('I verified the contact address and payment.','تحققت من عنوان البريد الإلكتروني والسداد.')}</label>
      <button className="primary">{c.state==='pending'||c.state==='declined'?t('Approve company','اعتماد الشركة'):t('Renew subscription','تجديد الاشتراك')}</button>
    </form>:<article><p>{t('Create an enabled plan to approve a subscription.','أضف باقة مفعّلة لاعتماد الاشتراك.')}</p><button onClick={edit}>{t('Plans','الباقات')}</button></article>}
  </div>;
}
export default function Platform({session,onOpen}){
  const [manage,showManagement]=useState(!onOpen);
  const sessionKey='ecPilot';
  const [restoring,setRestoring]=useState(!!session),[retry,setRetry]=useState(false);
  const [en,lang]=useState(true),[mode,setMode]=useState('email'),[me,setMe]=useState(null),[company,choose]=useState(null);
  const [owner,setOwner]=useState(null),[error,warn]=useState(''),[busy,wait]=useState(false);
  const t=(a,b)=>en?a:b;
  async function request(path,body){
    if(session){
      try{return await session.call(path,body)}
      catch(e){if(e.status===401)signOut();throw e}
    }
    const r=await fetch('/api/'+path,{redirect:'error',method:body?'POST':'GET',headers:{Authorization:'Bearer '+sessionStorage.getItem(sessionKey),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    if(r.status===401)signOut();
    if(!r.ok)throw new Error(data.error);
    return data;
  }
  function signOut(){
    if(!session)sessionStorage.removeItem(sessionKey);
    setMe(null);setOwner(null);choose(null);setMode('email');setRetry(false);
    showManagement(!onOpen);
  }
  async function call(path,body) {
    if(busy)return;
    warn('');wait(true);
    try {
      const result=path?await request(path,body):null;
      if(path==='owner/page'){
        const list=body.list;
        setOwner(old=>({...old,[list]:old[list].concat(result.rows),next:{...old.next,[list]:result.next}}));
        return true;
      }
      if(path==='logout'||path==='password'){signOut();return true}
      if(!session&&result?.token)sessionStorage.setItem(sessionKey,result.token);
      if(path==='open'){if(onOpen)onOpen(result);else choose(result);return true}
      const user=await request('me');setMe(user);
      if(user.owner)setOwner(await request('owner'));
      setMode('email');
      return true;
    }catch(e){warn(e.message);return false}finally{wait(false)}
  }
  async function restore(){
    setRestoring(true);setRetry(false);warn('');
    try{
      if(!await session.restore())return;
      const id=session.lastCompany();
      if(id){
        try{onOpen(await request('open',{id}));return}
        catch(e){
          if(e.status!==403)throw e;
          session.select(null);
        }
      }
      if(!await call())setRetry(true);
    }catch(e){
      if(e.status!==401)setRetry(true);
    }finally{setRestoring(false)}
  }
  useEffect(()=>{
    if(!session){if(sessionStorage.getItem(sessionKey))call();return}
    const ended=()=>signOut();
    window.addEventListener('ec-session-ended',ended);
    restore();
    return()=>window.removeEventListener('ec-session-ended',ended);
  },[]);
  useEffect(()=>{
    if(!retry)return;
    window.addEventListener('online',restore);
    return()=>window.removeEventListener('online',restore);
  },[retry]);
  return <div dir={en?'ltr':'rtl'} className="shell">
    <header><strong><Building2/> EasyCommercial</strong><small>{onOpen?t('Company access','دخول الشركات'):t('Cloud preview · Temporary sample data','معاينة سحابية · بيانات تجريبية مؤقتة')}</small>
      {me?.owner&&onOpen&&<button onClick={()=>showManagement(!manage)}>{manage?t('My companies','شركاتي'):t('Platform settings','إعدادات المنصة')}</button>}
      <button onClick={()=>lang(!en)}>{t('العربية','English')}</button>{me&&<button disabled={busy} onClick={()=>call('logout',{})}><LogOut/>{t('Sign out','تسجيل الخروج')}</button>}</header>
    {error&&<p role="alert">{error}</p>}
    <fieldset disabled={busy}>
      {restoring?<article className="access" role="status">{t('Restoring your session…','جارٍ استعادة جلستك…')}</article>
        :retry?<article className="access">
          <h2>{t('Could not reopen your session','تعذّر استعادة جلستك')}</h2>
          <p>{t('Check your connection and try again. Your sign-in is still saved.','تحقق من اتصالك وأعد المحاولة. ما زالت بيانات الدخول محفوظة.')}</p>
          <button className="primary" onClick={restore}>{t('Retry','إعادة المحاولة')}</button>
          <button onClick={()=>call('logout',{})}>{t('Sign out','تسجيل الخروج')}</button>
        </article>
        :!me?<form className="access" onSubmit={e=>{e.preventDefault();call(mode==='register'||mode==='activate'?mode:'login',Object.fromEntries(new FormData(e.currentTarget)))}}>
        <LockKeyhole/><h1>{mode==='activate'?t('Activate account','تفعيل الحساب'):mode==='register'?t('Register a company','تسجيل شركة'):t('Sign in','تسجيل الدخول')}</h1>
        <nav>{[['email',t('Email','البريد الإلكتروني')],['company',t('Company login','دخول الشركة')],['register',t('Register','تسجيل')]].map(([id,label])=>
          <button key={id} type="button" aria-pressed={mode===id} onClick={()=>{setMode(id);warn('')}}>{label}</button>)}</nav>
        {mode==='register'&&<RequestFields t={t}/>}
        {mode==='activate'&&field('challenge',t('Single-use activation code','رمز التفعيل لمرة واحدة'),{type:'password',dir:'ltr',maxLength:64,autoComplete:'one-time-code'})}
        {mode==='company'?<>{field('company',t('Company name','اسم الشركة'))}{field('username',t('Login name','اسم الدخول'))}</>:field('email',t('Email','البريد الإلكتروني'),{type:'email',dir:'ltr',autoComplete:'username'})}
        {field('password',t('Password','كلمة المرور')+(['register','activate'].includes(mode)?t(' · 15 characters minimum',' · ١٥ حرفًا على الأقل'):''),{type:'password',minLength:['register','activate'].includes(mode)?15:1,maxLength:256,autoComplete:['register','activate'].includes(mode)?'new-password':'current-password'})}
        <button className="primary">{mode==='register'?t('Request approval','طلب الاعتماد'):t('Continue','متابعة')}</button>
        {onOpen&&mode==='email'&&<button type="button" onClick={()=>{setMode('activate');warn('')}}>{t('Use an activation code','استخدام رمز تفعيل')}</button>}
        {mode==='register'&&<small>{t('Have an account? Sign in to add another company.','لديك حساب؟ سجل الدخول لإضافة شركة أخرى.')}</small>}
      </form>:me.owner&&owner&&manage?<Owner data={owner} call={call} en={en} t={t}/>:company?<article className="access">
        <h1>{company.name}</h1><p>{company.role}</p><p>{t('Access confirmed. Business records stay on the existing server during the pilot.','تم تأكيد الصلاحية. تظل بيانات العمل على الخادم الحالي أثناء التجربة.')}</p>
        <button onClick={()=>choose(null)}>{t('All companies','كل الشركات')}</button>
      </article>:<>
        <div className="heading"><h1>{t('My companies','شركاتي')}</h1><button onClick={()=>call()}><RefreshCw/>{t('Refresh','تحديث')}</button></div>
        <p><bdi>{me.email}</bdi></p>
        {onOpen&&<details><summary>{t('Change password','تغيير كلمة المرور')}</summary>
          <form className="access" onSubmit={e=>{e.preventDefault();call('password',Object.fromEntries(new FormData(e.currentTarget)))}}>
            {field('current',t('Current password','كلمة المرور الحالية'),{type:'password',autoComplete:'current-password'})}
            {field('password',t('New password · 15 characters minimum','كلمة مرور جديدة · ١٥ حرفًا على الأقل'),{type:'password',minLength:15,maxLength:256,autoComplete:'new-password'})}
            <button className="primary">{t('Change password and sign out on all devices','تغيير كلمة المرور وتسجيل الخروج من جميع الأجهزة')}</button>
          </form>
        </details>}<div className="cards">
          {me.companies.map(c=><article key={c.id}>
            <span className={'badge '+c.status}><Clock3/>{t(c.status,statuses[c.status])}</span>
            <h2>{c.name}</h2><small>{c.username}</small>
            {c.allowed?<><p>{c.expires===253402214400000?t('Company administrator access','صلاحية إدارة الشركة'):t('Paid through','مدفوع حتى')+' '+day(c.expires)}</p><button className="primary" onClick={()=>call('open',{id:c.id})}>{t('Open company','فتح الشركة')}</button></>:
              <ManualApproval showTitle={c.status!=="pending"} en={en} company={c.name} pending={c.status==='pending'} renewal={!!c.expires}/>}
          </article>)}
          <article><h2><Plus/>{t('Add another company','إضافة شركة أخرى')}</h2>
            <p>{t('Use the same email and password. Each company has its own approval and permissions.','بنفس البريد وكلمة المرور. لكل شركة اعتماد وصلاحيات مستقلة.')}</p>
            {mode==='add'?<form onSubmit={e=>{e.preventDefault();call('companies',Object.fromEntries(new FormData(e.currentTarget)))}}><RequestFields t={t}/><button className="primary">{t('Send request','إرسال الطلب')}</button></form>:<button onClick={()=>setMode('add')}>{t('Add company','إضافة شركة')}</button>}
          </article>
        </div>
      </>}
    </fieldset>
  </div>;
}

