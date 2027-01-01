import {reportFetch} from './cloud/print.js';
import React,{createContext,useContext,useEffect,useRef,useState} from 'react'
import {FileDown,FileSpreadsheet,FolderDown,Share2} from 'lucide-react'
import {Dialog} from './certificates/shared.jsx'
import {ReportPdfPreview} from './report-page-setup.jsx'
import {exportContext,exportFileOptions} from './project-export-folder.jsx'
import './certificates/certificates.css'

export const CardServices=createContext({})
const folders={'customer-report':'Customer reports',offer:'Price offers',invoice:'Invoices',certificate:'Progress certificates',statement:'Account statements',
  delivery:'Delivery notes',loading:'Loading orders',manufacturing:'Manufacturing orders',installation:'Installation reports'}

export async function collectCards(request,signal){
  const rows=[],seen=new Set()
  for(let page=1;;page++){
    signal.throwIfAborted()
    const data=await request(page,rows.length)
    const before=rows.length
    for(const item of data.items){
      const key=(item.kind||'')+'/'+item.id
      if(!seen.has(key)){seen.add(key);rows.push(item)}
    }
    if(data.hasMore===false||rows.length>=data.total)return rows
    if(before===rows.length)throw Error('The document list changed. Please try again.')
  }
}
export async function reportRequest({apiBase,session},path,body,signal){
  const response=await reportFetch((apiBase||'').replace(/\/$/,'')+'/api/'+path,{
    method:body?'POST':'GET',signal,headers:{Authorization:'Bearer '+session,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined})
  if(!response.ok)throw Error((await response.json().catch(()=>null))?.error||response.statusText||String(response.status))
  return response
}
export async function reportFile(response,fallback,customerName,projectName){
  const header=response.headers.get('Content-Disposition')||''
  let filename=header.match(/filename="([^"]+)"/i)?.[1]||fallback
  const encoded=header.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if(encoded)filename=decodeURIComponent(encoded)
  return {blob:await response.blob(),exportContext:exportContext(response),filename,customerName,projectName}
}
function safe(value){
  const name=String(value||'').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'_').trim().replace(/[. ]+$/,'')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)?'_'+name:name
}
function download(blob,name){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob);link.download=name;link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
async function batchDestination(services){
  if(window.priceOfferDesktop?.saveReportFile||services.saveNative)return {}
  if(window.showDirectoryPicker)return {root:await window.showDirectoryPicker({mode:'readwrite'})}
  const {default:Zip}=await import('jszip')
  return {zip:new Zip()}
}
async function saveFile(file,format,kind,services,batch){
  const {blob,exportContext:context}=file
  const fileName=safe(file.filename),customerName=safe(file.customerName),projectName=safe(context?.name||file.projectName)
  const documentFolder=context?.folder||folders[kind]
  if(!fileName||!blob.size)throw Error('Empty report')
  if(window.priceOfferDesktop?.saveReportFile){
    const result=await window.priceOfferDesktop.saveReportFile({fileName,format,documentFolder,
      reportType:kind==='certificate'?'progress-certificates':kind,batch:!!batch,customerName,projectName,
      bytes:new Uint8Array(await blob.arrayBuffer()),...exportFileOptions(context)})
    if(result?.canceled)return ''
    if(!result?.savedPath)throw Error('File was not saved')
    return result.savedPath
  }
  const parts=[...(batch?[customerName,projectName!==customerName?projectName:'']:[]),documentFolder].filter(Boolean)
  const folder=parts.join('/')
  if(services.saveNative)return services.saveNative(blob,fileName,{folder})
  if(batch?.root){
    let dir=batch.root
    for(const name of parts)dir=await dir.getDirectoryHandle(name,{create:true})
    const handle=await dir.getFileHandle(fileName,{create:true})
    const stream=await handle.createWritable()
    try{await stream.write(blob);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
  }else if(batch?.zip)batch.zip.file(folder+'/'+fileName,blob)
  else download(blob,fileName)
  return fileName
}

function Viewer({file,t,close,actions,message}){
  const [url,setUrl]=useState()
  useEffect(()=>{if(!file)return;const src=URL.createObjectURL(file.blob);setUrl(src);return()=>URL.revokeObjectURL(src)},[file])
  return <Dialog t={t} title={file?.filename||t('معاينة PDF','PDF preview')} wide dirty={false} onClose={close}>
    <div className="ec-preview-actions">{actions}{message}</div>
    {file&&url&&<div className="ec-card-preview"><ReportPdfPreview blob={file.blob} url={url} t={t}/></div>}
  </Dialog>
}

export function useCardOutput({t,kind,load,all,scope,choices=[],enabled=true,summary,batchDisabled=false}){
  const services=useContext(CardServices)
  const [view,setView]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [format,setFormat]=useState('pdf'),[picked,setPicked]=useState('')
  const running=useRef(null)
  const selected=scope||choices.find(c=>String(c.id)===picked)
  const key=JSON.stringify([kind,scope?.id,scope?.projectId,services.apiBase])
  useEffect(()=>{
    setView(null);setNotice('');setError('');setBusy('');setPicked('')
    return ()=>{running.current?.abort();running.current=null}
  },[key,services.session])
  const preparing=t('جارٍ تجهيز الملف…','Preparing document…')
  async function run(action){
    if(running.current)return
    const controller=new AbortController()
    running.current=controller
    setBusy(preparing);setError('');setNotice('')
    try{await action(controller.signal)}
    catch(e){if(!controller.signal.aborted&&e.name!=='AbortError'&&!/cancel(l)?ed/i.test(e.message))setError(e.message)}
    finally{if(running.current===controller){running.current=null;setBusy('')}}
  }
  const invoke=(row,action)=>run(async signal=>{
    if(action==='preview')setView({row})
    const type=action==='xlsx'?'xlsx':'pdf'
    const file=view?.row===row&&type==='pdf'?view.file:await load(row,type,signal,services)
    signal.throwIfAborted()
    if(action==='preview')return setView({row,file})
    if(action==='share')return services.share(file.blob,file.filename)
    const result=await saveFile(file,type,kind,services)
    if(result&&!signal.aborted)setNotice(t('تم الحفظ','Saved')+' · '+result)
  })
  const batch=()=>run(async signal=>{
    const target=await batchDestination(services)
    const list=await all(selected,signal)
    const failures=[],saved=new Set()
    let count=0
    for(const [index,row] of list.entries()){
      if(signal.aborted)break
      const reference=row.reference||row.operation_no||row.name||row.id
      setBusy((index+1)+' / '+list.length+' · '+reference)
      try{
        const file=await load(row,format,signal,services)
        signal.throwIfAborted()
        const path=await saveFile(file,format,kind,services,target)
        if(path){saved.add(path);count++}
      }catch(e){if(!signal.aborted)failures.push(reference+' — '+e.message)}
    }
    if(running.current?.signal!==signal)return
    if(target.zip&&count)download(await target.zip.generateAsync({type:'blob'}),safe(selected.name)+' - '+folders[kind]+'.zip')
    setNotice((signal.aborted?t('توقف الحفظ','Stopped'):t('تم الحفظ','Saved'))+' · '+count+' / '+list.length+
      (saved.size&&window.priceOfferDesktop?.saveReportFile?' · '+[...new Set([...saved].map(p=>p.replace(/[\\/][^\\/]+$/,'')))].join(' · '):''))
    if(failures.length)setError(failures.join('\n'))
  })
  const combined=()=>run(async signal=>{
    const file=await summary.load(selected,format,signal,services)
    signal.throwIfAborted()
    const path=await saveFile(file,format,kind,services)
    if(path&&!signal.aborted)setNotice(t('تم الحفظ','Saved')+' · '+path)
  })
  function actions(row){
    if(!enabled)return null
    return [['pdf',FileDown,t('حفظ PDF','Save PDF'),'PDF'],['xlsx',FileSpreadsheet,t('حفظ Excel','Save Excel'),'Excel'],
      ...(services.share?[['share',Share2,t('مشاركة PDF','Share PDF')]]:[])].map(([action,Icon,label,text])=>
      <button type="button" key={action} disabled={!!busy} className={'ec-action ec-'+action} aria-label={label} title={label} onClick={()=>invoke(row,action)}>
        <Icon size={16}/>{text}</button>)
  }
  const message=<>{busy&&<span role="status">{busy}</span>}{notice&&<span role="status">{notice}</span>}{error&&<span role="alert">{error}</span>}</>
  const controls=enabled&&<>
    <div className="ec-output" data-localized>
      {all&&(scope||choices.length>0)&&<>
        {scope?<strong>{scope.name}</strong>:<select aria-label={t('العميل للحفظ','Save for customer')} disabled={!!busy} value={selected?.id||''} onChange={e=>setPicked(e.target.value)}>
          <option value="">{t('اختر عميلاً للحفظ','Select customer to save')}</option>
          {choices.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select>}
        <select aria-label={t('صيغة الحفظ','Save all format')} disabled={!!busy} value={format} onChange={e=>setFormat(e.target.value)}><option value="pdf">PDF</option><option value="xlsx">Excel</option></select>
        <button type="button" className="ec-save-all" disabled={!!busy||!selected||batchDisabled} title={t('كل النتائج المطابقة للتصفية لهذا العميل أو المشروع في جميع الصفحات','All matching results across pages for this customer or project')} onClick={batch}><FolderDown size={17}/>{t('حفظ الكل','Save all')}</button>
        {summary&&<div className="ec-combined-save">
          {summary.options}
          <button type="button" className="primary" onClick={combined} disabled={!!busy||!selected||batchDisabled||summary.invalid}
            title={t('ملف واحد يجمع نتائج التصفية في كل الصفحات','One file for the filtered results across all pages')}>
            <FileDown size={16}/>{t('حفظ حصر التحميل','Save loading summary')}
          </button>
        </div>}
      </>}
      {busy&&<button type="button" onClick={()=>running.current?.abort()}>{t('إيقاف','Stop')}</button>}
      {!view&&message}
    </div>
    {view&&<Viewer file={view.file} t={t} close={()=>{if(!view.file)running.current?.abort();setView(null);setNotice('');setError('')}} actions={view.file&&actions(view.row)} message={message}/>}
  </>
  return {actions,controls,enabled,preview:row=>invoke(row,'preview')}
}
export function customerChoices(rows=[]){
  return [...new Map(rows.map(row=>[row.party_id||row.customer_id,row.display_name||row.customer_name||row.customer])).entries()]
    .filter(([id,name])=>id&&name).map(([id,name])=>({id,name}))
}
export function cardScope(customer,project){
  if(!project&&!customer)return null
  return {id:customer?.id||project.customer_id,projectId:project?.id,name:[customer?.display_name||customer?.name,project?.name].filter(Boolean).join(' · ')}
}

