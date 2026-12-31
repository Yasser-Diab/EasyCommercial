import React,{useCallback,useEffect,useRef,useState} from 'react';

export default function Employees({api,l,employees}){
  const panel=useRef(null);
  const [roster,setRoster]=useState(null);
  const [selected,select]=useState('');
  const [code,setCode]=useState('');
  const [error,showError]=useState(false);
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    const data=await api.request('/api/cloud/invitations');
    setRoster(data);
  },[api,employees]);
  useEffect(()=>{load().catch(()=>showError(true))},[load]);
  const user=roster?.users.find(row=>String(row.id)===selected);
  const state={
    pending:l('بانتظار التفعيل','Awaiting activation'),linked:l('مرتبط','Linked'),
    disabled:l('موقوف','Suspended'),available:l('غير مرتبط','Unlinked')
  };
  async function change(action,email){
    if(!user||busy)return;
    setBusy(true);setCode('');showError(false);
    try{
      const result=await api.request('/api/cloud/invitations',{method:'POST',body:JSON.stringify({action,email,employee:user.id})});
      setCode(result.challenge||'');
      panel.current?.dispatchEvent(new Event('draft-saved',{bubbles:true}));
      await load();
    }catch{showError(true)}finally{setBusy(false)}
  }
  return <section ref={panel} className="panel users-panel" id="settings-users">
    <div className="panel-head"><h2>{l('ربط حسابات الموظفين','Employee accounts')}</h2>
      {roster&&<span className="user-chip">{roster.active}{roster.seats===100000?"":" / "+roster.seats} {l('مقاعد','seats')}</span>}</div>
    <p>{l('تظل صلاحيات كل موظف مرتبطة بملفه في هذه الشركة.','Each employee keeps their permissions in this company.')}</p>
    <form className="form-grid user-form" onSubmit={e=>{e.preventDefault();change('invite',new FormData(e.currentTarget).get('email'))}}>
      <label>{l('الموظف','Employee')}
        <select disabled={busy} value={selected} onChange={e=>{select(e.target.value);setCode('');showError(false)}}>
          <option value="">{l('اختر موظفًا','Choose an employee')}</option>
          {roster?.users.map(row=><option key={row.id} value={row.id}>{row.display_name} · {row.username} · {row.role} · {state[row.state]}</option>)}
        </select>
      </label>
      {user&&['available','pending'].includes(user.state)&&<>
        <label key={selected}>{l('بريد الموظف الإلكتروني','Employee email')}<input dir="ltr" type="email" required name="email" autoComplete="off" onChange={()=>setCode('')}/></label>
        <button type="submit" disabled={busy||roster.active>=roster.seats} className="primary">{user.state==='pending'?l('استبدال رمز التفعيل','Replace activation code'):l('إنشاء رمز تفعيل','Create activation code')}</button>
      </>}
      {user&&user.state!=='available'&&<button type="button" disabled={busy}
        onClick={()=>change(user.state==='disabled'?'restore':'revoke')}>{user.state==='disabled'?l('إعادة التفعيل','Restore access'):user.state==='pending'?l('إلغاء الدعوة','Cancel invitation'):l('إيقاف الدخول','Suspend access')}</button>}
    </form>
    {code&&<div><p>{l('سلّم الرمز للموظف بعد التحقق من بريده. صالح لمدة ٣٠ دقيقة ولمرة واحدة.','Verify the employee’s email before sharing this single-use code privately. It expires in 30 minutes.')}</p>
      <input dir="ltr" aria-label={l('رمز التفعيل','Activation code')} readOnly value={code} onFocus={e=>e.target.select()}/>
      <button type="button" onClick={()=>setCode('')}>{l('إخفاء الرمز','Hide code')}</button></div>}
    {error&&<p role="alert">{l('تعذر إتمام العملية. تحقق من حساب الموظف والمقاعد المتاحة.','Check the employee account and available seats.')}</p>}
  </section>;
}
