const { generatedTime, author } = require('./studio-footer.cjs');
const escape = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
  );
const { fitReportSignatures } = require('./report-signature-layout.cjs');
const { paginate } = require('./studio-pagination.cjs');
const paperSizes = {
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
};
function html(m, d, preview = false) {
  const { c, columns, t, fmt, value, en, priced, summary } = m, b = d.branding, e = escape;
  const ref = d.operation_no || d.serial, heading = en ? b.companyNameEn : b.companyNameAr;
  const rev = c.revision ? ' · R' + d.revision : '';
  const size = [...paperSizes[c.paper]];
  if (c.landscape) size.reverse();
  const [width, height] = size, mm = c.margin;
  const font = (choice, fallback) =>
    choice === 'inherit' ? String(fallback || '').replace(/[^\w\s'",\-\u0600-\u06ff]/g, '') : '"' + choice + '"';
  const padding = { compact: 1, standard: 1.65, detailed: 2.2 }[c.density];
  const contact = [c.website && b.website, c.phone && b.companyPhone, c.email && (c.contactEmail || d.email)]
    .filter(Boolean);
  const footer = [
    c.reference && ref,
    c.prepared && author(d.prepared_by),
    c.version && d.version,
    c.timestamp && generatedTime(d.generated_at),
  ].filter(Boolean);
  const qr = c.qr
    ? new (require('qrcode-svg'))({
      content: [heading, d.title, ref + rev, d.entry_date].join('\n'),
      width: 96,
      height: 96,
      padding: 2,
      color: c.qrColor,
      ecl: 'M',
    }).svg()
    : '';
  const title = m.title + (m.internal ? ' · ' + t('للاستخدام الداخلي', 'Internal use only') : '');
  const logos = c.partnerLogos ? require('./report-logos.cjs').html(d.report_logo_set, { width: c.partnerLogoWidth, height: c.partnerLogoHeight }) : '';
  const info = c.customer
    ? [d.party, d.project, d.building_unit].filter(Boolean).map((x) => '<bdi>' + e(x) + '</bdi>').join(' · ')
    : '';
  const head = `<header class="${c.header}">${
    c.logo && b.logoDataUri ? '<img class="logo" src="' + e(b.logoDataUri) + '">' : ''
  }
 <div class="identity"><strong>${e(heading)}</strong>${c.header === 'executive' ? info : ''}</div>
 <div class="title"><b>${e(title)}</b><div dir="ltr">${e(ref + rev)} &nbsp; ${e(d.entry_date)}</div></div>
 ${
    qr
      ? '<img class="qr" src="data:image/svg+xml;base64,' + Buffer.from(qr).toString('base64') + '">'
      : ''
  }</header>`;
  const page = `<article>${head}<main></main><footer><span>${e(contact.join(' · '))}</span>${
    c.page ? '<b dir="ltr"></b>' : ''
  }<span dir="ltr">${footer.map((s) => '<bdi>' + e(s) + '</bdi>').join(' · ')}</span></footer></article>`;
  const colgroup = columns.map((x) => '<col style="width:' + x.width + '%">').join('');
  const tableHead = columns.map((x) =>
    '<th scope="col" data-column="' + x.key + '" style="text-align:' + x.headingAlign + '">' +
    e(x.heading) + '</th>'
  ).join('');
  const line = (r) =>
    (r.referenceOnly ? '<tr data-keep="1">' : '<tr>') + columns.map((col) => {
      const v = value(r, col.key), num = typeof v === 'number';
      return `<td data-key="${col.key}" class="${
        num ? 'numeric ' + col.kind : ''
      }" style="text-align:${col.align}"><bdi dir="${num ? 'ltr' : 'auto'}">${
        e(num ? fmt(v, col.precision, col.kind === 'money') : v ?? '—')
      }</bdi></td>`;
    }).join('') + '</tr>';
  const amount = (n) => '<bdi dir="ltr">' + e(fmt(n, 2, true)) + '</bdi>';
  const withCurrency = (n) =>
    '<span class="amount-stack">' + amount(n) + '<small dir="ltr">EGP</small></span>';
  const subtotal = (s, label) => {
    const at = columns.findIndex((x) => x.key === 'amount');
    const showAmount = priced && c.total;
    const info = '<strong>' + e(label) + '</strong><span>' + e(summary(s, c.groupAreas)) + '</span>';
    if (!showAmount || at < 0 || columns.length === 1) {
      return '<tr class="subtotal"><td colspan="' + columns.length + '"><div>' + info +
        (showAmount ? withCurrency(s.amount) : '') + '</div></td></tr>';
    }
    const after = columns.length - at - 1;
    const cells = (n, content) => n ? '<td colspan="' + n + '">' + content + '</td>' : '';
    const details = '<div>' + info + '</div>';
    return '<tr class="subtotal">' + cells(at, at >= after ? details : '') +
      '<td class="numeric money" style="text-align:' + columns[at].align + '">' + withCurrency(s.amount) + '</td>' +
      cells(after, at < after ? details : '') + '</tr>';
  };
  const groups = m.sections.map(({ label, items, totals }) =>
    `<table class="items" data-name="${e(label)}"><colgroup>${colgroup}</colgroup><thead>${
      label ? '<tr class="group"><th colspan="' + columns.length + '">' + e(label) + '</th></tr>' : ''
    }<tr>${tableHead}</tr></thead><tbody>${items.map(line).join('')}${
      label && c.subtotals ? subtotal(totals, t('إجمالي', 'Subtotal') + ' · ' + label) : ''
    }</tbody></table>`
  ).join('');
  const financial = priced && c.total
    ? `<div class="figures">${
      m.figures.map(([k, v], i) => '<div><span>' + e(k) + '</span>' +
        (i === m.figures.length - 1 ? withCurrency(v) : amount(v)) + '</div>').join('')
    }</div>`
    : '';
  const details = c.summary
    ? `<section class="overview"><div>${e(summary(m.totals, true))}</div>${
      priced && c.total
        ? '<strong>' + e(t('الإجمالي', 'Total')) + ' &nbsp; ' + withCurrency(d.totals.net_total) + '</strong>'
        : ''
    }</section>`
    : '';
  const intro = `<section class="intro">${logos}${
    c.header !== 'executive' && info ? '<div class="customer">' + info + '</div>' : ''
  }${details}</section>`;
  const specs = c.specs ? m.rows.map((r) => [r.ref, m.specs(r)]).filter(([, s]) => s) : [];
  const appendix = specs.length
    ? `<table data-new="1" data-name="${
      t('المواصفات الفنية', 'Specifications')
    }"><colgroup><col style="width:20%"><col></colgroup><thead><tr><th style="text-align:center">${t('المرجع', 'Ref.')}</th><th>${
      t('المواصفات الفنية', 'Specifications')
    }</th></tr></thead><tbody>${
      specs.map(([ref, s]) => '<tr><td style="text-align:center">' + e(ref) + '</td><td data-key="description">' + e(s) + '</td></tr>').join(
        '',
      )
    }</tbody></table>`
    : '';
  const terms = priced && c.terms
    ? (d.terms || []).map((s) =>
      `<table class="terms" data-name="${e(s.title)}"><thead><tr><th>${e(s.title)}</th></tr></thead><tbody>${
        (s.lines || []).map((l) => '<tr><td data-key="description">' + e(l.replace(/^\*\*\s*/, '')) + '</td></tr>')
          .join('')
      }</tbody></table>`
    ).join('')
    : '';
  const sign = c.sign
    ? require('./signature-directory.cjs').html(d.signatures || [], c.language) ||
      '<div class="signatures"><div><bdi>' + t('التوقيع المعتمد', 'Authorized signatory') + '</bdi></div></div>'
    : '';
  const stamp = c.stamp ? '<div class="stamp">' + t('ختم الشركة', 'Company stamp') + '</div>' : '';
  const accept = c.accept
    ? '<div class="accept">' + t('موافقة العميل', 'Customer acceptance') + ' &nbsp; / &nbsp; ' +
      t('الاسم والتوقيع والتاريخ', 'Name, signature and date') + '</div>'
    : '';
  const continued = t('تابع', 'Continued');
  const cover = c.cover
    ? `<section class="cover" data-name="${e(title)}">${logos}<h1>${e(title)}</h1><p dir="ltr">${
      e(ref + rev)
    }</p><h2>${info}</h2>${details}<p>${e(heading)}</p><small>${e(b.companyAddress)}</small></section>`
    : '';
  const content = cover +
    (c.contents ? '<section class="index"><h2>' + t('المحتويات', 'Contents') + '</h2></section>' : '') +
    (!cover ? intro : '') + groups +
    `<section class="ending"><div>${c.total ? '<strong>' + e(summary(m.totals, true)) + '</strong>' : ''}<p>${
      e(m.note)
    }</p></div>${financial}</section>` +
    terms + appendix +
    (sign || accept || stamp ? '<section class="authorization">' + sign + accept + stamp + '</section>' : '');
  const auto = columns.map((x) => [x.key, x.width, x.kind]);
  return `<!doctype html><html lang="${c.language}" dir="${m.direction}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${
    e(title)
  } · ${e(ref)}</title>
 <style>
 @page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{margin:0;color:${c.textColor};font:${c.size}pt/1.36 ${
    font(c.font, b.bodyFontStack)
  },Arial,sans-serif;overflow-wrap:anywhere}
 article{width:${width}mm;height:${
    height - 0.35
  }mm;padding:${mm}mm;display:flex;flex-direction:column;background:white;break-after:page}
 article:last-child{break-after:auto}header,footer,.overview,.subtotal div,.figures>div,.index div{display:flex;align-items:center;justify-content:space-between;gap:3mm}
 header,footer{flex:none}header{border-bottom:1.2pt solid ${c.brand};padding-bottom:2.5mm;margin-bottom:3mm}
 .identity{flex:1}.identity strong,.title b,h1,h2{display:block;color:${c.brand};font-family:${
    font(c.heading, b.headingFontStack)
  },Arial,sans-serif;font-weight:${c.weight}}
 .identity strong{font-size:1.25em}.title{text-align:end}.title b{font-size:1.5em}.title div{font-size:.92em}.logo{width:24mm;height:14mm;object-fit:contain}.qr{width:${c.qrSize}mm}
 .corporate{justify-content:center;text-align:center;flex-wrap:wrap}.corporate .identity{flex:none}.corporate .title{text-align:center}
 .executive .title b{font-size:1.8em}.executive .identity strong{margin-bottom:1mm}
 footer{font-size:.8em;border-top:.7pt solid ${c.accent};margin-top:3mm;padding-top:2mm}footer span{flex:1;min-width:0}footer span:last-child{text-align:right}html[dir=rtl] footer span:last-child{text-align:left}footer bdi{white-space:normal}
 main{flex:1;min-height:0;display:flow-root}.cover{display:flex;flex-direction:column;align-items:stretch;text-align:center;gap:3.5mm;padding-block:2mm}
 .cover>*{margin:0;flex:none}.cover h1{font-size:2.45em;line-height:1.16}.cover h2{font-size:1.42em;line-height:1.2}.cover p{font-size:1.12em}.cover .overview{margin-block:2mm}
 .cover>:empty{display:none}.cover.compact{gap:1.5mm;padding-block:0}.cover.compact .overview{margin:0}
 .cover.compact h1{font-size:1.85em}.cover.compact h2{font-size:1.18em}.ending p:empty{display:none}
 .index div{border-bottom:1px solid ${c.border};padding:2mm}.customer{font-size:1.1em;font-weight:bold;margin-bottom:2.5mm}
 .overview{background:${c.subtotalBg};padding:2.8mm;border-inline-start:3pt solid ${c.accent};margin-bottom:3mm;font-variant-numeric:tabular-nums}
 table{border-collapse:collapse;table-layout:fixed;width:100%;margin:0 0 2.5mm;font-size:inherit}thead{display:table-header-group}
 th,td{padding:${padding}mm 1.15mm;text-align:start;vertical-align:top;border:${
    c.grid ? '0.5pt solid ' + c.border : 'none'
  };border-bottom:0.5pt solid ${c.border};white-space:pre-line}
 th{font-weight:${c.weight};color:${c.ink};background:${c.thead};vertical-align:middle;white-space:normal;line-height:1.2}
 th[scope=col]{white-space:pre-line} .amount-stack{display:inline-grid;grid-template-columns:max-content;justify-content:center;justify-items:start;vertical-align:middle;line-height:1.2;white-space:nowrap}
 .amount-stack small{font-weight:400;font-size:.76em;letter-spacing:.04em;margin-top:.5mm}
 .subtotal td{vertical-align:middle}.subtotal span:not(.amount-stack){text-align:center;flex:1}.subtotal .numeric{white-space:nowrap}
 .group th{background:${c.groupBg};color:#28261e;text-align:start}.numeric,.figures bdi{font-variant-numeric:tabular-nums;white-space:nowrap}
 td[data-key=ref]{font-weight:bold}tbody tr:nth-child(even){background:${c.even}}tbody tr:nth-child(odd){background:${
    c.striped ? c.stripe : 'transparent'
  }}tr.subtotal td{background:${c.subtotalBg};font-weight:bold}
 .ending{display:flex;gap:4mm;justify-content:space-between;margin-block:2mm;font-variant-numeric:tabular-nums}.ending p{font-size:.86em;margin:1.5mm 0}
 .figures{min-width:44%;display:grid;grid-template-columns:minmax(0,1fr) max-content;align-self:start}
 .figures>div{grid-column:1/-1;display:grid;grid-template-columns:subgrid}.figures>div>:last-child{justify-self:center;text-align:center;min-width:calc(var(--amount-width, 4mm) - 4mm)}.figures>div{padding:1.4mm 2mm;border-bottom:.5pt solid ${c.border}}.figures>div:last-child{background:${c.grandBg};color:${c.grandText};font-weight:bold;font-size:1.12em}
 .terms{margin-top:3mm}.terms th{background:${c.groupBg};color:#252525}.authorization{display:flow-root;break-inside:avoid}
 .stamp{display:flex;align-items:center;justify-content:center;inline-size:25mm;block-size:25mm;border-radius:50%;border:1pt solid #9baeba;color:#677681;font-size:8pt;text-align:center;margin:4mm auto}
 .signatures>div,.accept{border-top:.8pt solid ${c.brand};padding-top:1mm;margin:12mm auto 0;text-align:center;max-width:70mm}.accept{font-size:.9em}
 @media screen{body{background:#24343d}article{margin:0 auto 14px;box-shadow:0 3px 10px #0003}}
 @media print{body{zoom:1!important}article{margin:0!important}}
 </style></head><body><template id="page">${page}</template><template id="content">${content}</template>
 <div id="pages" data-cont="${continued}" data-auto="${e(JSON.stringify(auto))}" data-fit="${+c.fit}" data-title="${
    e(title)
  }" data-preview="${+preview}"></div>
 ${
    preview
      ? '<script>window.fitReportSignatures=(' + fitReportSignatures.toString() + ');(' + paginate.toString() +
        ')().catch(e=>parent.postMessage({studioError:e.message},"*"))</script>'
      : ''
  }</body></html>`;
}
module.exports = { html, paperSizes };
