const {reportColors, subtotalLabelParts} = require('./certificate-document-model.cjs');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

const numberFormats = {
  money: new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  number: new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }),
  percent: new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }),
};

function amount(value, kind = 'money',precision=2) {
  if (value == null || !Number.isFinite(value)) return '';
  const suffix = kind === 'percent' ? '%' : '';
  return `<bdi dir="ltr">${(kind==='percent'?new Intl.NumberFormat('en-US',{minimumFractionDigits:precision,maximumFractionDigits:precision}):numberFormats[kind]).format(value || 0)}${suffix}</bdi>`;
}

function rowCells(row, columns) {
  return columns.map(({ key, kind, precision }) => kind === 'text'
    ? `<td><bdi dir="auto">${escapeHtml(row[key])}</bdi></td>`
    : `<td class="number" data-number="${key}">${amount(row[key], kind, precision)}</td>`).join('');
}

function heading(label) {
  const unit = /^(.*?)\s+(\([^()]+\)|%)$/u.exec(label);
  return unit ? escapeHtml(unit[1]) + ' <span class="column-unit">' + escapeHtml(unit[2]) + '</span>' : escapeHtml(label);
}

function tableOpening(columns, rows = '') {
  const total = columns.reduce((sum, column) => sum + column.weight, 0);
  return `<table><colgroup>${columns.map(({key,kind,weight}) => `<col data-key="${key}" data-weight="${weight}" data-kind="${kind}" style="width:${100 * weight / total}%">`).join('')}</colgroup>
    <thead><tr>${columns.map(({ kind, label }) => `<th scope="col"${kind === 'text' ? '' : ' class="number"'}>${heading(label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function rollupCells(values, columns, moneyKeys) {
  const cells = [];
  for (let index = 0; index < columns.length; index++) {
    const {key} = columns[index];
    if (key === 'billed_quantity' && values.quantities?.length) {
      const extra = columns[index + 1]?.key === 'unit' ? 'unit' : '';
      cells.push(`<td class="quantity-total" data-quantity-total="${key}" data-quantity-extra="${extra}"${extra ? ' colspan="2"' : ''}>${quantityList(values.quantities)}</td>`);
      if (extra) index++;
    } else if(key==='actual_area') {
      cells.push(`<td class="number" data-number="actual_area">${amount(values.actual_area,'number')}</td>`);
    } else if (key === 'rate') {
      cells.push('<td class="number">'+(values.rates||[]).map(entry=>'<span dir="ltr"><span data-number="rate">'+amount(entry.rate)+'</span>'+(values.rates.length>1?' / '+escapeHtml(entry.unit):'')+'</span>').join('<br>')+'</td>');
    } else if (key === 'count' || key === 'cumulative_progress' || moneyKeys.includes(key)) {
      cells.push(`<td class="number" data-number="${key}">${amount(values[key],key === 'count' ? 'number' : key === 'cumulative_progress' ? 'percent' : 'money',columns.find(c=>c.key===key)?.precision??2)}</td>`);
    } else cells.push('<td></td>');
  }
  return cells.join('');
}

function subtotalRow(values, columns, moneyKeys, title, attributes = '') {
  // Unit prices describe individual lines or grouped summary items. A total
  // never has a unit rate, even if every item happens to use the same rate.
  const firstNumeric = columns.findIndex(({key}) => ['actual_area','rate','cumulative_progress'].includes(key) || moneyKeys.includes(key) ||
    (key === 'count' && values.count != null) || (key === 'billed_quantity' && values.quantities?.length));
  const caption = Array.isArray(title) ? title.map((part) => `<bdi dir="auto">${escapeHtml(part)}</bdi>`).join(' ') : escapeHtml(title);
  return `<tr ${attributes} class="subtotal"><th scope="row" colspan="${firstNumeric}">${caption}</th>${rollupCells({...values,rates:[]},columns.slice(firstNumeric),moneyKeys)}</tr>`;
}

function quantityList(quantities, addSeparators = false) {
  return `<span class="quantity-list">${quantities.map(({value,unit},index) => `<span class="quantity-entry">${addSeparators && index ? '<span aria-hidden="true">+</span>' : ''}<span class="quantity-pair"><bdi dir="ltr">${escapeHtml(value)}</bdi><bdi dir="auto">${escapeHtml(unit)}</bdi></span></span>`).join('')}</span>`;
}

function identityValue(field) {
  if (field.quantities?.length) return quantityList(field.quantities,true);
  return `<bdi dir="${field.isolated ? 'ltr' : 'auto'}">${escapeHtml(field.value)}</bdi>`;
}

function badge(model) {
  return model.watermark?`<span class="status-badge" data-approved="${model.approved}"><bdi dir="auto">${escapeHtml(model.watermark)}</bdi></span>`:'';
}

function positionBlock(model) {
  const p=model.financialPosition;
  if(!p?.summary.length)return '';
  const {labels:t}=model;
  const cards=p.summary.map(([label,value,kind])=>`<div><span>${escapeHtml(label)}</span><strong>${amount(kind==='area'?Number(value.toFixed(2)):value,kind==='percent'?'percent':'money',model.percentagePrecision)}${kind==='area'?(model.locale==='ar'?' م²':' m²'):''}</strong></div>`).join('');
  const ratios=p.collectedPercent==null?'':`<span>${t.collected} ${amount(p.collectedPercent,'percent',model.percentagePrecision)} · ${t.outstanding} ${amount(100-p.collectedPercent,'percent',model.percentagePrecision)}</span>`;
  return `<div class="position"><div class="position-head"><strong>${t.position}</strong><span>${t.excluding} · ${model.currency}</span>${ratios}</div><div class="metrics">${cards}</div></div>`;
}

function scheduleNotes(model) {
  const {stages=[],financialPosition:p}=model;
  const legend=stages.map(([name,pct])=>`<bdi>${escapeHtml(name)} ${amount(pct,'percent',model.percentagePrecision)}</bdi>`).join(' · ');
  return (p?.note||legend)?`<div class="schedule-notes">${escapeHtml(p?.note)}${legend?`<div><b>${model.labels.stages}</b> · ${legend}</div>`:''}</div>`:'';
}

function balanceBlock(model) {
  const bridge=model.bridge||[];
  const advance=(model.advancesInfo||[]).map(([label,value])=>`<span>${escapeHtml(label)} ${amount(value)}</span>`).join('');
  return `${advance?`<div class="advances">${advance}</div>`:''}
    <div class="bridge">${bridge.map(r=>`<div class="${r.final?'final':''}"><span>${escapeHtml(r.label)}</span><strong>${r.final?model.currency+' ':''}${amount(r.value)}</strong></div>`).join('')}</div>
    ${model.balanceWords?`<div class="words">${escapeHtml(model.balanceWords)}</div>`:''}`;
}

function fullIdentity(model) {
  const { issuer, fieldGroups, qr } = model;
  const certificate = fieldGroups.find((group) => group.some(({ key }) => key === 'certificate')) || [];
  const primaryKeys = ['certificate', 'issue_date','previous_ref','payment_due', 'work_from', 'work_to'];
  const primary = certificate.filter(({ key }) => key!=='certificate' && primaryKeys.includes(key));
  const facts = certificate.filter(({ key }) => !primaryKeys.includes(key));
  const balanceKeys = ['cumulative_payable', 'cumulative_credit'];
  const textKeys = ['title', 'notes'];
  const [customer = [], project = []] = fieldGroups.filter((group) => group !== certificate);
  const columns = [
    [[...customer,...facts.filter(({key})=>!['total_quantity','currency',...balanceKeys,...textKeys].includes(key))],[]],
    [project,[]],
    [[...primary,...facts.filter(({key})=>key==='title')],[]],
  ];
  const notes = facts.filter(({ key }) => key==='notes');
  const fieldList = (entries, className) => `<dl class="metadata-list ${className}">${entries.map((entry) =>
    `<div data-field="${escapeHtml(entry.key)}"><dt>${escapeHtml(entry.label)}</dt><dd>${identityValue(entry)}</dd></div>`
  ).join('')}</dl>`;
  return `<header class="full-identity">
    <div class="issuer">
      ${issuer.logo ? `<img src="${escapeHtml(issuer.logo)}" alt="">` : ''}
      <div>${issuer.name ? `<strong><bdi dir="auto">${escapeHtml(issuer.name)}</bdi></strong>` : ''}
      ${issuer.alternate ? `<div class="issuer-details"><bdi dir="auto">${escapeHtml(issuer.alternate)}</bdi></div>` : ''}</div>
      ${qr ? `<img class="certificate-qr" src="${escapeHtml(qr)}" alt="Certificate QR code">` : ''}
    </div>
    <div class="certificate-title"><strong>${escapeHtml(model.certificateType)} <bdi>${escapeHtml(model.officialNumber)}</bdi></strong>${badge(model)}</div>
    <div class="identities">${columns.map(([identity, details]) => `<div class="metadata-column">
      ${identity.length ? fieldList(identity, 'identity-values') : ''}
      ${details.length ? fieldList(details, 'identity-details') : ''}</div>`).join('')}</div>
    ${notes.length ? fieldList(notes, 'certificate-notes') : ''}${positionBlock(model)}</header>`;
}

function compactIdentity(model) {
  const { issuer, officialNumber, certificateType, direction, qr } = model;
  return `<header class="compact-identity"><div class="compact-reference">${qr ? `<img class="certificate-qr" src="${escapeHtml(qr)}" alt="Certificate QR code">` : ''}
    <span dir="${direction}">${escapeHtml(certificateType)} <bdi dir="ltr">${escapeHtml(officialNumber && `#${officialNumber}`)}</bdi></span></div>
    <div class="continuation"><bdi>${escapeHtml(model.identities.project)}</bdi> · <bdi dir="ltr">${escapeHtml(model.issueDate)}</bdi>${badge(model)}</div>
    <strong><bdi dir="auto">${escapeHtml(issuer.name)}</bdi></strong></header>`;
}

function pageTemplate(id, title, table, model) {
  return `<template id="${id}"${id.startsWith('cover') ? ' data-summary-page' : ''}><article class="sheet${id.startsWith('cover') ? ' cover' : ''}">${fullIdentity(model)}${compactIdentity(model)}

    <main class="page-content">${title ? `<h1>${escapeHtml(title)}</h1>` : ''}${table || ''}</main>
    <footer><div><div dir="${model.direction}">${escapeHtml(model.labels.page)} <bdi dir="ltr" class="page-number"></bdi> ${escapeHtml(model.labels.of)} <bdi dir="ltr" class="page-total"></bdi></div>
      ${model.appVersion ? `<small>EasyCommercial ${escapeHtml(model.appVersion)}</small>` : ''}</div>
    <div class="footer-company"><div><bdi dir="ltr">${escapeHtml(model.issuer.website)}</bdi></div>
      <div><bdi dir="auto">${escapeHtml(model.issuer.shortName)}</bdi></div></div>
    <div class="footer-user" dir="ltr">${model.preparedBy ? `<div>By <bdi dir="auto">${escapeHtml(model.preparedBy)}</bdi></div>` : ''}
      ${model.preparedAt ? `<small>${escapeHtml(model.preparedAt)}</small>` : ''}</div></footer></article></template>`;
}

function signaturesBlock(model) {
  return `<aside class="signoff"><div class="stamp">${escapeHtml(model.labels.stamp)}</div>
    <div class="signatories" dir="${model.direction}" style="--signatures:${Math.max(1,model.signatures.length)}">${model.signatures.map(({ name, title }) => `<div class="signatory">
      <bdi dir="auto">${escapeHtml(name || title)}</bdi>${name && title ? `<small><bdi dir="auto">${escapeHtml(title)}</bdi></small>` : ''}</div>`).join('')}</div></aside>`;
}

function financeBlock(model) {
  const { financeRows, labels, currency } = model;
  if (!financeRows.length) return '';
  const showBasis = financeRows.some((row) => row.basis || row.basisValue != null);
  const valueColumns = ['previous', 'current', 'cumulative'];
  return `<section class="finance settlement-block" aria-label="${escapeHtml(labels.finance)}"><h2>${escapeHtml(labels.finance)} <span><bdi dir="ltr">${escapeHtml(currency)}</bdi></span></h2>
    ${model.historical && labels.recorded_basis ? `<div class="settlement-basis">${escapeHtml(labels.recorded_basis)}</div>` : ''}
    <table aria-label="${escapeHtml(labels.finance)}"><colgroup><col data-key="label" data-weight="${showBasis ? 29 : 43}" data-kind="text">
    ${showBasis ? '<col data-key="basis" data-weight="20" data-kind="text">' : ''}${valueColumns.map((key) => `<col data-key="${key}" data-weight="18" data-kind="money">`).join('')}</colgroup>
    <thead><tr><th>${escapeHtml(labels.item)}</th>${showBasis ? `<th scope="col" class="basis-cell">${escapeHtml(labels.basis)}</th>` : ''}${valueColumns.map((key) => `<th class="number">${escapeHtml(labels[key])}</th>`).join('')}</tr></thead>
    <tbody>${financeRows.map((row) => `<tr${row.emphasis ? ' class="payable"' : ''}><th scope="row">${row.rateText?`<bdi dir="ltr">${escapeHtml(row.rateText)}</bdi> <bdi dir="auto">${escapeHtml(row.title)}</bdi>`:escapeHtml(row.label)}</th>
      ${showBasis ? `<td class="basis-cell"><bdi class="basis-label" dir="auto">${escapeHtml(row.basis)}</bdi> ${amount(row.basisValue)}</td>` : ''}
      ${valueColumns.map((key) => `<td class="number" data-number="${key}">${amount(row[key])}</td>`).join('')}</tr>`).join('')}
    </tbody></table>${balanceBlock(model)}</section>`;
}

function retentionBlock(model){
  if(model.variant!=='internal'||!model.holds?.length)return '';
  const t=(ar,en)=>model.locale==='ar'?ar:en;
  return `<section class="finance"><h2>${t('الاستقطاعات المحتجزة — متابعة داخلية','Retentions — Internal follow-up')}</h2>
    <table><colgroup><col data-key="label" data-weight="40" data-kind="text"><col data-key="date" data-weight="25" data-kind="text"><col data-key="balance" data-weight="25" data-kind="money"></colgroup>
    <thead><tr><th>${t('الاستقطاع','Deduction')}</th><th>${t('تاريخ التحصيل','Collection date')}</th><th class="number">${t('المحتجز','Held')}</th></tr></thead>
    <tbody>${model.holds.map(hold=>`<tr><td>${escapeHtml(hold.label)}</td><td><bdi dir="ltr">${escapeHtml(hold.collection_date||'—')}</bdi></td><td class="number" data-number="balance">${amount(hold.balance)}</td></tr>`).join('')}</tbody></table></section>`;
}

function sourceTemplate(id, units) {
  return `<template id="${id}"><table><tbody>${units.join('')}</tbody></table></template>`;
}

function splitWideLine(line, columns, landscape) {
  const width = columns.reduce((sum, column) => sum + column.weight, 0);
  const fragments = [line];
  for (const column of columns.filter((entry) => entry.kind === 'text' && entry.key !== 'work_item')) {
    const value = Array.from(line[column.key] || '');
    const chunkSize = Math.min(column.key === 'note' ? 130 : 420,
      Math.max(55,Math.floor(2300 * column.weight / width * (landscape ? 1 : 0.78))));
    if (value.length <= chunkSize) continue;
    fragments[0] = { ...fragments[0] };
    for (let offset = 0, index = 0; offset < value.length; offset += chunkSize, index += 1) {
      fragments[index] ||= { work_item: line.work_item };
      fragments[index][column.key] = value.slice(offset, offset + chunkSize).join('');
    }
  }
  return fragments;
}

function bandAttributes(path) {
  return path.map(({kind}) => `data-band-${kind.replace('_','-')}="true"`).join(' ');
}

function detailRows(model) {
  const { columns, detailGroups, labels, moneyKeys, workTotals, landscape, showGroupSubtotals } = model;
  const bands = model.detailBands ?? detailGroups.flatMap(({name,lines,totals}) => {
    const path = name ? [{kind:'work_type',name}] : [];
    return [...(name ? [{kind:'group',path}] : []), ...lines.map((line) => ({kind:'line',line,path})),
      ...(name && showGroupSubtotals ? [{kind:'subtotal',path,totals}] : [])];
  });
  if (!bands.length) return [`<tr><td class="empty" colspan="${columns.length}">${escapeHtml(labels.no_lines)}</td></tr>`];
  return [...bands.flatMap(({kind,path,line,totals,shade},index) => {
    const attributes = `data-path="${escapeHtml(JSON.stringify(path))}" ${bandAttributes(path)}`;
    if (kind === 'group') return [`<tr class="group group-${path.at(-1).kind}" ${attributes} data-group-row="true" data-keep-next="true"><th scope="rowgroup" colspan="${columns.length}"><bdi dir="auto">${escapeHtml(path.at(-1).name)}</bdi></th></tr>`];
    if (kind === 'subtotal') return [subtotalRow(model.showDetailQuantities===false?{...totals,count:null,quantities:[]}:totals,columns,moneyKeys,subtotalLabelParts(model,path.at(-1)),attributes + (bands[index+1]?.kind === 'subtotal' ? ' data-keep-next="true"' : ''))];
    const fragments = splitWideLine(line,columns,landscape);
    return fragments.map((fragment,i) => `<tr ${attributes} data-shade="${shade||''}"${i === fragments.length-1 && bands[index+1]?.kind === 'subtotal' ? ' data-keep-next="true"' : ''}>${rowCells(fragment,columns)}</tr>`);
  }), subtotalRow(model.showDetailQuantities===false?{...workTotals,count:null,quantities:[]}:workTotals, columns, moneyKeys, labels.total)];
}

function buildCertificateHtml(model) {
  const { labels, locale, direction, coverRows, moneyKeys, workTotals, receiptColumns, landscape, paper } = model;
  // A shared area unit in the heading leaves more room for the opening description.
  const printColumns = cols=>cols.some(c=>c.key==='billed_quantity'&&(c.label===labels.chargeable||c.label===labels.area))
    ?cols.filter(c=>c.key!=='unit').map(c=>c.key==='billed_quantity'?{...c,label:c.label+(locale==='ar'?' (م²)':' (m²)')}:c):cols;
  const columns=printColumns(model.columns);
  const appendixColumns=model.appendix&&printColumns(model.appendix.columns);
  const coverTextColumns=model.coverTextColumns||[{key:'name',label:model.groupLabel||labels.work_type,weight:34,kind:'text'}];
  const summaryColumns = (textColumns) => [...textColumns,
    ...(model.showSummaryRate ? [{key:'rate',label:labels.rate,weight:14,kind:'money'}] : []),
    ...(model.showSummaryQuantities!==false&&workTotals.count != null ? [{key:'count',label:labels.count,weight:8,kind:'number'}] : []),
    ...(model.showSummaryQuantities!==false&&workTotals.quantities?.length ? [{key:'billed_quantity',label:labels.billed_quantity,weight:26,kind:'quantity'}] : []),
    ...(model.showSummaryProgress ? [{key:'cumulative_progress',label:labels.cumulative_progress,weight:14,kind:'percent',precision:model.percentagePrecision??2}] : []),
    ...moneyKeys.map((key) => ({ key, label: labels[key], weight: 18, kind: 'money' }))];
  const size = paper === 'Letter' ? [215.9, 279.4] : [210, 297];
  const [width, height] = model.pageSetup?[model.pageSetup.width,model.pageSetup.height]:landscape ? size.toReversed() : size;
  const margins=model.pageSetup?.margins||{top:8,right:13,bottom:9,left:13};
  const style = model.style || {};
  const summaries = (model.summarySections?.length ? model.summarySections : [
    {id:'cover',title:labels.cover,rows:coverRows,textColumns:coverTextColumns},
  ]).map(section => {
    const tableColumns = summaryColumns(section.textColumns);
    const rows = section.rows.map(row => `<tr>${rowCells(row,section.textColumns)}${rollupCells(row,tableColumns.slice(section.textColumns.length),moneyKeys)}</tr>`);
    if(section.rows.length!==1)rows.push(subtotalRow(workTotals,tableColumns,moneyKeys,labels.total));
    return {...section,tableColumns,rows};
  });
  const single=summaries.length===1&&summaries[0].rows.length===1&&summaries[0].tableColumns&&!model.showSummaryRate?coverRows[0]:null;
  const compactSummary=single?`<div class="single-summary"><bdi>${escapeHtml(single.name)}</bdi>
    ${model.showSummaryQuantities!==false&&single.count!=null?`<span>${labels.count} ${amount(single.count,'number')}</span>`:''}
    ${model.showSummaryQuantities!==false&&single.quantities?.length?quantityList(single.quantities,true):''}
    ${model.showSummaryProgress?`<span>${labels.cumulative_progress.replace(/\s*%$/,'')} ${amount(single.cumulative_progress,'percent',model.percentagePrecision)}</span>`:''}</div>`:'';
  const receiptRows = model.receipts.map((row,i) => `<tr${i===model.receipts.length-1?' data-keep-next="true"':''}>${rowCells(row, receiptColumns)}</tr>`);
  if(receiptRows.length) receiptRows.push(`<tr class="subtotal"><th colspan="${receiptColumns.length-1}">${labels.receipts_total}</th><td class="number" data-number="amount">${amount(model.receiptTotal)}</td></tr>`);
  return `<!doctype html><html lang="${locale}" dir="${direction}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">
    <title>${escapeHtml(model.officialNumber || model.watermark)}</title><style>
    @page { size: ${width}mm ${height}mm; margin: 0; }
    * { box-sizing: border-box; }
    :root { --brand:${style.companyNameColor || reportColors.text}; --line:${style.lineColor || '#265e68'};
      --heading:${style.headingFont || 'Arial,Tahoma,sans-serif'}; --heading-body:${style.bodyFont || 'Arial,Tahoma,sans-serif'};
      --body-font:Arial,Tahoma,sans-serif; --report-width:${width - margins.left - margins.right}mm;
      --building-band:${reportColors.building}; --unit-band:${reportColors.unit};
      --work-band:color-mix(in srgb,var(--building-band),var(--unit-band)); --opposite-x:-1px; }
    :root[dir="rtl"] { --opposite-x:1px; }
    html, body { margin: 0; padding: 0; background: white; color: ${reportColors.text}; }
    body { font: 10pt/1.36 var(--body-font); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .sheet { position: relative; isolation: isolate; width: ${width}mm; height: ${height - 0.6}mm; padding: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm; display: flex; flex-direction: column; }
    .sheet + .sheet { break-before: page; }
    header, h1, h2, th, td, footer { overflow-wrap: anywhere; }
    .issuer { display:flex; align-items:center; gap:3mm; border-block-end:1.4pt solid var(--line); padding-block-end:1.5mm; }
    .issuer img { width:16mm; height:12mm; object-fit:contain; }
    .issuer:has(.certificate-qr) { position:relative; min-height:19.5mm; padding-left:21mm; }
    .issuer img.certificate-qr { position:absolute; left:0; top:0; width:18mm; height:18mm; }
    .compact-identity img.certificate-qr { width:17mm; height:17mm; object-fit:contain; }
    .issuer strong, .compact-identity strong, h1, h2 { font-family:var(--heading); color:var(--brand); }
    .issuer strong { display:block; font-size:17pt; line-height:1.15; letter-spacing:-0.3pt; }
    .issuer-details { font-family:var(--heading-body); color:${reportColors.muted}; margin-block-start:.5mm; }
    .certificate-title,.position-head,.metrics,.bridge,.advances{display:flex;align-items:center;justify-content:space-between;gap:2mm}
    .certificate-title{font-size:14pt;color:var(--brand);margin-top:1mm}
    .status-badge{display:inline-block;font-size:8pt;font-weight:700;background:#fff4da;color:#875708;border-radius:1mm;padding:.65mm 2mm}
    .status-badge[data-approved="true"]{background:#e1f1e9;color:#245942}
    .continuation{font-size:9pt;text-align:center;min-width:0}
    .continuation .status-badge{display:block;width:fit-content;margin:1mm auto 0}
    .position{margin:1.7mm 0 1mm}
    .position-head{font-size:8.5pt;color:#40596e;margin-bottom:.8mm;flex-wrap:wrap}
    .position-head strong{font-size:10pt;color:var(--brand)}
    .metrics,.bridge{background:#f0f6f7;gap:0;align-items:stretch;flex-wrap:wrap}
    .metrics>div,.bridge>div{flex:1 1 30mm;padding:1.2mm 1.8mm;border-inline-start:1pt solid white;display:grid;align-content:center;gap:.3mm}
    .metrics span,.bridge span{font-size:8.5pt;color:#40596e}
    .metrics strong{font-size:10.5pt}
    .bridge{margin-top:1.4mm;border-block-start:1pt solid var(--line)}
    .bridge strong{font-size:11pt}
    .bridge>div{flex-basis:39mm}
    .bridge .final{background:#e0edf0;flex-grow:1.25}
    .bridge .final strong{font-size:13pt;color:#174656}
    .bridge .final span{font-weight:bold}
    .words{font-weight:bold;font-size:9pt;margin-top:.7mm;text-align:end}
    .advances{font-size:9pt;background:#f6f8f9;padding:1mm 2mm;flex-wrap:wrap}
    .schedule-notes{font-size:8.5pt;color:#40596e;margin-bottom:1mm}
    .full-identity,.compact-identity,footer{flex-shrink:0}
    .identities { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); grid-template-rows:auto auto;
      gap:1mm 4mm; margin-block:1.4mm; }
    .metadata-column { min-width:0; display:grid; grid-row:1 / -1; grid-template-rows:subgrid;
      grid-template-columns:fit-content(42%) minmax(0,1fr); }
    .metadata-column:has(dd)::before { content:""; grid-column:2 / 3; grid-row:1 / -1;
      justify-self:start; border-inline-start:.75pt solid #c7d8dc; pointer-events:none; }
    .metadata-list { min-width:0; display:grid; grid-template-columns:subgrid; grid-column:1 / -1; row-gap:.45mm;
      align-content:start; margin:0; line-height:1.24; }
    .identity-values { grid-row:1; }
    .identity-details { grid-row:2; }
    .metadata-list > div { display:grid; grid-template-columns:subgrid; grid-column:1 / -1; align-items:baseline; }
    .metadata-list dt { padding-inline-end:1.5mm; text-align:end; font-size:8pt; font-weight:700; color:var(--brand); }
    .metadata-list dd { min-width:0; padding-inline-start:1.5mm; margin:0; font-size:9pt; }
    .identity-details [data-field^="cumulative_"] dd { overflow-wrap:normal; font-variant-numeric:tabular-nums; }
    .certificate-notes { grid-template-columns:max-content minmax(0,1fr); margin-block-end:1.4mm; }
    .quantity-list { display:flex; flex-wrap:wrap; gap:0 .4em; }
    .quantity-entry, .quantity-pair { display:inline-flex; align-items:baseline; gap:.32em; white-space:nowrap; }
    .quantity-entry bdi { overflow-wrap:normal; }
    .quantity-total .quantity-list { justify-content:flex-end; column-gap:.65em; font-size:var(--value-size,9pt); }
    .compact-identity { direction:ltr; align-items:center; justify-content:space-between; gap:4mm; padding-block-end:1mm; border-block-end:1pt solid var(--line); }
    .compact-reference { display:flex; align-items:center; gap:3mm; font-family:var(--heading-body); }
    .compact-identity strong { font-size: 12pt; }
    .compact-identity, .continued .full-identity { display: none; }
    .continued .compact-identity { display: flex; }
    .page-content { min-height: 0; flex: 1; }
    .page-content.bottom-signoff { display:flex; flex-direction:column; padding-block-end:2px; }
    .page-content.bottom-signoff > * { flex-shrink:0; }
    .page-content.bottom-signoff > .signoff { margin-block-start:auto; }
    h1 { font-size: 12.5pt; margin: 2mm 0 1.4mm; }
    h2 { font-size: 11pt; margin: 2mm 0 1.4mm; }
    h2 span { font-size: 8pt; font-weight: 400; margin-inline-start: 2mm; color:${reportColors.muted}; }
    table { width: 100%; table-layout: fixed; border: 0; border-collapse: collapse; font-size: 9pt; }
    th, td { padding:.9mm 1.5mm; vertical-align:top; text-align:start; border:0; box-shadow:none; outline:0; }
    h1,h2,h3,thead th { word-break:normal;overflow-wrap:normal;hyphens:none; }
    thead th { background:${reportColors.header}; border-block-end:1px solid ${reportColors.headerLine}; color:${reportColors.text}; font-weight:700; font-size:8pt; overflow-wrap:normal; }
    table .number { font-variant-numeric: tabular-nums; text-align: end; }
    table td.number, .finance td bdi { white-space:nowrap; overflow-wrap:normal; font-size:var(--value-size,9pt); }
    tr.group th { background:${reportColors.group}; color:${reportColors.groupText}; font-size:9pt; }
    tr.group-unit th, .cover tr[data-band-unit]:not([data-band-work-type]) > :first-child { padding-inline-start:4mm; }
    tr.group-work_type[data-band-unit] th, .cover tr[data-band-work-type][data-band-unit] > :first-child { padding-inline-start:6mm; }
    tr[data-shade="shadeA"] { background:${reportColors.shadeA}; }
    tr[data-shade="shadeB"] { background:${reportColors.shadeB}; }
    .subtotal { color:#255363; font-weight:700; }
    .detail .subtotal:last-child, .cover .subtotal { background:${reportColors.subtotal}; }
    .empty { color:${reportColors.muted}; padding-block:4mm; text-align:center; }
    .finance, .payment-details { padding-block-start:1.5mm; }
    .settlement-block { break-inside:avoid; page-break-inside:avoid; }
    .finance tbody th { font-weight: 400; }
    .finance .basis-cell { text-align:start; }
    .finance .basis-label { white-space:normal; overflow-wrap:anywhere; font-size:inherit; }
    .settlement-basis { color:${reportColors.muted}; font-size:8pt; margin-block-end:1.3mm; }
    .finance .payable { background:${reportColors.header}; color:${reportColors.text}; font-weight:700; }
    .finance .payable th { font-weight: 700; }
    footer { direction:ltr; border-block-start:0.7pt solid #adc2c9; padding-block-start:1.5mm; margin-block-start:2mm; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4mm; color:${reportColors.muted}; font-size:8pt; }
    footer > div:first-child { text-align: left; }
    .footer-company { text-align: center; }
    .footer-user { text-align: right; }
    .signoff { direction:ltr; display:grid; grid-template-columns:24mm minmax(0,1fr); gap:7mm; align-items:end; padding-block-start:7mm; color:${reportColors.muted}; }
    .stamp { inline-size:24mm; block-size:24mm; border:0.6pt solid #adc2c9; border-radius:50%;
      padding:4mm 2.5mm 0; font-size:8pt; text-align:center; }
    .signatories { display:flex; flex-wrap:wrap; gap:6mm 4mm; align-items:start;justify-content:space-around; }
    .signatory { flex:0 1 auto; inline-size:max-content;max-inline-size:100%; min-width:0; padding-block-start:4mm;
      border-block-start:0.8pt solid #7895a5; text-align:center; font-size:8pt; overflow-wrap:anywhere; }
    .signatory:only-child { justify-self:end; }
    .signatories[dir="rtl"] .signatory:only-child { justify-self:start; }
    .signatory { text-align:center; }
    .signatory small { display:block;text-align:center;font-size:8pt; }
    .signatory{padding-block-start:1.5mm;font-size:9pt;font-weight:600}
    .signatory small{font-weight:400}
    .stamp{inline-size:17mm;block-size:17mm;padding:3mm 1mm 0}
    .signoff{padding-block-start:3mm;align-items:end}
    .signatories{padding-top:7mm}
    .finance td.number {font-size:min(9.7pt,calc(var(--value-size,9pt) * 1.08))}
    .finance tbody th{font-size:9.5pt}
    .finance th,.finance td,.payment-details th,.payment-details td{padding-block:.6mm}
    .finance h2,.payment-details h2{margin:1mm 0}
    .finance,.payment-details{padding-block-start:.6mm}
    .payment-details .subtotal{background:#edf4f5}
    .detail [data-number="actual_area"],.appendix [data-number="actual_area"]{color:#324e65}
    .single-summary{display:flex;align-items:center;gap:6mm;font-weight:600;font-size:9pt;padding:1mm 2mm;background:#f6f9fa}
    .cover .issuer:has(.certificate-qr){min-height:16mm}
    .cover .issuer img.certificate-qr{width:15mm;height:15mm}
    .cover .identities{grid-template-rows:auto;row-gap:0}
    .cover .metadata-list{line-height:1.18}
    .cover .metadata-list.identity-values{grid-row:1}
    .cover .position{margin-top:1.2mm}
    .cover .metrics>div{padding-block:.9mm}
    .cover thead th{line-height:1.18}
    .cover main>table th.number{font-size:8pt}
    .cover .bridge>div{padding-block:1mm}
    .cover .certificate-title{font-size:13pt;margin-top:.5mm}
    .cover main>table td,.cover main>table th{padding-block:.5mm}
    .detail .subtotal,.appendix .subtotal{background:#edf4f5}
    .detail main>table tbody td,.appendix main>table tbody td{line-height:1.34;padding-block:1.05mm}
    :is(.detail,.appendix,.cover) main>table :is(thead th,tbody td),.payment-details table :is(th,td){
      text-align:center;vertical-align:middle
    }
    :is(.detail,.appendix,.cover) main>table .quantity-list{justify-content:center}
    :is(.detail,.appendix,.cover) main>table thead th{line-height:1.32;padding-block:1.3mm}
    .column-unit{display:block;white-space:nowrap;font-weight:400}
    table[data-fitted] thead th{font-size:var(--label-size)}
    table[data-fitted] :is(th,td){padding-inline:var(--cell-gap)}
    table[data-fitted] td:not(.number){font-size:var(--body-size)}
    .compact-cover .metadata-list{row-gap:.25mm}
    .compact-cover .position-head{margin-bottom:.5mm}
    .compact-cover .finance th,.compact-cover .finance td{padding-block:.45mm}
    .compact-cover .signoff{padding-block-start:2mm}
    .compact-cover .stamp{inline-size:15mm;block-size:15mm}
    .compact-cover .signatories{padding-top:4.5mm}
    .compact-cover .signatory{line-height:1.18}
    .compact-cover .metadata-column:last-child .metadata-list{row-gap:.45mm}
    .cover main>table th.number{white-space:normal}
    .cover .payment-details h2{font-size:10pt;margin-block:.5mm}
    .cover main>table .quantity-entry{white-space:nowrap}
    .detail main>table :is(td,th),.appendix main>table :is(td,th){padding-inline:1mm}
    .cover main>h1{font-size:11pt;margin:1mm 0}
    .cover main>table :is(td,th){padding-block:.65mm}
    </style></head><body>
    ${summaries.map(section => pageTemplate(section.id,section.title,tableOpening(section.tableColumns),model)).join('')}
    ${pageTemplate('detail', model.schedule==='cumulative'||!model.schedule?labels.detail:labels.current_detail, scheduleNotes(model)+tableOpening(columns), model)}
    ${model.appendix?pageTemplate('appendix',labels.appendix,scheduleNotes(model)+tableOpening(appendixColumns),model)+sourceTemplate('appendix-rows',detailRows({...model,...model.appendix,columns:appendixColumns})):''}
    ${pageTemplate('receipts', '', '', model)}
    ${pageTemplate('settlement', '', '', model)}
    ${pageTemplate('retentions', '', '', model)}
    ${pageTemplate('signoff-page', '', '', model)}
    ${summaries.map(section => sourceTemplate(section.id+'-rows',section.rows)).join('')}${sourceTemplate('detail-rows', detailRows({...model,columns,workTotals:model.detailTotals||model.workTotals}))}
    <template id="single-summary">${compactSummary}</template>
    <template id="settlement-block">${financeBlock(model)}</template>
    <template id="retentions-block">${retentionBlock(model)}</template>
    <template id="receipts-block"><section class="payment-details"><h2>${escapeHtml(labels.receipts)}</h2>${tableOpening(receiptColumns,receiptRows.join(''))}</section></template>
    <template id="signatures-block">${signaturesBlock(model)}</template>
    </body></html>`;
}

// Runs inside Chromium, using the exact physical dimensions and fonts used for printing.
async function paginateCertificate({ measured, outputMode, hasReceipts }) {
  // Older Workers may supply prebuilt subtotal markup to the native renderer.
  // Clear that cell before measuring columns and paginating, preserving the column.
  for(const source of document.querySelectorAll('template[id$="-rows"]')){
    for(const rate of source.content.querySelectorAll('tr.subtotal [data-number="rate"]')){
      rate.closest('td')?.replaceChildren();
    }
  }
  const rootStyle = getComputedStyle(document.documentElement);
  const font = (key) => rootStyle.getPropertyValue(key).trim();
  await Promise.all([document.fonts.load(`9pt ${font('--body-font')}`, 'العربية English'),
    document.fonts.load(`bold 17pt ${font('--heading')}`, 'العربية English')]);
  await document.fonts.ready;
  const available = parseFloat(font('--report-width')) * 96 / 25.4;
  const context = document.createElement('canvas').getContext('2d');

  function fitColumns(table, contents) {
    const cols = [...table.querySelectorAll('col')];
    const wordWidths = new Map();
    const valueWidths = new Map();
    const headers = [...table.querySelectorAll('thead th')];
    context.font = `bold 8pt ${font('--body-font')}`;
    cols.forEach((col,index) => {
      const key = col.dataset.key;
      const longestWord = Math.max(0,...(headers[index]?.textContent ?? '').split(/\s+/).map((word) => context.measureText(word).width));
      wordWidths.set(key,Math.max(longestWord + (headers.length>10?10:14),col.dataset.kind === 'text' ? (key === 'description' ? 124 : 53) : 40));
    });
    context.font = `bold ${table.closest('.settlement-block')?9.7:9}pt ${font('--body-font')}`;
    for (const cell of contents.querySelectorAll('[data-number]')) {
      const key = cell.dataset.number;
      const width = context.measureText(cell.textContent).width;
      valueWidths.set(key,Math.max(width,valueWidths.get(key) || 0));
    }
    for (const cell of contents.querySelectorAll('[data-quantity-total]')) {
      const key = cell.dataset.quantityTotal;
      const unitsWidth = wordWidths.get(cell.dataset.quantityExtra) || 0;
      for (const pair of cell.querySelectorAll('.quantity-pair')) {
        const width = context.measureText([...pair.children].map((part) => part.textContent).join(' ')).width + 4;
        valueWidths.set(key,Math.max(width - unitsWidth,valueWidths.get(key) || 0));
      }
    }
    const numericGap=table.querySelector('col[data-key="description"]')?10:14;
    const baseWidth = (col, scale) => Math.max(wordWidths.get(col.dataset.key), (valueWidths.get(col.dataset.key) || 0) * scale + numericGap);
    const widthAt = (scale) => cols.reduce((sum,col) => sum + baseWidth(col,scale),0);
    let scale = 1;
    if (widthAt(1) > available) {
      let low = .82, high = 1;
      for (let i = 0; i < 12; i++) {
        const middle = (low + high) / 2;
        if (widthAt(middle) <= available) low = middle;
        else high = middle;
      }
      scale = low;
    }
    // Give one-line summary headings room before assigning the spare width to descriptions.
    if (table.querySelector('col[data-key="building"],col[data-key="name"]') && widthAt(1)+100<available) {
      context.font = `bold 8pt ${font('--body-font')}`;
      cols.forEach((col,i)=>{
        const key=col.dataset.key;
        if(key==='cumulative_progress')wordWidths.set(key,context.measureText(headers[i].textContent).width+16);
      });
    }
    const required = widthAt(scale);
    const extra = Math.max(0, available - required);
    const extraWeight = (col) => Number(col.dataset.weight) * (['text','quantity'].includes(col.dataset.kind) ? 1 : 0.18);
    const totalWeight = cols.reduce((sum,col) => sum + extraWeight(col),0);
    for (const col of cols) {
      col.style.width = `${(baseWidth(col,scale) + extra * extraWeight(col) / totalWeight) / Math.max(required,available) * 100}%`;
    }
    // When headings alone exceed the page, shrink the whole table together.
    // Keep a common column grid for all pages, including repeated headers.
    const fit = Math.min(1, available / required);
    if (fit < 1) {
      table.dataset.fitted = 'true';
      table.style.setProperty('--label-size', `${8 * fit}pt`);
      table.style.setProperty('--body-size', `${9 * fit}pt`);
      table.style.setProperty('--cell-gap', `${fit * .85}mm`);
    }
    table.style.setProperty('--value-size', `${9 * scale * fit}pt`);
  }
  const summaryIds = [...document.querySelectorAll('template[data-summary-page]')].map(template => template.id);
  const appendix=Boolean(document.getElementById('appendix'));
  for (const id of [...summaryIds,'detail',...(appendix?['appendix']:[])]) {
    fitColumns(document.getElementById(id).content.querySelector('table'),document.getElementById(`${id}-rows`).content);
  }
  for (const id of ['settlement','retentions','receipts']) {
    const table = document.getElementById(`${id}-block`).content.querySelector('table');
    if (table) fitColumns(table,table);
  }

  function makePage(id, continued) {
    const sheet = document.getElementById(id).content.firstElementChild.cloneNode(true);
    sheet.classList.add(id);
    if (continued) sheet.classList.add('continued');
    document.body.append(sheet);
    return sheet;
  }

  function fits(page) {
    window.fitReportSignatures?.(page);
    const content = page.querySelector('main');
    const last = content.lastElementChild;
    return !last || last.getBoundingClientRect().bottom <= content.getBoundingClientRect().bottom - 1;
  }

  function rowsFor(id) {
    const rows = [...document.getElementById(`${id}-rows`).content.querySelectorAll('tr')];
    const units = [];
    for (let index = 0; index < rows.length;) {
      const unit = [rows[index++]];
      while (index < rows.length && unit.at(-1).dataset.keepNext) unit.push(rows[index++]);
      units.push(unit);
    }
    return units;
  }

  function makeSignoff(placement) {
    const block = document.getElementById('signatures-block').content.firstElementChild.cloneNode(true);
    block.dataset.placement = placement;
    return block;
  }

  function appendSummarySignoff(pages) {
    const block = makeSignoff('opening');
    const lastPage = pages.at(-1);
    lastPage.querySelector('main').append(block);
    if (fits(lastPage)) return;
    const inline=document.getElementById('single-summary').content.firstElementChild;
    const content=lastPage.querySelector('main');
    if(inline&&lastPage.classList.contains('cover')&&pages.length===1) {
      lastPage.classList.add('compact-cover');
      content.querySelector(':scope > h1')?.remove();
      content.querySelector(':scope > table').replaceWith(inline.cloneNode(true));
      if(fits(lastPage))return;
    }
    // If receipts overflow with signatures, keep the last receipts and total with the signers.
    const receipts=content.querySelector('.payment-details');
    if(receipts) {
      const next=makePage('receipts',true);
      const tail=receipts.cloneNode(true);
      const source=receipts.querySelector('tbody'), target=tail.querySelector('tbody');
      target.replaceChildren();
      next.querySelector('main').append(tail,block);
      do {target.prepend(source.lastElementChild);}while(source.rows.length && (target.rows.length<2||!fits(lastPage)));
      if(fits(next)){
        if(!source.rows.length)receipts.remove();
        pages.push(next);
        return;
      }
      source.append(...target.rows);next.remove();
    }
    const page = makePage('signoff-page', true);
    pages.push(page);
    page.querySelector('main').append(block);
    if (!fits(page)) throw new Error('The certificate sign-off is too tall for the chosen paper');
  }

  function appendClosingSignoff(pages) {
    const block = makeSignoff('closing');
    let page = pages.at(-1);
    function place() {
      const content = page.querySelector('main');
      content.classList.add('bottom-signoff');
      content.append(block);
    }
    place();
    if (fits(page)) return;
    block.remove();
    page.querySelector('main').classList.remove('bottom-signoff');
    page = makePage('signoff-page', true);
    pages.push(page);
    place();
    if (!fits(page)) throw new Error('The certificate sign-off is too tall for the chosen paper');
  }

  function pagesFor(id, compactFirst = false, signDetails = false, reserveSignoff = true) {
    let page = makePage(id, compactFirst);
    const pages = [page];
    let table = page.querySelector('tbody');
    const units = rowsFor(id);
    if (signDetails && units.length > 1) {
      const total = units.pop();
      units.at(-1).push(...total);
    }
    const headers = new Map();
    for (const [index, unit] of units.entries()) {
      const rows = unit.map((row) => row.cloneNode(true));
      const signoff = signDetails && reserveSignoff && index === units.length - 1 ? makeSignoff('closing') : null;
      for (const row of rows) if (row.dataset.groupRow) headers.set(row.dataset.path,row);
      const hadRows = table.rows.length > 0;
      table.append(...rows);
      if (signoff) page.querySelector('main').append(signoff);
      if (!fits(page)) {
        rows.forEach((row) => row.remove());
        signoff?.remove();
        if (!hadRows) {
          if (!signoff || compactFirst || pages.length > 1) throw new Error('The certificate heading or a work line is too tall for the chosen paper');
          page.querySelector('main').replaceChildren();
          page.classList.remove(id);
        }
        page = makePage(id, true);
        pages.push(page);
        table = page.querySelector('tbody');
        const path = JSON.parse(rows[0].dataset.path || '[]');
        if (rows[0].dataset.groupRow) path.pop();
        for (let depth = 1; depth <= path.length; depth++) {
          const header = headers.get(JSON.stringify(path.slice(0,depth)));
          if (header) table.append(header.cloneNode(true));
        }
        table.append(...rows);
        if (signoff) page.querySelector('main').append(signoff);
        if (!fits(page)) throw new Error('A certificate work line is too tall for the chosen paper');
      }
    }
    return pages;
  }

  function appendTableSection(id, pages, keepTogether = false) {
    const source = document.getElementById(`${id}-block`).content.firstElementChild;
    const rows = source?.querySelectorAll('tbody tr');
    if (!rows?.length) return;
    if (keepTogether) {
      const block = source.cloneNode(true);
      let page = pages.at(-1);
      page.querySelector('main').append(block);
      if (fits(page)) return;
      block.remove();
      page = makePage(id,true);
      pages.push(page);
      page.querySelector('main').append(block);
      if (fits(page)) return;
      // A long contract history may contain many distinct rates and deductions.
      // Split only if the settlement cannot fit on a fresh page.
      block.remove();
    }
    const skeleton = source.cloneNode(true);
    skeleton.querySelector('tbody').replaceChildren();
    const closing = [...skeleton.querySelectorAll(':scope > .advances,:scope > .bridge,:scope > .words')];
    closing.forEach(node=>node.remove());
    function startSection(page) {
      const section = skeleton.cloneNode(true);
      page.querySelector('main').append(section);
      return section;
    }
    let page = pages.at(-1);
    let section = startSection(page);
    for (let index=0; index<rows.length; index++) {
      const unit=[rows[index].cloneNode(true)];
      if(rows[index].dataset.keepNext && rows[index+1])unit.push(rows[++index].cloneNode(true));
      const body = section.querySelector('tbody');
      const final = index === rows.length-1;
      body.append(...unit);
      if (final) section.append(...closing);
      if (fits(page)) continue;
      if (final) closing.forEach(node=>node.remove());
      unit.forEach(row=>row.remove());
      if (!body.rows.length) section.remove();
      page = makePage(id,true);
      pages.push(page);
      section = startSection(page);
      section.querySelector('tbody').append(...unit);
      if (final) section.append(...closing);
      if (!fits(page)) throw new Error('A certificate summary or payment row is too tall for the chosen paper');
    }
  }

  let hasCover = outputMode === 'summary_details' || outputMode === 'multi_summary';
  if (!hasCover && measured && outputMode !== 'detail_only') {
    const detailPages = pagesFor('detail');
    hasCover = detailPages.length > 1;
    detailPages.forEach((page) => page.remove());
  }
  const openingPages = hasCover ? summaryIds.flatMap(id => pagesFor(id)) : pagesFor('detail', false, true, false);
  appendTableSection('settlement', openingPages, true);
  appendTableSection('retentions', openingPages);
  if (hasReceipts) appendTableSection('receipts', openingPages);
  if (hasCover) {
    appendSummarySignoff(openingPages);
  } else appendClosingSignoff(openingPages);
  const pages = hasCover ? [...openingPages,...pagesFor('detail',true,true)] : openingPages;
  if(appendix) pages.push(...pagesFor('appendix',true,true));
  for (const [index, page] of pages.entries()) {
    page.querySelector('.page-number').textContent = String(index + 1);
    page.querySelector('.page-total').textContent = String(pages.length);
    document.body.append(page);
  }
  return { pageCount: pages.length, detailPages: pages.filter((page) => page.classList.contains('detail')||page.classList.contains('appendix')).length, hasCover };
}

module.exports = { buildCertificateHtml, paginateCertificate };
