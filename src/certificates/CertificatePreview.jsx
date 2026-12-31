import {reportFetch} from '../cloud/print.js';
import PaymentDesigner from './PaymentDesigner.jsx';
import IsoIpcOptions from './IsoIpcOptions.jsx';
import ProjectExportFolder,{exportContext,exportFileOptions} from '../project-export-folder.jsx';
import {ReportPageSetup,ReportPdfPreview,pageSetupQuery,pageSetupFromResponse} from "../report-page-setup.jsx";
import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Printer } from "lucide-react";
import { certificateApi, Dialog, Field, Problem, queryString, ReportGroupingChecks } from "./shared.jsx";

function outputFileName(response, fallback) {
  const header = response.headers.get("Content-Disposition") || "";
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (utf) {
    try { return decodeURIComponent(utf); } catch { return fallback; }
  }
  return /filename="([^"]+)"|filename=([^;]+)/i.exec(header)?.slice(1).find(Boolean)?.trim() || fallback;
}

export async function fetchOutput({ apiBase, session, certificate, resource, variant, options, signal, isoIpc }) {
  const {studio,saved,original,...params}=options;
  const archive=!isoIpc&&certificate.status==='issued'&&(original||saved)&&certificate.pdf_status==='ready';
  const response = await reportFetch(`${apiBase || ""}${certificateApi}/${certificate.id}/${isoIpc?"iso-ipc/":""}${resource}${queryString({
    variant: variant === "internal" ? "internal" : undefined, fresh:archive?undefined:1,...(archive?{}:params),
  })}`, {
    headers: { Authorization: `Bearer ${session}`, ...(!isoIpc&&!archive?{'Content-Type':'application/json'}:{}) },
    ...(!isoIpc&&!archive?{method:'POST',body:JSON.stringify({studio,saved})}:{}),
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const blob = await response.blob();
  const extension = resource === "xlsx" ? "xlsx" : "pdf";
  const fallback = `Certificate-${certificate.certificate_number ?? certificate.official_number ?? certificate.legacy_number ?? "Draft"}${certificate.revision > 1 ? `-R${certificate.revision}` : ""}.${extension}`;
  return {
    exportContext:exportContext(response),blob, filename: outputFileName(response, fallback),
    pages: response.headers.get("X-Certificate-Page-Count"),
    detected:pageSetupFromResponse(response),
    hasCover: response.headers.get("X-Certificate-Has-Cover") === "1",
  };
}

export default function CertificatePreview({ certificate, apiBase, session, canInternal, t, onClose, onAccessChanged, saveNativeReport, shareNativeReport,isoIpc=false,request,canManageProject }) {
  const frame = useRef(null);
  const [variant, setVariant] = useState("customer");
  const defaults={ language: certificate.header?.locale || certificate.locale || "ar" };
  const [settings,setSettings]=useState(null);
  const [options, commitOptions] = useState(defaults);
  const setOptions=update=>commitOptions(current=>{
    const next=typeof update==='function'?update(current):update;
    return isoIpc?next:{...next,original:false};
  });
  const archived=!isoIpc&&certificate.status==='issued'&&certificate.pdf_status==='ready';
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(0);
  const [settingsRetry, retrySettings] = useState(0);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloaded, setDownloaded] = useState(null);
  const [detected,setDetected]=useState(null);
  const pageSetup=options.page_setup?JSON.parse(options.page_setup):null;
  const setPageSetup=value=>{setError(null);setOptions(old=>({...old,page_setup:value?JSON.stringify(value):undefined}));};
  const output = loaded?.variant === variant && loaded.options === options ? loaded : null;
  const grouping = {...certificate.report_options,...Object.fromEntries(Object.entries(options).map(([key,value]) => [key,value === "1"]))};

  const api=useRef(request);api.current=request;
  useEffect(()=>{
    if(isoIpc)return;
    setError(null);
    const controller=new AbortController();
    api.current('/'+certificate.id+'/report-settings',{signal:controller.signal}).then(state=>{
      if(controller.signal.aborted)return;
      commitOptions({...defaults,...state.options,original:archived});
      setSettings(state);
    }).catch(e=>{if(!controller.signal.aborted)setError(e)});
    return ()=>controller.abort();
  },[certificate.id,isoIpc,settingsRetry]);
  useEffect(()=>()=>{if(loaded?.url)URL.revokeObjectURL(loaded.url)},[loaded?.url]);
  const initialized=isoIpc||!!settings;
  useEffect(() => {
    if(!initialized)return;
    setError(null);
    const controller = new AbortController();
    let url;
    const timer=setTimeout(()=>fetchOutput({ isoIpc,apiBase, session, certificate, resource: "preview", variant, options, signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(result.blob);
      setLoaded({ ...result, url, variant, options });
    }).catch((cause) => {
      if (controller.signal.aborted) return;
      setError(cause);
      if ([401, 403].includes(cause.status)) onAccessChanged?.();
    }),isoIpc?400:260);
    return () => { clearTimeout(timer);controller.abort(); };
  }, [apiBase, certificate.id, session, variant, options,isoIpc,initialized,retry]);

  async function download(extension) {
    setDownloadBusy(true); setError(null); setDownloaded(null);
    let localUrl;
    try {
      const result = extension === "pdf" ? output : await fetchOutput({ isoIpc,apiBase, session, certificate, resource: "xlsx", variant, options });
      if (!result) return;
      if (window.priceOfferDesktop?.saveReportFile) {
        const response = await window.priceOfferDesktop.saveReportFile({ bytes: new Uint8Array(await result.blob.arrayBuffer()), fileName: result.filename, format: extension, reportType: "progress-certificates",...exportFileOptions(result.exportContext,apiBase) });
        if (response?.savedPath) setDownloaded(response.savedPath);
      } else if (saveNativeReport) {
        await saveNativeReport(result.blob, result.filename);
        setDownloaded(result.filename);
      } else {
        localUrl = result.url || URL.createObjectURL(result.blob);
        const link = document.createElement("a");
        link.href = localUrl;
        link.download = result.filename;
        document.body.append(link); link.click(); link.remove();
        if (!result.url) setTimeout(() => URL.revokeObjectURL(localUrl), 60_000);
      }
    } catch (cause) { setError(cause); } finally { setDownloadBusy(false); }
  }

  function print() {
    if (!output) return;
    try {
      const printable = frame.current?.contentWindow;
      if (!printable) {void openNative();return;}
      printable.focus(); printable.print();
    } catch { void openNative(); }
  }

  async function openNative(share=false) {
    if (!output) return;
    setDownloadBusy(true); setError(null);
    try {
      if (share===true&&shareNativeReport)await shareNativeReport(output.blob,output.filename);
      else if (window.priceOfferDesktop?.openReportPreview) {
        await window.priceOfferDesktop.openReportPreview({ bytes: new Uint8Array(await output.blob.arrayBuffer()), fileName: output.filename });
      } else if (shareNativeReport) await shareNativeReport(output.blob, output.filename);
      else window.open(output.url, "_blank", "noopener");
    }
    catch (cause) { if (!/cancel/i.test(cause?.message || "")) setError(cause); }
    finally { setDownloadBusy(false); }
  }

  return <Dialog title={isoIpc?"ISO-IPC":t("معاينة المستخلص", "Certificate preview")} onClose={onClose} t={t} wide>
    {isoIpc&&<IsoIpcOptions {...{certificate,apiBase,session,t,options,setOptions,request,canManageProject}}/>}
    <div className={isoIpc?'pc-iso-preview':'pc-studio-frame'}>
    <div className="pc-studio-side">
    {archived&&settings&&<label className="pc-check"><input type="checkbox" checked={!!options.original} onChange={e=>commitOptions(e.target.checked?{...defaults,...settings.options,original:true}:{...options,original:false})}/>{t('النسخة الأصلية عند الإصدار','Original issued copy')}</label>}
    <div className="pc-output-options" style={isoIpc?{display:"none"}:undefined}>
      {canInternal && <Field label={t("نسخة العرض", "Output variant")}><select value={variant} onChange={(event) => { setError(null); setLoaded(null); setVariant(event.target.value); }}>
        <option value="customer">{t("نسخة العميل", "Customer copy")}</option><option value="internal">{t("نسخة داخلية", "Internal copy")}</option>
      </select></Field>}
      <Field label={t("لغة المستخلص", "Document language")}><select value={options.language} onChange={(event) => { setError(null); setOptions({ ...options, language: event.target.value }); }}>
        <option value="ar">العربية</option><option value="en">English</option>{(!options.layout||options.layout==="studio")&&<option value="both">العربية / English</option>}
      </select></Field>
      <Field label={t("عرض المساحة","Area display")}><select value={options.areas||"area"} onChange={event=>{setError(null);setOptions({...options,areas:event.target.value})}}>
        <option value="area">{t("المساحة فقط (المحاسبية)","Area only (chargeable)")}</option>
        <option value="both">{t("المساحة الفعلية والمحاسبية","Actual and chargeable areas")}</option>
      </select></Field>
      <Field label={t("نطاق الأعمال", "Work schedule")}><select value={options.schedule||"cumulative"} onChange={event=>{setError(null);setOptions({...options,schedule:event.target.value});}}>
        <option value="cumulative">{t("الأعمال التراكمية","Cumulative works")}</option>
        <option value="current">{t("الأعمال الحالية فقط","Current works only")}</option>
        <option value="full">{t("مستخلص كامل مع ملحق تراكمي","Full certificate with cumulative appendix")}</option>
      </select></Field>
      <Field label={t("القالب", "Layout")}><select value={options.layout||"studio"} onChange={(event) => { setError(null); setOptions({ ...options, layout: event.target.value,language:options.language==='both'?'ar':options.language }); }}>
        <option value="studio">{t('استوديو المستخلصات','Payment Certificate Studio')}</option>
        <option disabled={options.schedule==="full"} value="auto">{t("القالب السابق","Classic")}</option>
        <option disabled={options.schedule==="full"} value="detail">{t("التفاصيل فقط", "Details only")}</option><option value="cover">{t("ملخص وتفاصيل", "Summary and details")}</option>
        <option value="multi">{t("ملخصات منفصلة وتفاصيل", "Separate summaries and details")}</option>
      </select></Field>
      <label><input type="checkbox" checked={options.remaining_work==="1"} onChange={event=>{setError(null);setOptions({...options,remaining_work:event.target.checked?"1":"0"});}}/>{t("إظهار قيمة الأعمال المتبقية خارج المستخلصات","Show value of work yet to be certified")}</label>
      <label><input type="checkbox" checked={options.last_period==="1"} onChange={event=>{setError(null);setOptions({...options,last_period:event.target.checked?"1":"0"});}}/>{t("إظهار قيمة المستخلص السابق فقط في عمود إضافي","Show last certificate alone in an extra column")}</label>
      <Field label={t("حالة الاعتماد في الترويسة", "Approval status in header")}><select value={options.watermark ?? "1"} onChange={(event) => {
        setError(null);
        setOptions({ ...options, watermark: event.target.value });
      }}><option value="1">{t("إظهار", "Show")}</option><option value="0">{t("إخفاء", "Hide")}</option></select></Field>
      {canInternal && <Field label={t("تفاصيل الدفعات", "Payment details")}><select value={options.receipts ?? ""} onChange={(event) => {
        setError(null);
        setOptions({ ...options, receipts: event.target.value, collections_through: "" });
      }}><option value="">{t("الافتراضي", "Default")}</option><option value="1">{t("إظهار", "Include")}</option><option value="0">{t("إخفاء", "Hide")}</option></select></Field>}
      {(options.receipts === "1" || (options.receipts !== "0" && variant === "internal")) &&
        <Field label={t("تفاصيل الدفعات حتى", "Payment details through")}><input type="date" lang="en-GB" value={options.collections_through || ""}
          onChange={(event) => { setError(null); setOptions({ ...options, collections_through: event.target.value }); }} /></Field>}
      <ReportGroupingChecks studio={!options.layout||options.layout==='studio'} values={grouping} t={t} onChange={(key,checked) => {
        setError(null); setOptions((current) => ({...current,[key]:checked ? "1" : "0"}));
      }} />
      {(options.layout || certificate.header?.output_mode) === 'multi' && <small className="pc-span">{t(
        'ملخص لأنواع الأعمال وآخر للمباني؛ يبدأ كل ملخص محدد في صفحة جديدة.',
        'Work types and buildings have separate summaries; each selected summary starts on a new page.')}</small>}
    </div>
    {!isoIpc&&settings&&<PaymentDesigner {...{certificate,t,request,options,settings,setSettings,canManageProject}} ready={!!output} change={setOptions}/>}
    <ProjectExportFolder context={output?.exportContext} {...{apiBase,t}}/>
    {!isoIpc&&<ReportPageSetup value={pageSetup} onChange={setPageSetup} detected={output?.detected||detected} t={t}/>}
    </div>
    <div className="pc-studio-preview">
    <div className="pc-toolbar pc-output-actions">
      {output?.pages && <span className="pc-chip">{t("الصفحات", "Pages")} <bdi>&nbsp;{output.pages}</bdi></span>}
      {output?.hasCover && <span className="pc-chip">{t("يتضمن صفحة ملخص", "Includes summary cover")}</span>}
      <button type="button" disabled={!output || downloadBusy} onClick={() => download("pdf")}><Download size={16} />{t("تنزيل PDF", "Download PDF")}</button>
      <button type="button" disabled={!initialized||downloadBusy} onClick={() => download("xlsx")}><Download size={16} />{isoIpc?t("جداول Excel","Excel schedules"):t("تنزيل Excel", "Download Excel")}</button>
      {shareNativeReport&&<button type="button" disabled={!output||downloadBusy} onClick={()=>openNative(true)}>{t("مشاركة PDF","Share PDF")}</button>}
      {shareNativeReport ? <button type="button" disabled={!output || downloadBusy} onClick={openNative}><ExternalLink size={16} />{t("فتح PDF للطباعة", "Open PDF for printing")}</button>
        : <><button type="button" disabled={!output} onClick={print}><Printer size={16} />{t("طباعة", "Print")}</button>
          <button type="button" disabled={!output || downloadBusy} onClick={openNative}><ExternalLink size={15} />{t("فتح PDF", "Open PDF")}</button></>}
    </div>
    <Problem error={error} t={t} />
    {error&&!output&&![401,403].includes(error.status)&&<button type="button" onClick={()=>initialized?setRetry(n=>n+1):retrySettings(n=>n+1)}>{t("إعادة محاولة إعداد المعاينة","Retry preview")}</button>}
    {downloaded && <p role="status"><bdi>{downloaded}</bdi></p>}
    {!output && !error && <p role="status">{t("جارٍ إعداد المعاينة…", "Preparing preview…")}</p>}
    {output && <ReportPdfPreview blob={output.blob} url={output.url} setup={isoIpc?null:pageSetup||output.detected} onSetupChange={isoIpc?undefined:setPageSetup} onDetected={setDetected} t={t}/>}{output&&!shareNativeReport&&<iframe className="report-print-frame" ref={frame} src={output.url} title={t("نسخة الطباعة","Print copy")} aria-hidden="true" tabIndex={-1}/>}
    </div></div>
  </Dialog>;
}
