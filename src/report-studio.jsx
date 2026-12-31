import {reportFetch} from './cloud/print.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ChevronsUpDown,
  Copy,
  Download,
  PanelLeft,
  Paperclip,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import ProjectExportFolder, { exportContext } from './project-export-folder.jsx';
import ReportSigners from './report-signers.jsx';
import ReportLogos from './report-logos.jsx';
import './report-studio.css';

const confidential = ['amount', 'rate', 'equivalent', 'inclusive', 'progress'];
const unpriced = (c) => !['priced', 'commercial', 'internal'].includes(c.output);
const dataUri = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve({ name: file.name, mime: file.type, data: reader.result.split(',')[1] });
    reader.readAsDataURL(file);
  });
const labels = {
  cover: ['غلاف منفصل', 'Separate cover'],
  contents: ['فهرس', 'Contents page'],
  summary: ['ملخص تنفيذي', 'Executive summary'],
  logo: ['شعار الشركة', 'Company logo'],
  partnerLogos: ['شعارات المشروع', 'Project logos'],
  revision: ['رقم المراجعة', 'Revision number'],
  customer: ['العميل والمشروع', 'Client and project'],
  qr: ['رمز التحقق', 'Reference QR'],
  subtotals: ['إجماليات المجموعات', 'Group subtotals'],
  groupAreas: ['مساحات المجموعات', 'Group areas'],
  total: ['الإجمالي النهائي', 'Grand total'],
  areaNote: ['إظهار ملاحظة احتساب المساحة', 'Show area calculation note'],
  nominal: ['إجمالي المساحة الفعلية', 'Total actual area'],
  chargeable: ['إجمالي المساحة المحاسبية', 'Total chargeable area'],
  consolidate: ['دمج البنود المتماثلة', 'Consolidate identical items'],
  specs: ['ملحق المواصفات', 'Specifications appendix'],
  sign: ['التوقيعات المعتمدة', 'Signature fields'],
  accept: ['موافقة العميل', 'Customer acceptance'],
  terms: ['الشروط والأحكام', 'Terms and conditions'],
  fit: ['ضبط العرض تلقائيًا', 'Auto-fit columns'],
  grid: ['خطوط الجدول', 'Gridlines'],
  striped: ['تظليل بالتبادل', 'Alternating rows'],
  website: ['الموقع الإلكتروني', 'Website'],
  email: ['البريد الإلكتروني', 'Email'],
  phone: ['الهاتف', 'Telephone'],
  page: ['رقم الصفحة', 'Page number'],
  reference: ['مرجع المستند', 'Document reference'],
  prepared: ['إعداد', 'Prepared by'],
  version: ['إصدار التطبيق', 'App version'],
  timestamp: ['توقيت التصدير', 'Generation time'],
  bookmarks: ['إشارات PDF المرجعية', 'PDF bookmarks'],
  stamp: ['موضع الختم', 'Stamp space'],
  textColor: ['نص الجدول', 'Body text'],
  even: ['صفوف زوجية', 'Even rows'],
  qrColor: ['لون الرمز', 'QR colour'],
  brand: ['العناوين', 'Headings'],
  accent: ['الخط الفاصل', 'Accent'],
  thead: ['رأس الجدول', 'Table header'],
  ink: ['نص الرأس', 'Header text'],
  stripe: ['الصفوف', 'Alternate rows'],
  border: ['الحدود', 'Borders'],
  groupBg: ['المجموعات', 'Groups'],
  subtotalBg: ['الإجماليات الفرعية', 'Subtotals'],
  grandBg: ['الإجمالي النهائي', 'Total background'],
  grandText: ['نص الإجمالي', 'Total text'],
};
function usePreview(post, c, reload, delay = 320) {
  const [result, set] = useState({}), frame = useRef(null);
  useEffect(() => {
    if (!c) {
      set({});
      return;
    }
    const controller = new AbortController();
    set((prev) => ({ ...prev, loading: true, error: '' }));
    const timer = setTimeout(async () => {
      try {
        const r = await post('preview', { config: c }, controller.signal);
        const data = await r.json();
        if (!controller.signal.aborted) set({ data, config: c, loading: true, frameKey: Date.now() });
      } catch (e) {
        if (!controller.signal.aborted) set({ error: e.message });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [c, post, reload, delay]);
  useEffect(() => {
    function onMessage(e) {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (e.data?.studioError) set({ error: String(e.data.studioError) });
      if (e.data?.studioPreview) set((prev) => ({ ...prev, layout: e.data.studioPreview, loading: false }));
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return { ...result, frame };
}
function FilePreview({ preview, name }) {
  return (
    <div className='studio-paper'>
      {name && <strong>{name}</strong>}
      {preview.data && (
        <iframe
          key={preview.frameKey}
          ref={preview.frame}
          title={name || 'Report Studio preview'}
          sandbox='allow-scripts'
          srcDoc={preview.data.html}
        />
      )}
      {preview.error && <p role='alert'>{preview.error}</p>}
    </div>
  );
}
export function studioDefaults(data,initial){
  const config = { ...data.defaults, ...initial };
  // Respect a saved Studio override unless the document screen explicitly supplied it.
  for (const r of data.presets) {
    if (!r.name) {
      for (const key of ['dimension', 'language']) if (key in r.config) config[key] = data.defaults[key];
    }
  }
  return config
}

export default function ReportStudio({ type, id, session, url, api, save, uiLanguage, t, initial, onClose }) {
  const dialog = useRef(),
    drag = useRef(),
    [settings, setSettings] = useState(),
    [c, set] = useState(),
    [reload, refresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, tell] = useState('');
  const [format, setFormat] = useState('pdf'),
    [scope, setScope] = useState('personal'),
    [name, setName] = useState(''),
    [compare, setCompare] = useState(null),
    [files, setFiles] = useState([]),
    [reviewed, review] = useState(false),
    [project, setProject] = useState(null),
    [collapsed, collapse] = useState(false),
    [presetName, setPresetName] = useState('standard');
  const [dirty, setDirty] = useState(false), [showControls, controls] = useState(true);
  const post = useCallback(async (action, body = {}, signal) => {
    const res = await reportFetch(url + '/' + action, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, document_id: id, ...body }),
      signal,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    return res;
  }, [id, type, url, session]);
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    const controller = new AbortController();
    post('settings', {}, controller.signal).then((r) => r.json()).then((data) => {
      if (controller.signal.aborted) return;
      setSettings(data);
      const config = studioDefaults(data,initial);
      set(config);
    }).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => {
      controller.abort();
      modal.close();
    };
  }, [post]);
  const preview = usePreview(post, c, reload), other = usePreview(post, compare?.config, reload);
  const warn = [...(preview.data?.warnings || []), ...(preview.layout?.warnings || [])];
  const ready = preview.config === c && !!preview.layout && !preview.loading && !busy;
  const close = () => {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          t('إغلاق الاستوديو دون حفظ إعدادات الإخراج الحالية؟', 'Close Studio without saving the current layout?'),
        ))
    ) onClose();
  };
  const wrap = async (fn) => {
    setError('');
    tell('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const update = (patch) => {
    set((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setPresetName('custom');
    tell('');
  };
  const pick = (k, v) => update({ [k]: v });
  const apply = (value, label = 'custom') => {
    if (
      dirty && !window.confirm(t('استبدال إعدادات الإخراج الحالية؟', 'Replace the current unsaved report settings?'))
    ) return;
    set(value);
    setDirty(false);
    setPresetName(label);
    tell('');
  };
  const status = t('إعدادات إخراج التقارير', 'Report Studio');
  const exportFile = (issue = false, prior = null, share = false) =>
    wrap(async () => {
      const action = prior ? 'download' : issue ? 'pdf' : format === 'register' ? 'xlsx' : format;
      const response = await post(
        action,
        prior ? { revision: prior.revision } : {
          config: c,
          stamp: preview.data.stamp,
          revision: preview.data.revision,
          issue,
          register: format === 'register',
          attachments: action === 'pdf' ? await Promise.all(files.map(dataUri)) : [],
          reviewed,
        },
      );
      setProject(exportContext(response));
      if (issue) {
        setSettings(await (await post('settings')).json());
        refresh((v) => v + 1);
      }
      if(share) {
        try{await save(response,'pdf',true)}catch(e){if(e.name!=='AbortError'&&!/cancel/i.test(e.message))throw e}
        return
      }
      const saved = await save(response, prior ? 'pdf' : action);
      if (saved) {
        tell(saved);
        if (!prior) setDirty(false);
      } else {tell(
          issue
            ? t('تم حفظ المراجعة في السجل فقط', 'Revision archived. Local save cancelled.')
            : t('تم إلغاء الحفظ', 'Save cancelled'),
        );}
    });
  const shell = (body) =>
    createPortal(
      <dialog
        className='studio'
        ref={dialog}
        dir={uiLanguage === 'en' ? 'ltr' : 'rtl'}
        aria-label={status}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className='studio-top'>
          <button
            type='button'
            aria-label={t('لوحة الإعدادات', 'Layout settings')}
            onClick={() => {
              collapse(!collapsed);
              controls(!showControls);
            }}
          >
            <PanelLeft size={18} />
          </button>
          <div className='studio-doc'>
            <strong>{status}</strong>
            <span>{settings?.ref} {settings?.project && ' · ' + settings.project}</span>
          </div>
          {c && (
            <>
              <select
                aria-label={t('نوع الملف', 'File format')}
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value='pdf'>PDF</option>
                <option value='register'>{t('سجل Excel بالمعادلات', 'Excel register')}</option>
                <option value='xlsx'>{t('تقرير Excel منسق', 'Presentation Excel')}</option>
                <option value='html'>{t('HTML للطباعة', 'Print-ready HTML')}</option>
              </select>
              <button
                className='primary'
                disabled={!ready || format === 'pdf' && files.length > 0 && unpriced(c) && !reviewed}
                onClick={() => exportFile()}
              >
                <Download size={16} />
                {t('تصدير', 'Export')}
              </button>
              {format==='pdf'&&<button type="button" disabled={!ready||files.length>0&&unpriced(c)&&!reviewed} onClick={()=>exportFile(false,null,true)}>{t('مشاركة PDF','Share PDF')}</button>}
            </>
          )}
          <button aria-label={t('إغلاق', 'Close')} disabled={busy} onClick={close}>
            <X size={18} />
          </button>
        </div>
        {(notice || error) && (
          <div className='studio-alert' role={error ? 'alert' : 'status'}>
            {error || notice}
            <button
              onClick={() => {
                setError('');
                tell('');
              }}
            >
              ×
            </button>
          </div>
        )}
        {body}
      </dialog>,
      document.body,
    );
  if (!settings || !c) return shell(<p>{!error && t('جارٍ التحميل…', 'Loading…')}</p>);
  const lang = uiLanguage === 'en' ? 'en' : 'ar', en = lang === 'en', ar = !en;
  const fields = Object.fromEntries(settings.fields.map((x) => [x.key, x]));
  const personal = t('شخصي', 'Personal'),
    company = t('الشركة', 'Company'),
    scopes = {
      personal,
      ...(settings.canShare
        ? {
          company,
          type: t('نوع التقرير', 'Report type'),
          ...(settings.project ? { project: t('المشروع', 'Project') } : {}),
        }
        : {}),
    };
  const saved = settings.presets.filter((p) => p.name);
  const builtin = {
    standard: [t('قياسي', 'Standard'), {}],
    compact: [t('مختصر', 'Compact'), { size: 9, density: 'compact', margin: 9, summary: false }],
    detailed: [t('تفصيلي', 'Detailed'), {
      density: 'detailed',
      landscape: true,
      nominal: true,
      chargeable: true,
      groupAreas: true,
    }],
    executive: [t('تنفيذي', 'Executive'), {
      header: 'executive',
      cover: true,
      contents: true,
      summary: true,
      accept: true,
    }],
    technical: [t('فني', 'Technical'), { output: 'technical', specs: true, nominal: true, groupAreas: true }],
    internal: [t('داخلي', 'Internal'), {
      output: 'internal',
      landscape: true,
      prepared: true,
      timestamp: true,
      version: true,
      nominal: true,
      chargeable: true,
    }],
  };
  const opts = (entries) => Object.entries(entries).map(([v, l]) => <option key={v} value={v}>{l}</option>);
  const row = (k, label, node) => (
    <div className='studio-control' key={k}>
      <label>
        <span>{label}</span>
        {node}
      </label>
      {JSON.stringify(c[k]) !== JSON.stringify(settings.defaults[k]) && (
        <button
          title={t('استعادة القيمة الموروثة', 'Reset to inherited value')}
          onClick={() => pick(k, settings.defaults[k])}
        >
          <RotateCcw size={13} />
        </button>
      )}
    </div>
  );
  const select = (k, label, values) =>
    row(k, label, <select value={c[k]} onChange={(e) => pick(k, e.target.value)}>{opts(values)}</select>);
  const input = (k, label, min, max, step = 1) =>
    row(
      k,
      label,
      <input
        type='number'
        min={min}
        max={max}
        step={step}
        value={c[k]}
        onChange={(e) => pick(k, Number(e.target.value))}
        onBlur={(e) => pick(k, Math.max(min, Math.min(max, Math.round(+e.target.value))))}
      />,
    );
  const checks = (keys) => (
    <div className='studio-checks'>
      {keys.split(' ').map((k) =>
        row(
          k,
          t(...labels[k]),
          <input type='checkbox' checked={c[k]} onChange={(e) => pick(k, e.target.checked)} />,
        )
      )}
    </div>
  );
  const col = (key, patch) => pick('columns', c.columns.map((x) => x.key === key ? { ...x, ...patch } : x));
  const move = (a, b) => {
    if (a == null || b < 0 || b >= c.columns.length) return;
    const cols = [...c.columns];
    cols.splice(b, 0, ...cols.splice(a, 1));
    pick('columns', cols);
  };
  const choosePreset = (v) => {
    if (builtin[v]) apply({ ...settings.defaults, ...initial, ...builtin[v][1] }, v);
    else if (saved[v]) {
      apply(saved[v].config, v);
      setName(saved[v].name);
    }
  };
  const presetOptions = (
    <>
      {opts(Object.fromEntries(Object.entries(builtin).map(([k, [title]]) => [k, title])))}
      {saved.map((p, i) => <option key={i} value={i}>{p.name} · {scopes[p.scope] || p.scope}</option>)}
    </>
  );
  const savePreset = (asDefault = false, remove = false) =>
    wrap(async () => {
      const stored = settings.presets.find((p) => p.scope === scope && p.name === (asDefault ? '' : name.trim()));
      if (
        (stored || asDefault) && !window.confirm(
          remove
            ? t('حذف الإعداد المحفوظ؟', 'Remove the saved preset?')
            : t('تحديث الإعدادات المحفوظة لهذا النطاق؟', 'Update the saved configuration for this scope?'),
        )
      ) return;
      const res = await post('preset', {
        scope,
        name,
        asDefault,
        remove,
        config: c,
        version: stored?.version || 0,
      });
      setSettings(await res.json());
      setDirty(false);
      setPresetName('custom');
      tell(t('تم التحديث', 'Saved'));
    });
  const groupOptions = Object.fromEntries(settings.groups.map((k) => [k, fields[k]?.[lang] || t('بدون', 'None')]));
  const fontOpts = Object.fromEntries(
    ['Arial', 'Tahoma', 'Segoe UI', 'Times New Roman', 'Cairo', 'Noto Sans Arabic'].map((f) => [f, f]),
  );
  fontOpts.inherit = t('خط الشركة', 'Company font');
  const output = {
    commercial: type === 'invoice' ? t('فاتورة', 'Invoice') : t('عرض تجاري', 'Commercial offer'),
    priced: t('جدول كميات مسعّر', 'Priced BOQ'),
    unpriced: t('جدول كميات بدون أسعار', 'Unpriced BOQ'),
    technical: t('جدول فني', 'Technical schedule'),
    quantity: t('حصر الكميات', 'Quantity summary'),
    catalogue: t('دليل الفتحات', 'Opening catalogue'),
    internal: t('تحليل القيمة الداخلي', 'Internal value analysis'),
  };
  const diff = compare
    ? Object.keys(c).filter((k) => JSON.stringify(compare.config[k]) !== JSON.stringify(c[k]))
    : [];
  const issueDisabled = !ready || (files.length > 0 && unpriced(c) && !reviewed);
  return shell(
    <div className={'studio-main' + (collapsed ? ' hidden-panel' : '')}>
      <aside hidden={!showControls}>
        <div className='studio-primary'>
          <label>
            {t('نوع الإخراج', 'Output')}
            <select
              value={c.output}
              onChange={(e) => {
                const output = e.target.value;
                update({ output, ...(output === 'catalogue' ? { group: 'none', secondary: 'none' } : {}) });
                review(false);
              }}
            >
              {opts(output)}
            </select>
          </label>
          <label>
            {t('النمط', 'Preset')}
            <select value={presetName} onChange={(e) => choosePreset(e.target.value)}>
              {presetOptions}
              <option value='custom' disabled>{t('مخصص', 'Custom')}</option>
            </select>
          </label>
        </div>
        {unpriced(c) && (
          <p>
            {t(
              'بدون أسعار أو شروط مالية. راجع النصوص الحرة والمرفقات قبل الإرسال.',
              'Prices and financial terms are excluded. Check free text and attachments before sharing.',
            )}
          </p>
        )}
        <details open>
          <summary>{t('إعداد الصفحة', 'Page setup')}</summary>
          {select('language', t('لغة المستند', 'Document language'), { ar: 'العربية', en: 'English' })}
          {select('paper', t('الورق', 'Paper'), { A4: 'A4', A3: 'A3', A5: 'A5', Letter: 'Letter', Legal: 'Legal' })}
          {row(
            'landscape',
            t('الاتجاه', 'Orientation'),
            <select value={String(c.landscape)} onChange={(e) => pick('landscape', e.target.value === 'true')}>
              {opts({ false: t('رأسي', 'Portrait'), true: t('أفقي', 'Landscape') })}
            </select>,
          )}
          {select('density', t('الكثافة', 'Table density'), {
            compact: t('مختصرة', 'Compact'),
            standard: t('قياسية', 'Standard'),
            detailed: t('واسعة', 'Spacious'),
          })}
          {row(
            'print',
            t('وضع الطباعة', 'Print profile'),
            <select
              value={c.print}
              onChange={(e) => {
                const print = e.target.value;
                update({
                  print,
                  ...({
                    office: { margin: 12, density: 'standard', size: 10 },
                    screen: { margin: 8, size: 11, density: 'detailed' },
                    press: { margin: 16, size: 10, density: 'standard', grid: true },
                  })[print],
                });
              }}
            >
              {opts({
                office: t('مكتبي', 'Office'),
                screen: t('الشاشة', 'Screen'),
                press: t('المطبعة', 'Professional'),
              })}
            </select>,
          )}
          {input('margin', t('الهوامش مم', 'Margins mm'), 6, 30)}
        </details>
        <details>
          <summary>{t('المساحات والكميات', 'Areas and quantities')}</summary>
          {select('dimension', t('وحدة القياس', 'Dimensions'), { mm: 'mm', cm: 'cm', m: 'm' })}
          {select('minimum', t('الحد الأدنى للمساحة', 'Area minimum'), {
            source: t('حسب طريقة القياس', 'Measurement rule'),
            one: t('١ م² لكل فتحة', '1 m² each'),
            none: t('بدون', 'None'),
          })}
          {input('precision', t('المنازل العشرية', 'Decimal places'), 0, 6)}
          {checks('nominal chargeable groupAreas areaNote')}
          <p>
            {t(
              'مساحة المستطيل المحيط فقط. تظل الكميات والأسعار الأصلية كما هي.',
              'Rectangular envelope only. Saved commercial quantities and prices stay unchanged.',
            )}
          </p>
          {['each', 'nominal', 'chargeable', 'count', 'qty', 'length'].map((k) => (
            <label key={k}>
              <input
                type='checkbox'
                checked={!!preview.data?.columns.includes(k)}
                onChange={(e) => col(k, { visibility: e.target.checked ? 'show' : 'hide' })}
              />{' '}
              {fields[k][lang]} · {t('عمود', 'column')}
            </label>
          ))}
        </details>
        <details>
          <summary>{t('الأعمدة', 'Columns')} · {preview.data?.columns.length || 0}</summary>
          {checks('fit')}
          <button onClick={() => pick('columns', settings.defaults.columns)}>
            <RotateCcw size={14} />
            {t('استعادة الأعمدة', 'Reset columns')}
          </button>
          {c.columns.map((x, i) => {
            const f = fields[x.key], visible = preview.data?.columns.includes(x.key);
            if (
              unpriced(c) && confidential.includes(x.key) || c.output !== 'internal' && x.key === 'equivalent'
            ) return null;
            return (
              <div
                key={x.key}
                className={'studio-column' + (visible ? ' visible' : '')}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(drag.current, i);
                  drag.current = null;
                }}
              >
                <div>
                  <span
                    draggable
                    onDragStart={(e) => {
                      drag.current = i;
                      e.dataTransfer.setData('text/plain', x.key);
                    }}
                  >
                    <ChevronsUpDown size={14} />
                    {f[lang]}
                  </span>
                  <select
                    aria-label={f[lang]}
                    value={x.visibility}
                    onChange={(e) => col(x.key, { visibility: e.target.value })}
                  >
                    {opts({ auto: t('تلقائي', 'Auto'), show: t('عرض', 'Show'), hide: t('إخفاء', 'Hide') })}
                  </select>
                  <button aria-label='↑' disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp size={14} />
                  </button>
                  <button aria-label='↓' disabled={i === c.columns.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown size={14} />
                  </button>
                </div>
                <details>
                  <summary>{t('العنوان والعرض والمحاذاة', 'Label, width and alignment')}</summary>
                  <input
                    aria-label={t('عنوان العمود', 'Column label')}
                    placeholder={f[c.language]}
                    value={x[c.language]}
                    onChange={(e) => col(x.key, { [c.language]: e.target.value })}
                  />
                  <label>
                    {t('عرض نسبي', 'Width weight')}
                    <input
                      type='range'
                      min='3'
                      max='85'
                      value={x.width}
                      onChange={(e) => col(x.key, { width: +e.target.value })}
                    />
                    {x.width}
                  </label>
                  <select value={x.align} onChange={(e) => col(x.key, { align: e.target.value })}>
                    {opts({
                      auto: t('تلقائي', 'Auto'),
                      start: t('بداية', 'Start'),
                      center: t('وسط', 'Centre'),
                      end: t('نهاية', 'End'),
                    })}
                  </select>
                  {f.kind !== 'text' && (
                    <input
                      aria-label={t('المنازل العشرية', 'Decimal places')}
                      type='number'
                      min='0'
                      max='6'
                      placeholder={t('الدقة', 'Precision')}
                      value={x.precision ?? ''}
                      onChange={(e) => col(x.key, { precision: e.target.value === '' ? null : +e.target.value })}
                    />
                  )}
                  <button onClick={() => col(x.key, settings.defaults.columns.find((f) => f.key === x.key))}>
                    {t('استعادة', 'Reset')}
                  </button>
                </details>
              </div>
            );
          })}
        </details>
        <details>
          <summary>{t('التجميع والإجماليات', 'Grouping and totals')}</summary>
          {select('group', t('تجميع حسب', 'Group by'), groupOptions)}
          {select('secondary', t('ثم حسب', 'Then by'), groupOptions)}
          {checks('subtotals groupAreas summary total consolidate')}
          {preview.data?.groups.map((g, i) => (
            <details key={i}>
              <summary>{g.title || t('كل البنود', 'All items')} · {g.lines}</summary>
              <p>{g.summary}</p>
            </details>
          ))}
        </details>
        <details>
          <summary>{t('الترويسة والتذييل', 'Header and footer')}</summary>
          {select('header', t('الترويسة', 'Header'), {
            architectural: t('معماري حديث', 'Modern architectural'),
            corporate: t('وسطي', 'Centred corporate'),
            executive: t('تنفيذي', 'Executive'),
          })}
          {checks('logo partnerLogos cover customer revision qr contents bookmarks')}
          {c.partnerLogos && <>
            {input('partnerLogoWidth', t('أقصى عرض لشعار المشروع (مم)', 'Project logo max width (mm)'), 12, 90)}
            {input('partnerLogoHeight', t('أقصى ارتفاع لشعار المشروع (مم)', 'Project logo max height (mm)'), 8, 50)}
          </>}
          {input('qrSize', t('حجم الرمز مم', 'QR size mm'), 10, 26)}
          {type === 'offer' && (
            <ReportLogos
              studio
              api={api}
              documentId={id}
              t={t}
              onChange={(v) => {
                pick('partnerLogos', !!v);
                refresh((i) => i + 1);
              }}
            />
          )}
          <h4>{t('التذييل', 'Footer')}</h4>
          {checks('website email phone page reference prepared version timestamp')}
          {c.email &&
            row(
              'contactEmail',
              t('بريد الشركة', 'Company email'),
              <input
                type='email'
                value={c.contactEmail}
                onChange={(e) => pick('contactEmail', e.target.value)}
              />,
            )}
        </details>
        <details>
          <summary>{t('الشروط والتوقيعات', 'Terms and authorization')}</summary>
          {checks('sign stamp accept specs' + (unpriced(c) ? '' : ' terms'))}
          <ReportSigners api={api} documentId={id} t={t} onChange={() => refresh((i) => i + 1)} />
        </details>
        <details>
          <summary>{t('الهوية والألوان', 'Branding and typography')}</summary>
          <p>
            {t(
              'تأتي بيانات الشركة من إعدادات الهوية. استخدم الإعدادات المحفوظة لتعيين نمط افتراضي.',
              'Company identity comes from Settings. Use saved presets to set layout defaults.',
            )}
          </p>
          {select('font', t('خط النص', 'Body font'), fontOpts)}
          {select('heading', t('خط العناوين', 'Heading font'), fontOpts)}
          {input('size', t('حجم النص', 'Font size'), 8, 16)}
          {input('weight', t('وزن العناوين', 'Header weight'), 400, 900, 100)}
          {checks('grid striped')}
          {'brand accent thead ink textColor stripe even qrColor border groupBg subtotalBg grandBg grandText'.split(
            ' ',
          ).map((k) =>
            row(k, t(...labels[k]), <input type='color' value={c[k]} onChange={(e) => pick(k, e.target.value)} />)
          )}
        </details>
        <details>
          <summary>{t('حفظ الإعدادات ومقارنتها', 'Save and compare presets')}</summary>
          <div className='studio-primary'>
            <input
              aria-label={t('اسم النمط', 'Preset name')}
              placeholder={t('اسم النمط', 'Preset name')}
              value={name}
              maxLength={90}
              onChange={(e) => setName(e.target.value)}
            />
            <select value={scope} onChange={(e) => setScope(e.target.value)}>{opts(scopes)}</select>
          </div>
          <div className='studio-actions'>
            <button disabled={busy || !name.trim()} onClick={() => savePreset()}>
              <Bookmark size={14} />
              {t('حفظ', 'Save preset')}
            </button>
            {saved.some((p) => p.name === name.trim() && p.scope === scope) && (
              <button
                disabled={busy}
                onClick={() => savePreset(false, true)}
              >
                {t('حذف', 'Delete preset')}
              </button>
            )}
            <button
              onClick={() =>
                wrap(async () => {
                  await navigator.clipboard.writeText(JSON.stringify(c, null, 2));
                  tell(t('تم النسخ', 'Configuration copied'));
                })}
            >
              <Copy size={14} />
              {t('نسخ الإعدادات', 'Copy configuration')}
            </button>
            {scope !== 'personal' && (
              <>
                <button disabled={busy} onClick={() => savePreset(true)}>
                  {t('تعيين كافتراضي', 'Set as default')} · {scopes[scope]}
                </button>
                {settings.presets.some((r) => r.scope === scope && !r.name) && (
                  <button onClick={() => savePreset(true, true)}>{t('إلغاء التخصيص', 'Clear override')}</button>
                )}
              </>
            )}
            <button onClick={() => apply(settings.defaults)}>
              {t('استعادة القيم الموروثة', 'Use inherited defaults')}
            </button>
          </div>
          <label>
            {t('المقارنة مع', 'Compare with')}
            <select
              value={compare?.key ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                setCompare(
                  !v ? null : {
                    key: v,
                    name: e.target.selectedOptions[0].textContent,
                    config: builtin[v] ? { ...settings.defaults, ...initial, ...builtin[v][1] } : saved[v].config,
                  },
                );
              }}
            >
              <option value=''>{t('بدون', 'Off')}</option>
              {presetOptions}
            </select>
          </label>
          {compare && (
            <p>
              {t('الاختلافات', 'Differences')} · {diff.length} ·{' '}
              {diff.map((k) => labels[k] ? t(...labels[k]) : k).join(' · ')}
            </p>
          )}
        </details>
        <details>
          <summary>{t('الرسومات والمرفقات', 'Drawings and attachments')} · {files.length}</summary>
          <p>
            {t(
              'تُلحق بملف PDF فقط بعد آخر صفحة، حسب الترتيب أدناه.',
              'Appended to PDF only, after the last page, in the order below.',
            )}
          </p>
          <label>
            <Paperclip size={16} /> PDF · JPG · PNG
            <input
              type='file'
              accept='application/pdf,image/jpeg,image/png'
              multiple
              onChange={(e) => {
                const next = [...files, ...e.target.files];
                e.target.value = '';
                if (next.length > 15 || next.reduce((a, x) => a + x.size, 0) > 19 * 1024 * 1024) {
                  return setError(
                    t('الحد ١٥ ملفًا و١٩ ميجابايت', 'Maximum 15 files and 19 MB'),
                  );
                }
                setFiles(next);
                review(false);
                setDirty(true);
              }}
            />
          </label>
          {files.map((f, i) => (
            <div className='studio-actions' key={i}>
              {f.name}
              <button
                disabled={!i}
                onClick={() => {
                  const a = [...files];
                  a.splice(i - 1, 0, ...a.splice(i, 1));
                  setFiles(a);
                }}
              >
                ↑
              </button>
              <button onClick={() => setFiles(files.filter((_, j) => i !== j))}>×</button>
            </div>
          ))}
          {files.length > 0 && unpriced(c) && (
            <label>
              <input type='checkbox' checked={reviewed} onChange={(e) => review(e.target.checked)} />
              {t('راجعت المرفقات ولا تحتوي على أسعار', 'I checked the attachments for prices')}
            </label>
          )}
        </details>
        <details>
          <summary>{t('المراجعات الصادرة', 'Issued revisions')} · {settings.history.length}</summary>
          <p>
            {t(
              'يحفظ الإصدار نسخة PDF ثابتة مع التصميم. تسترجع إعادة الاستخدام التصميم على أحدث بيانات المستند.',
              'Issuing archives the PDF and its layout. Reuse applies the layout to the latest saved data.',
            )}
          </p>
          {settings.canIssue && (
            <button
              className='primary'
              disabled={issueDisabled}
              onClick={() => {
                if (
                  window.confirm(
                    t('حفظ نسخة PDF ثابتة وإصدار مراجعة جديدة؟', 'Archive this PDF and issue a new revision?'),
                  )
                ) exportFile(true);
              }}
            >
              {t('إصدار وحفظ', 'Issue and archive')} PDF · R{settings.next}
            </button>
          )}
          {settings.history.map((r) => (
            <div className='studio-history' key={r.revision}>
              <strong>R{r.revision} · {r.issued_at}</strong>
              <div>{r.filename}</div>
              <button onClick={() => exportFile(false, r)} disabled={busy}>
                <Download size={14} />PDF
              </button>
              <button onClick={() => apply(r.config)}>{t('استخدام التصميم', 'Reuse layout')}</button>
            </div>
          ))}
        </details>
        <ProjectExportFolder context={project || settings.context} t={t} />
      </aside>
      <div className='studio-stage'>
        <div className='studio-bar'>
          <button aria-label={t('تحديث', 'Refresh')} onClick={() => refresh((v) => v + 1)}>
            <RefreshCw size={16} />
          </button>
          <span>
            {preview.loading || busy ? t('جارٍ التجهيز…', 'Preparing…') : preview.layout && (
              <>
                <Check size={14} /> {preview.layout.pages} {t('صفحة', 'pages')}
              </>
            )}
          </span>
          <span>
            {c.paper} · {c.language.toUpperCase()} · {preview.data?.shown}/{preview.data?.lines} {t('بند', 'lines')}
          </span>
          {preview.layout?.bookmarks?.length > 0 && (
            <select
              aria-label={t('الانتقال إلى', 'Go to section')}
              value=''
              onChange={(e) =>
                preview.frame.current.contentWindow.postMessage({ studioPage: +e.target.value }, '*')}
            >
              <option value=''>{t('انتقال إلى…', 'Go to…')}</option>
              {preview.layout.bookmarks.map((b, i) => (
                <option key={i} value={b.index}>{b.index + 1} · {b.title}</option>
              ))}
            </select>
          )}
          {files.length > 0 && <span>+ {files.length} {t('مرفق PDF', 'PDF attachments')}</span>}
          {compare && <button onClick={() => setCompare(null)}>{t('إنهاء المقارنة', 'End comparison')}</button>}
        </div>
        {warn.length > 0 && <div className='studio-alert'>{warn.join(' · ')}</div>}
        <div className='studio-canvas'>
          <FilePreview preview={preview} name={compare ? t('الحالي', 'Current') : ''} />
          {compare && <FilePreview preview={other} name={compare.name} />}
        </div>
        {preview.data && (
          <div className='studio-bottom'>
            <span>{preview.data.summary}</span>
            {preview.data.amount != null && (
              <b dir='ltr'>
                {preview.data.amount.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </b>
            )}
          </div>
        )}
      </div>
    </div>,
  );
}
