import {useCardOutput,collectCards,cardScope,customerChoices} from '../card-output.jsx'
import {useCardView} from '../card-view.jsx'
import {RecordCard,CardAction} from '../document-cards.jsx'
import {useSectionBack} from '../workspace-trail.jsx'
import {ArrowUpRight,FileCheck2,SlidersHorizontal,Files,Trash2,Pencil} from 'lucide-react'
import {fetchOutput} from './CertificatePreview.jsx'
import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, ClipboardList, Plus, Settings2, WalletCards } from "lucide-react";
import CertificateEditor from "./CertificateEditor.jsx";
import { Collections, ProjectPicker, ProjectSettings, Reports } from "./CertificateOperations.jsx";
import { Field, Money, Problem, queryString, Status, useCertificateApi, useDebounce, useResource } from "./shared.jsx";
import "./certificates.css";

const statuses = ["unapproved", "draft", "in_review", "approved", "issued"];
const pageSize = 25;

function directCertificateId() {
  if (location.pathname.split("/").filter(Boolean)[0]?.toLowerCase() !== "progress-certificates") return null;
  const value = new URLSearchParams(location.search).get("id");
  return /^[1-9]\d{0,12}$/.test(value || "") ? value : null;
}

export default function ProgressCertificates({ destination,active=true,api, apiBase, session, access, uiLanguage, defaultReportLanguage, refreshKey, onAccessChanged, saveNativeReport, shareNativeReport }) {
  const request = useCertificateApi(api, session);
  const t = useCallback((ar, en) => uiLanguage === "en" ? en : ar, [uiLanguage]);
  const [tab, setTab] = useState("open");
  const [editor, setEditor] = useState(() => ({ id: directCertificateId(), record: null, generation: 0, mounted: Boolean(directCertificateId()) }));
  const [editorBusy, setEditorBusy] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const [listProject, setListProject] = useState(null);
  useEffect(()=>{if(destination){
    setListProject(destination.project||null)
    if(destination.certId&&!dirtyRef.current&&!editorBusy){if(editor.id!==destination.certId)open(destination.certId);return}
    if(!dirtyRef.current&&!editorBusy&&editor.mounted&&!directCertificateId())resetEditor()
    else if(!dirtyRef.current)setTab("open")
  }},[destination])
  const dirtyRef = useRef(false);
  const discardRef=useRef(null);
  const detailsRef = useRef(null);
  const searchRef = useRef(null);
  const can = (value) => access?.capabilities?.includes(value);
  const certificate = useResource(request, editor.id && !editor.record ? `/${editor.id}` : null, editor.generation);
  const available = [
    { id: "open", title: ["عرض المستخلص", "Open Certificates"], Icon: ClipboardList },
    { id: "new", title: ["مستخلص جديد", "New certificate"], Icon: Plus, hidden: !can("create") },
    { id: "collections", title: ["التحصيلات", "Collections"], Icon: WalletCards, hidden: !can("view_collections") },
    { id: "reports", title: ["التقارير", "Reports"], Icon: BarChart3 },
    { id: "settings", title: ["إعدادات المشروع", "Project Settings"], Icon: Settings2 },
  ].filter((item) => !item.hidden);

  useEffect(() => {
    if (tab === "collections" && !access?.capabilities?.includes("view_collections")) setTab("open");
  }, [access?.capabilities, tab]);

  function open(id,action=null) {
    if (editorBusy) return;
    if (id && String(id) === String(editor.id)) {
      detailsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (dirtyRef.current && !window.confirm(t("توجد تعديلات غير محفوظة. هل تريد فتح سجل آخر؟", "There are unsaved changes. Open another record?"))) return;
    if(dirtyRef.current)discardRef.current?.()
    setEditor((current) => ({ id: id || null, action, record: null, generation: current.generation + 1, mounted: true }));
    if (!id) clearCertificateAddress();
    setTab(id ? "open" : "new");
    if (id) requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  function clearCertificateAddress() {
    if (!new URLSearchParams(location.search).has("id")) return;
    const url = new URL(location.href);
    url.searchParams.delete("id");
    history.replaceState(history.state, "", url);
  }

  function resetEditor() {
    discardRef.current?.()
    dirtyRef.current = false;
    setEditorBusy(false);
    setEditor((current) => ({ id: null, record: null, generation: current.generation + 1, mounted: false }));
    setTab("open");
    clearCertificateAddress();
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  function closeEditor() {
    if (editorBusy) return;
    if (dirtyRef.current && !window.confirm(t("توجد تعديلات غير محفوظة. هل تريد إغلاق المستخلص دون حفظها؟", "There are unsaved changes. Close this certificate without saving them?"))) return;
    resetEditor();
  }

  function select(next) {
    if(next==="open"&&editor.mounted)return closeEditor()
    if (next === "new" && (!editor.mounted || editor.id)) return open(null);
    setTab(next);
  }

  const showingEditor=editor.mounted&&tab===(editor.id?'open':'new')
  const currentLabel=editor.record||certificate.data
  useSectionBack(showingEditor?(editor.id?t('مستخلص','Certificate')+' '+(currentLabel?.certificate_number??currentLabel?.official_number??currentLabel?.legacy_number??t('مسودة','Draft')):t('مستخلص جديد','New certificate')):tab!=='open'?t(...(available.find(i=>i.id===tab)?.title||['',''])):null,()=>showingEditor?closeEditor():setTab('open'))
  return <div className="pc-workspace" dir={uiLanguage === "en" ? "ltr" : "rtl"}>
    <nav className="pc-tabs" aria-label={t("قسم المستخلصات والتحصيلات", "Progress Certificates & Collections")}>
      {available.map(({ id, title, Icon }) => <button key={id} type="button" aria-pressed={tab === id} disabled={id === "new" && editorBusy} onClick={() => select(id)}><Icon size={17} />{t(...title)}</button>)}
    </nav>
    <div hidden={tab !== "open"||showingEditor}><CertificateList can={can} canDelete={access?.can_delete_documents} customer={destination?.customer} key={String(destination?.customer?.id)+'/'+destination?.project?.id} active={active&&tab==='open'} customerId={destination?.customer?.id} request={request} revision={`${refreshKey}/${listVersion}`} t={t} locale={uiLanguage} selectedId={editor.id} searchRef={searchRef} onOpen={open} project={listProject} setProject={setListProject} /></div>
    {editor.mounted && <div ref={detailsRef} hidden={tab !== (editor.id ? "open" : "new")}>
      <Problem error={certificate.error} t={t} />
      {certificate.pending && <div className="pc-panel" role="status">{t("جارٍ تحميل المستخلص…", "Loading certificate…")}</div>}
      {(editor.record || !editor.id || certificate.data) && <CertificateEditor discardRef={discardRef} recoveryScope={[destination?.customer?.id,destination?.project?.id,destination?.certId].join(':')} initialAction={editor.action} key={editor.generation} initial={editor.record || certificate.data} request={request} apiBase={apiBase} session={session}
        access={access} t={t} locale={uiLanguage} defaultReportLanguage={defaultReportLanguage} dirtyRef={dirtyRef}
        onChange={(saved) => {
          setListVersion((version) => version + 1);
          if (saved?.id) {
            setEditor((current) => ({...current,id:saved.id,record:saved}));
            setTab((current) => current === "new" ? "open" : current);
            if(!editor.id)requestAnimationFrame(()=>detailsRef.current?.scrollIntoView({block:"start",behavior:"smooth"}));
          }
        }} onBusyChange={setEditorBusy} onClose={closeEditor} onAccessChanged={onAccessChanged} saveNativeReport={saveNativeReport} shareNativeReport={shareNativeReport}
        onDeleted={() => {
          resetEditor();
          setListVersion((version) => version+1);
        }}
        onBackToSearch={editor.id ? closeEditor : undefined} />}
    </div>}
    {tab === "collections" && can("view_collections") && <Collections request={request} canCreate={can("manage_collections")&&access.can_create_payments} canEdit={can("manage_collections")&&access.can_edit_payments} canDelete={can("manage_collections")&&access.can_delete_payments} locale={uiLanguage} t={t} onAccessChanged={onAccessChanged} />}
    {tab === "reports" && <Reports request={request} t={t} locale={uiLanguage} onOpen={(project) => { setListProject(project); setTab("open"); }} />}
    {tab === "settings" && <ProjectSettings request={request} canManage={can("manage_settings")} t={t} />}
  </div>;
}

function CertificateList({ can,canDelete,customer,active,customerId,request, revision, t, locale, project, setProject, selectedId, searchRef, onOpen }) {
  const [search, setSearch] = useState("");
  const view=useCardView('certificates',t,['newest','oldest','project','customer']);
  const [page, setPage] = useState(1);
  const query = useDebounce(search);
  const filters={cards:1,customer_id:customerId,project_id:project?.id,card_sort:view.sort,status:view.filter,q:query,limit:pageSize};
  const results=useResource(request,active?'/'+queryString({...filters,page}):null,revision);
  const items = results.data?.items || [];
  const output=useCardOutput({t,kind:'certificate',enabled:can('export'),scope:cardScope(customer,project),choices:customerChoices(items),
    batchDisabled:results.pending||search!==query||!items.length,
    all:(selected,signal)=>collectCards(page=>request('/'+queryString({...filters,customer_id:selected.id,page})),signal),
    async load(item,format,signal,{apiBase,session}){
      const file=await fetchOutput({apiBase,session,certificate:item,resource:format==='pdf'?'preview':'xlsx',
        variant:'customer',options:{saved:true},signal})
      const suffix=item.status==='draft'||!item.certificate_number&&!item.official_number&&!item.legacy_number?' - '+item.id:''
      return {...file,filename:file.filename.replace(/\.(pdf|xlsx)$/i,suffix+'.$1'),customerName:item.customer_name,projectName:item.project_name}
    }})
  return <section className="pc-panel pc-stack">
    <h2>{t("عرض المستخلص", "Open Certificates")}</h2>
    <div className="pc-form">
      <Field label={t("بحث", "Search")}><input ref={searchRef} dir="auto" value={search} placeholder={t("العميل أو المشروع أو الرقم", "Customer, project, or number")} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></Field>
      <ProjectPicker request={request} t={t} value={project} onSelect={(value) => { setProject(value); setPage(1); }} />
    </div>
    {view.tools(statuses.map(key=>[key,t(...statusLabel(key))]),()=>setPage(1))}
    {output.controls}
    <Problem error={results.error} t={t} />
    {results.pending && <p className="pc-empty" role="status">{t("جارٍ تحميل المستخلصات…", "Loading certificates…")}</p>}
    {results.data && <>

      <div className="ec-records" data-layout={view.layout}>{items.map(item=>{
        const number=item.certificate_number??item.official_number??item.legacy_number??t('مسودة','Draft')
        const edit=item.status==='draft'&&can('edit_draft')
        return <RecordCard key={item.id} id={item.id} icon={FileCheck2}
          number={t('مستخلص','Certificate')+' '+number+(item.revision>1?' · R'+item.revision:'')}
          title={item.project_name} subtitle={item.customer_name} status={<Status t={t} value={item.status}/>}
          onOpen={()=>output.enabled?output.preview(item):onOpen(item.id)} actions={<>
            <CardAction primary icon={edit?Pencil:ArrowUpRight} label={edit?t('تعديل','Edit'):t('فتح','Open')} onClick={()=>onOpen(item.id)}/>
            {can('export')&&<>
              <CardAction icon={SlidersHorizontal} label={t('إعدادات الإخراج','Report settings')} onClick={()=>onOpen(item.id,'normal')}/>
              <CardAction icon={Files} label="ISO-IPC" onClick={()=>onOpen(item.id,'iso')}/>
              {output.actions(item)}
            </>}
            {canDelete&&<CardAction danger icon={Trash2} label={t('حذف المستخلص أو ملفاته','Delete certificate or its files')} onClick={()=>onOpen(item.id,'delete')}/>}
          </>}>
          <div className="ec-record-data"><span><small>{t('تاريخ قطع الأعمال','Work cutoff')}</small><bdi>{item.work_to||'—'}</bdi></span>
            <span><small>{t('قيمة الأعمال','Work value')}</small><strong>{item.current!=null?<Money value={item.current} locale={locale} currency={item.header?.currency}/>:'—'}</strong></span></div>
          {item.cumulative_payable!=null&&<div className="ec-record-data"><small>{t("إجمالي الرصيد المستحق للسداد","Total balance payable")}</small><strong><Money value={item.cumulative_payable} locale={locale} currency={item.header?.currency}/></strong></div>}

        </RecordCard>
      })}</div>
      {!items.length&&<p className="pc-empty">{t("لا توجد مستخلصات تطابق البحث.", "No certificates match this search.")}</p>}
      <div className="pc-pagination"><button type="button" disabled={page <= 1} onClick={() => setPage((number) => number - 1)}>{t("السابق", "Previous")}</button>
        <bdi>{results.data.total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, results.data.total)} / {results.data.total}</bdi>
        <button type="button" disabled={page * pageSize >= results.data.total} onClick={() => setPage((number) => number + 1)}>{t("التالي", "Next")}</button></div>
    </>}
  </section>;
}

function statusLabel(key) {
  return {
    unapproved: ["غير معتمد", "Unapproved"], draft: ["مسودة", "Draft"], in_review: ["قيد المراجعة", "In review"], approved: ["معتمد", "Approved"], issued: ["صادر", "Issued"],
  }[key];
}
