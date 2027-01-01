import React,{useState,useMemo} from 'react'
import {customerTable} from './customer-report-model.mjs'
import {FileChartColumn} from 'lucide-react'
import {Dialog,queryString,useResource} from './certificates/shared.jsx'
import {reportFile,reportRequest,useCardOutput} from './card-output.jsx'
import {useDocumentAccess} from './employee-permissions.jsx'

export function CustomerReport({t,request,filters,locale,customer,project}){
  const [open,setOpen]=useState(false)
  return <>
    <button type="button" onClick={()=>setOpen(true)}><FileChartColumn size={17}/>{t('تقرير العملاء','Customer report')}</button>
    {open&&<ReportDialog {...{t,request,filters,locale,customer,project}} close={()=>setOpen(false)}/>}
  </>
}
function ReportDialog({request,t,filters,locale,customer,project,close}){
  const [choices,setChoices]=useState({})
  const allowed=useDocumentAccess()
  const scope=customer?{customer_id:customer.id,project_id:project?.id}:filters
  const query=queryString({...scope,locale,...choices})
  // Refresh the statement once on open. No server or database round trip
  // while toggling filters. Exports recalculate under current permissions.
  const source=useResource(request,'/customer-report'+queryString({...scope,rows:1}))
  const data=useMemo(()=>source.data&&customerTable(source.data.entries,{...choices,locale}),[source.data,choices,locale])
  const title=t('تقرير العملاء','Customer report')
  const output=useCardOutput({kind:'customer-report',t,enabled:allowed('customer-report','create'),
    async load(item,format,signal,services){
      const response=await reportRequest(services,'certificates/customer-report/'+format+item.query,null,signal)
      return reportFile(response,title+'.'+format,customer?.display_name,project?.name)
    }})
  const select=(key,label,options=['all','yes','no'])=><label>{label}
    <select value={choices[key]||'all'} onChange={e=>setChoices({...choices,[key]:e.target.value})}>
      {options.map(v=><option key={v} value={v}>{{all:t('الكل','All'),yes:t('لديه','With'),no:t('ليس لديه','Without'),
        due:t('مدين','Due'),credit:t('دائن','Credit'),settled:t('مصفّر','Settled')}[v]}</option>)}
    </select></label>
  return <Dialog t={t} wide title={title} dirty={false} onClose={close}>
    <div className="pc-stack ec-customer-report">
      <div className="pc-toolbar">
        <strong>{customer?[customer.display_name,project?.name].filter(Boolean).join(' · '):t('كل الصفحات المطابقة لتصفية العملاء','All pages matching the customer filters')}</strong>
        {filters.q&&!customer&&<bdi>{filters.q}</bdi>}
        <span>{t('الرصيد بالجنيه المصري وفق كشف الحساب','Statement balances in EGP')}</span>
      </div>
      <div className="pc-form">
        {select('approved',t('فواتير معتمدة','Approved invoices'))}
        {select('open',t('أوامر تشغيل مفتوحة','Open work orders'))}
        {select('openings',t('بنود تشغيل','Work items'))}
        {select('has_projects',t('مشروعات','Projects'))}
        {select('balance',t('الرصيد','Balance'),['all','due','credit','settled'])}
        {allowed('customer-report','edit')&&<label className="pc-check"><input type="checkbox" checked={choices.compact==='1'} onChange={e=>setChoices({...choices,compact:e.target.checked?'1':'0'})}/>{t('أعمدة مختصرة','Compact columns')}</label>}
      </div>
      {source.error?<p role="alert">{source.error.message}</p>:source.pending||!data?<p role="status">{t('جارٍ احتساب الأرصدة…','Calculating balances…')}</p>:
        !data.rows.length?<p role="status">{t('لا يوجد عملاء مطابقون','No matching customers')}</p>:<>
          <div className="ec-output"><strong>{t('العملاء','Customers')} · {data.rows.length}</strong>{output.actions({query})}</div>
          <div className="ec-register-table"><table>
            <thead><tr>{data.columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
            <tbody>{data.rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}><bdi>{v}</bdi></td>)}</tr>)}</tbody>
            <tfoot><tr>{data.totals.map((v,j)=><td key={j}><bdi>{v}</bdi></td>)}</tr></tfoot>
          </table></div>
        </>}
      {output.controls}
    </div>
  </Dialog>
}
