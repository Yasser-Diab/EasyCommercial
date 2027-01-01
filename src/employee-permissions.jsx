import React, {createContext, useContext, useState} from 'react'
import {ArrowLeft, Check, Pencil, Search, ShieldCheck, UserMinus, X} from 'lucide-react'
import types from '../server/document-types.json'
import './employee-permissions.css'

const aliases = {price_offer:'offer', contractor_certificate:'contractor', claim:'contractor', payment:'payments', hd:'fabrication', installation:'work',progress:'work'}
const byKey = new Map(types.map(type=>[type[0],type]))
export const DocumentAccess = createContext(null)
export function canDocument(user,key,action='view') {
  const kind=aliases[key]||key
  if(!user)return false
  if(user.role==='manager')return true
  const row=user.document_permissions?.[kind]
  if(row)return row.view===true && row[action]===true
  if(user.role==='admin')return byKey.get(kind)?.[3]!=='project'||action==='view'
  // During a rolling upgrade a legacy profile can read, never delete.
  return !user.document_permissions && action==='view'
}
export function useDocumentAccess(){
  const user=useContext(DocumentAccess)
  return (key,action)=>!user||canDocument(user,key,action)
}
export function mayOpen(user,tab){
  const can=(id)=>canDocument(user,id)
  if(tab==='entry')return ['offer','invoice','contractor'].some(k=>canDocument(user,k,'create')||canDocument(user,k,'edit'))
  if(tab==='statement')return can(tab)&&can('payments')&&can('invoice')&&can('contractor')
  if(tab==='quantities')return can(tab)&&can('invoice')&&can('contractor')
  if(tab==='customer-report')return can(tab)&&can('statement')&&can('work')&&can('progress-certificates')&&['payments','invoice','offer'].every(can)
  if(tab==='analytics')return can(tab)&&types.filter(t=>t[3]==='commercial').every(([k])=>can(k))
  if(tab==='retentions')return can('payments')
  return !byKey.has(aliases[tab]||tab)||can(tab)
}

const actions=[['view','عرض','View'],['create','إنشاء','Create'],['edit','تعديل','Edit'],['delete','حذف','Delete']]
const common=[['can_change_status','تغيير حالة المستند','Change status'],['can_edit_terms','تعديل الشروط والأحكام','Edit terms'],['can_edit_company_settings','تعديل بيانات الشركة','Edit company settings'],['can_edit_table_styles','تعديل أنماط الجداول','Edit table styles']]
const groups=[['commercial','المستندات التجارية','Commercial documents'],['project','مستندات المشروعات','Project documents'],['report','التقارير','Reports']]
function preset(view){
  return Object.fromEntries(types.map(([id,,,group])=>[id,{view,create:false,edit:false,...(group==='report'?{}:{delete:false})}]))
}
export function PermissionMatrix({staff,change,en}){
  const t=(ar,english)=>en?english:ar
  const rights=staff.document_permissions||{}
  function setAll(document_permissions){
    change({...staff,document_permissions,can_create_invoices:Number(!!document_permissions.invoice?.create),
      can_create_payments:Number(!!document_permissions.payments?.create)})
  }
  function toggle(id,key,value){
    setAll({...rights,[id]:key==='view'&&!value?{view:false}:{...rights[id],[key]:value}})
  }
  if(staff.role!=='user')return <p className="ec-permission-note">{t('تُحدَّد صلاحيات الإدارة حسب الدور.','Administrative access follows the assigned role.')}</p>
  return <section className="ec-permissions" data-localized>
    <div className="ec-access-line">
      <strong><ShieldCheck size={17}/>{t('صلاحيات المستندات','Document permissions')}</strong>
      <button type="button" onClick={()=>setAll(preset(true))}>{t('عرض فقط','View only')}</button>
      <button type="button" onClick={()=>setAll(preset(false))}>{t('حجب الكل','Block all')}</button>
    </div>
    <small>{t('إلغاء العرض يحجب المستند وكل إجراءاته. يطبق الحذف على جميع السجلات ضمن النطاق المسموح، مع بقاء قيود المستند.','Turning off View clears all actions. Delete covers all records in scope, subject to document safeguards.')}</small>
    {groups.map(([group,ar,english])=><div key={group} className={'ec-policy-group '+group}>
      <div className="ec-policy-heading"><strong>{t(ar,english)}</strong>
        {actions.map(([id,a,e])=><span key={id}>{t(a,e)}</span>)}</div>
      {types.filter(row=>row[3]===group).map(([id,a,e])=>{
        const label=t(a,e),row=rights[id]||{}
        return <div className="ec-policy-row" key={id} data-policy={id}>
          <span>{label}{group==='report'&&row.view&&!mayOpen(staff,id)&&<small>{t('يتطلب عرض المستندات المرتبطة','Requires access to source documents')}</small>}</span>
          {actions.map(([key,ar,en])=>group!=='report'||key!=='delete'?
            <label key={key} title={label+' · '+t(ar,en)}><input type="checkbox" aria-label={label+' · '+t(ar,en)}
              checked={!!(row.view&&row[key])} disabled={key!=='view'&&!row.view}
              onChange={ev=>toggle(id,key,ev.target.checked)}/></label>:<span key={key} aria-hidden>–</span>)}
        </div>
      })}
      {group==='project'&&<small>{t('حدّد نطاق المشروعات أدناه. تتطلب الموافقات والشحن والإصدار صلاحيات مستقلة.','Assign projects below. Approval, shipping and release require separate permissions.')}</small>}
      {group==='report'&&<small>{t('الإنشاء يتيح استخراج التقرير. التعديل يتيح تغيير تنسيقه أو فترة التحليل دون تغيير المستندات الأصلية.','Create allows export. Edit allows changes to the layout or analysis period. Source records are unaffected.')}</small>}
    </div>)}
    <div className="ec-access-flags">{common.map(([key,a,e])=><label key={key}>
      <input type="checkbox" checked={!!staff[key]} onChange={ev=>change({...staff,[key]:Number(ev.target.checked)})}/>{t(a,e)}
    </label>)}</div>
  </section>
}

