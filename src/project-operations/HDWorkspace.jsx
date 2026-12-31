import React,{useState} from 'react'
import {LayoutGrid,FilePlus2,Library,Archive,UserRound,FilePenLine,BookUser,ShieldCheck,History,Users,ClipboardList} from 'lucide-react'

export function hdText(v){
  if(v==null)return ''
  if(typeof v!=='object')return String(v)
  if(Array.isArray(v))return v.map(hdText).filter(Boolean).join(' + ')
  return hdText(v.description||v.name||v.label||v.title||v.displayName||v.layers||v.material||v.code||v.value)
}
export function HDHome({ctx,t,go,allowCreate,linked,lib,target}){
  const can=p=>ctx.permissions?.includes(p)
  const options=[
    ['all',LayoutGrid,t('كل الأوردرات','All orders'),t('عرض الكروت والقائمة وشجرة العملاء','Cards, list & customer tree')],
    ['draft',FilePenLine,t('المسودات','Drafts'),t('إكمال المقاسات ومراجعة النتائج','Measurements & review')],
    allowCreate&&['new',FilePlus2,t('أوردر جديد','New order'),target||t('يدوي أو مرتبط بأمر تشغيل','Standalone or from a work order')],
    ['archived',Archive,t('الأرشيف','Archived'),t('المقايسات المؤرشفة','Archived estimates')],
    can('library.read')&&['library',Library,t('مكتبة HD','HD library'),lib?'R'+lib.revision:t('القطاعات والزجاج والإكسسوارات','Profiles, glass & accessories')],
    ['production',ClipboardList,t('الإنتاج والتقارير','Production & reports'),t('اختر أمرًا للقص وزجاج الشراء','Choose an order for cuts & glass')],
    ['account',UserRound,t('حسابي','My account'),linked?t('مرتبط بحساب EC','Connected to EC'):t('هذا الجهاز فقط','This device only')],
    can('users.manage')&&['users.list',Users,t('الموظفون','Employees'),'HD'],
    can('roles.manage')&&['roles.list',ShieldCheck,t('الأدوار','Roles'),'HD'],
    can('audit.read')&&['audit.list',History,t('سجل النشاط','Activity log'),'HD'],
    can('estimates.assign')&&['assignees.list',BookUser,t('فريق العمل','Assignees'),'HD']
  ]
  return <><h2>{t('لوحة تحكم هندسة التخصيمات','Hendasa dashboard')}</h2>
    <div className="hd-home">{options.filter(Boolean).map(([id,Icon,title,caption])=>
      <button key={id} type="button" className="hd-card" onClick={()=>go(id)}><Icon size={24}/><strong>{title}</strong><small>{caption}</small></button>)}</div></>
}
export function HDLibrary({lib,t}){
  const [q,search]=useState(''),[category,choose]=useState('profiles'),[limit,more]=useState(50)
  const records=lib.records.filter(r=>r.kind===category&&[r.code,r.system,r.name,r.category].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  return <><div className="hd-tools">
    {[['profiles','القطاعات','Profiles'],['glass','الزجاج','Glass'],['accessories','الإكسسوارات','Accessories']].map(([key,a,b])=><button key={key} aria-pressed={category===key} onClick={()=>{choose(key);more(50);search('')}}>{t(a,b)}</button>)}
    <input type="search" value={q} placeholder={t('الكود أو الاسم أو النظام','Code, name or system')} onChange={e=>{search(e.target.value);more(50)}}/>
    <strong>{records.length}</strong></div>
    <div className="hd-grid"><table><thead><tr>{[t('الكود','Code'),t('الاسم','Name'),t('النظام','System'),t('الفئة','Category')].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{records.slice(0,limit).map(r=><tr key={r.id}>{['code','name','system','category'].map(k=><td key={k}>{hdText(r[k])||'—'}</td>)}</tr>)}</tbody></table></div>
    {records.length>limit&&<button onClick={()=>more(limit+50)}>{t('عرض المزيد','Load more')}</button>}</>
}
export function HDDirectory({data,t}){
  const rows=Array.isArray(data)?data:data.items||data.users||data.roles||data.events||[]
  return <div className="hd-grid"><table><tbody>{rows.map((r,i)=><tr key={r.id||i}>
    <td>{hdText(r.displayName||r.name||r.actorName||r.email||r.label||r.action)}</td>
    <td>{hdText(r.roleName||r.roles||r.action||r.description)}</td><td>{hdText(r.status||r.createdAt||r.code)}</td></tr>)}
    {!rows.length&&<tr><td>{t('لا توجد بيانات','No records')}</td></tr>}</tbody></table></div>
}