export function Employees({users,currentUser,cloud,en,staff,change,editId,setEditId,remove,save,lastSeen,children}){
  const [search,setSearch]=useState(''),[saving,setSaving]=useState(false)
  const t=(ar,english)=>en?english:ar
  const roles={manager:t('مدير','Manager'),admin:t('مسؤول','Administrator'),user:t('موظف','Employee')}
  const visible=users.filter(u=>[u.id,u.display_name,u.username].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const leave=()=>{setEditId(null);change({})}
  const begin=user=>{
    setEditId(user.id)
    change({...user,password:''})
  }
  const patch=values=>change({...staff,...values})
  return <section className="ec-staff" data-localized dir={en?'ltr':'rtl'}>
    {editId?<form className="ec-employee-editor" onSubmit={async e=>{
      e.preventDefault();if(saving)return
      setSaving(true);try{await save(editId)}finally{setSaving(false)}
    }}>
      <div className="ec-access-line"><strong><ArrowLeft size={17}/>{staff.display_name||staff.username} · #{editId}</strong>
        <button type="button" disabled={saving} onClick={leave}><X size={16}/>{t('إلغاء','Cancel')}</button>
        <button className="primary" disabled={saving}><Check size={16}/>{t('حفظ الصلاحيات','Save access')}</button>
      </div>
      <div className="ec-employee-info">
        <label>{t('اسم الدخول','Login')}<input required disabled={cloud} value={staff.username||''} onChange={e=>patch({username:e.target.value})}/></label>
        <label>{t('الاسم في التقارير','Display name')}<input required value={staff.display_name||''} onChange={e=>patch({display_name:e.target.value})}/></label>
        <label>{t('الدور','Role')}<select value={staff.role} onChange={e=>{
          const role=e.target.value
          patch(role==='user'?{role,document_permissions:preset(false),...Object.fromEntries(common.map(([k])=>[k,0]))}:{role})
        }}>{Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>{t('الحالة','Status')}<select value={Number(staff.is_active)} onChange={e=>patch({is_active:Number(e.target.value)})}>
          <option value="1">{t('نشط','Active')}</option><option value="0">{t('موقوف','Suspended')}</option>
        </select></label>
        {!cloud&&<label>{t('كلمة مرور جديدة','New password')}<input type="password" autoComplete="new-password" value={staff.password||''} onChange={e=>patch({password:e.target.value})}/></label>}
      </div>
      <PermissionMatrix {...{staff,change,en}}/>
      {children}
      <div className="ec-access-line"><button className="primary" disabled={saving}><Check size={16}/>{t('حفظ التغييرات','Save changes')}</button>
        <button type="button" disabled={saving} onClick={leave}>{t('إلغاء','Cancel')}</button></div>
    </form>:<>
      <div className="ec-access-line"><strong>{t('الموظفون','Employees')} · {visible.length}</strong>
        <label className="ec-staff-find"><Search size={16}/><input type="search" placeholder={t('بحث بالاسم أو الرقم','Search by name or ID')} value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
      {visible.map(user=><article key={user.id} className="ec-staff-row">
        <div><strong><i className={user.is_online?'online':''}/>{user.display_name}</strong><small>{user.username} · #{user.id}</small></div>
        <div>{roles[user.role]} · {user.is_active?t('نشط','Active'):t('موقوف','Suspended')}
          {user.role==='user'&&<small>{user.document_permissions_configured?t('صلاحيات مخصصة','Custom access'):
            Object.values(user.document_permissions||{}).some(r=>r.create||r.edit||r.delete)?t('الصلاحيات السابقة','Existing permissions'):t('عرض فقط','View only')}</small>}</div>
        <div><small>{t('آخر ظهور','Last seen')} {lastSeen(user.last_seen_at)}</small><small>{t('اليوم','Today')} <bdi>{user.work_time_label||'—'}</bdi></small><small>{t('الإجمالي','Total')} <bdi>{user.work_total_label||'—'}</bdi></small></div>
        <div className="ec-access-line">
          <button type="button" disabled={cloud&&user.id===currentUser?.id} onClick={()=>begin(user)}><Pencil size={15}/>{t('تعديل','Edit')}</button>
          {!cloud&&<button type="button" className="danger" onClick={()=>remove(user.id)}><UserMinus size={15}/>{t('إيقاف','Suspend')}</button>}
        </div>
      </article>)}
      {!visible.length&&<p>{t('لا توجد نتائج','No matching employees')}</p>}
    </>}
  </section>
}
