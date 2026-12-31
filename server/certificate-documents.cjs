const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const electron = require('electron');
const ExcelJS = require('exceljs');
const { buildCertificateDocument, documentFilename, reportColors, subtotalLabelParts } = require('./certificate-document-model.cjs');
const { buildCertificateHtml } = require('./certificate-document-html.cjs');

const execFileAsync = promisify(execFile);
const activeRenders = new WeakMap();
let renderer = Promise.resolve();
let queued = 0;

function documentError(status, message) {
  return Object.assign(new Error(message), { status });
}

function printHtml(model){
  if(model.paymentReport)return require('./certificate-studio/html.cjs').html(model);
  if(model.studio)return model.studioHtml;
  if(model.isoIpc)return require('./iso-ipc.cjs').html(model);
  return buildCertificateHtml(model);
}
async function renderCertificatePdf(model,database) {
  if (queued >= 16) throw documentError(503, 'The document renderer is busy. Try again shortly.');
  queued += 1;
  const render = database?.cloudPrint ? database.cloudPrint(printHtml(model),{
    payment:!!model.paymentReport,studio:model.studio,issued:!!model.issued,measured:!!model.measured,
    outputMode:model.outputMode||'auto',hasReceipts:!!model.receipts?.length,isoIpc:model.isoIpc===true,
  }) : renderer.then(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'easycommercial-certificate-'));
    try {
      const htmlPath = path.join(directory, 'document.html');
      const options = { payment:!!model.paymentReport, studio:model.studio, issued: model.issued, measured: model.measured, outputMode: model.outputMode, hasReceipts: model.receipts.length > 0,isoIpc:model.isoIpc===true };
      if(model.cloudPrint){
        const flags=model.printOptions||{};
        Object.assign(options,{cloudPrint:true,payment:!!flags.payment,issued:!!flags.issued,measured:!!flags.measured,outputMode:flags.outputMode,hasReceipts:!!flags.hasReceipts,isoIpc:!!flags.isoIpc});
      }
      await fs.writeFile(htmlPath,model.cloudPrint?model.studioHtml:printHtml(model),{mode:0o600});
      if (typeof electron === 'object' && electron.BrowserWindow) {
        const { printCertificate } = require('../electron/certificate-print.cjs');
        return await printCertificate(htmlPath, options);
      }
      const outputPath = path.join(directory, 'document.pdf');
      const optionsPath = path.join(directory, 'options.json');
      await fs.writeFile(optionsPath, JSON.stringify(options), { mode: 0o600 });
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const { stdout } = await execFileAsync(electron, [
        path.join(__dirname, '..', 'electron', 'certificate-print.cjs'), htmlPath, outputPath, optionsPath,
      ], { windowsHide: true, timeout: 60_000, env });
      const pagination = JSON.parse(stdout);
      return { ...pagination, buffer: await fs.readFile(outputPath) };
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
  if(!database?.cloudPrint)renderer = render.catch(() => {});
  try {
    const result=await render;
    if(!model.paymentReport?.files.length)return result;
    const {PDFDocument}=require('pdf-lib');
    const doc=await PDFDocument.load(result.buffer);
    for(const file of model.paymentReport.files){
      const source=await PDFDocument.load(Buffer.from(file.pdf,'base64'));
      for(const page of await doc.copyPages(source,source.getPageIndices()))doc.addPage(page);
    }
    return {...result,buffer:Buffer.from(await doc.save()),pageCount:doc.getPageCount()};
  } finally {
    queued -= 1;
  }
}

function color(value) {
  const hex = value.slice(1);
  return { argb:'FF' + (hex.length === 3 ? hex.split('').map((character) => character.repeat(2)).join('') : hex).toUpperCase() };
}

function addWorksheet(workbook, model, name, columns, rows) {
  const sheet = workbook.addWorksheet(name, { views: [{ rightToLeft:model.direction === 'rtl', showGridLines:false, state:'frozen', ySplit:1 }] });
  const fill = (value) => ({ type:'pattern', pattern:'solid', fgColor:color(value) });
  const border = model.direction === 'rtl' ? 'right' : 'left';
  const basisAlignment = {horizontal:border, readingOrder:model.direction};
  const formatters = {money:new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),
    value:new Intl.NumberFormat('en-US',{maximumFractionDigits:6})};
  sheet.columns = columns.map((column) => ({
    header: column.label,
    key: column.key,
    width: Math.max(column.weight + 4, Math.min(28, column.label.length + 2),
      ...rows.map((row) => column.kind !== 'text' && row[column.key] != null
        ? row.subtotal && column.key === 'billed_quantity' && row.quantities?.length
          ? Math.max(...row.quantities.map(({value,unit}) => value.length + unit.length + 5))
          : formatters[column.kind === 'money' ? 'money' : 'value'].format(row[column.key]).length + 4 : 0)),
    style: { alignment: { vertical:'middle', horizontal:'center', wrapText:column.kind === 'text', ...(column.key === 'basis' ? basisAlignment : {}) },
      ...(column.kind === 'money' ? { numFmt: '#,##0.00;[Red]-#,##0.00' } : {}),
      ...(column.kind === 'percent' ? { numFmt: '0'+((model.percentagePrecision??2)>0?'.'+'0'.repeat(model.percentagePrecision??2):'')+'"%"' } : {}),
    },
  }));
  sheet.getRow(1).height = 32;
  sheet.getRow(1).eachCell((cell,index) => {
    cell.font = { name:'Arial',bold:true,color:color(reportColors.text) };
    cell.fill = fill(reportColors.header);
    cell.border = {bottom:{style:'thin',color:color(reportColors.headerLine)}};
    cell.alignment = { wrapText:true, vertical:'middle', horizontal:'center' };
  });
  for (const row of rows) {
    const entry = sheet.addRow(row.groupName ? [row.groupName] : row);
    // Leave long or multiline labels on automatic height for Excel's wrap handling.
    const needsWrap = !row.groupName && columns.some((column, i) => column.kind === 'text' &&
      (String(row[column.key] ?? '').length > sheet.getColumn(i+1).width * .8 || /[\r\n]/.test(row[column.key])));
    if (!needsWrap) entry.height = row.groupName ? 20 : 23;
    if (row.subtotal && row.quantities?.length > 1) entry.height = 15 * row.quantities.length + 6;
    if (row.groupName) {
      sheet.mergeCells(entry.number,1,entry.number,columns.length);
      entry.getCell(1).alignment = {vertical:'middle',horizontal:border};
    }
    for (let index = 1; index <= columns.length; index++) {
      const cell = entry.getCell(index);
      cell.font = { name:'Arial',color:color(row.groupName ? reportColors.groupText : reportColors.text),bold:Boolean(row.groupName || row.subtotal) };
      if (row.shade) cell.fill = fill(reportColors[row.shade]);
      if (row.groupName || row.subtotal) cell.fill = fill(row.groupName ? reportColors.group : reportColors.subtotal);
      if (row.subtotal && ['description','billed_quantity'].includes(columns[index - 1].key))
        cell.alignment = {...cell.alignment,readingOrder:model.direction,wrapText:true};
    }

  }
  return sheet;
}

async function writeCertificateXlsx(model) {
  if(model.paymentReport)return require('./certificate-studio/workbook.cjs').write(model);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = model.issuer.name;
  workbook.title = model.officialNumber || model.watermark;
  const rtl = model.direction === 'rtl';
  const identity = workbook.addWorksheet(model.labels.certificate, { views: [{ rightToLeft:rtl,showGridLines:false }] });
  identity.columns = [{ width: 27 }, { width: 70 }];
  const heading = identity.addRow([model.issuer.name]);
  heading.font = {name:(model.style?.headingFont || 'Arial').split(',')[0].replace(/"/g,''),bold:true,color:color(model.style?.companyNameColor || reportColors.text)};
  if (model.issuer.alternate) identity.addRow([model.issuer.alternate]);
  if (model.watermark) identity.addRow([model.watermark]);
  for (const group of model.fieldGroups) for (const field of group) {
    const value = field.quantities?.length ? field.quantities.map(({value:number,unit}) =>
      `${rtl ? '\u2067' : '\u2066'}\u2066${number}\u2069 \u2068${unit}\u2069\u2069`).join(' + ') : field.value;
    identity.addRow([field.label,value]);
  }
  if(model.financialPosition) {
    const p=model.financialPosition;
    const addMetric=(name,value,kind)=>{
      const entry=identity.addRow([name,value]);
      entry.getCell(2).numFmt=kind==='percent'?'0'+(model.percentagePrecision?'.'+'0'.repeat(model.percentagePrecision):'')+'"%"':kind==='area'?'0.00 "m²"':'#,##0.00';
      entry.alignment={vertical:'middle',wrapText:true};
      entry.height=31;
    };
    identity.addRow([model.labels.position,model.labels.excluding]).font={bold:true};
    for(const metric of p.summary)addMetric(...metric);
    if(p.note)identity.addRow(['',p.note]).alignment={wrapText:true};
    if(p.collectedPercent!=null){
      addMetric(model.labels.collected,p.collectedPercent,'percent');
      addMetric(model.labels.outstanding,100-p.collectedPercent,'percent');
    }
    if(model.stages.length){
      identity.addRow([model.labels.stages]).font={bold:true};
      for(const [name,pct]of model.stages)addMetric(name,pct,'percent');
    }
    for(const metric of model.advancesInfo)addMetric(...metric);
    for(const row of model.bridge)addMetric(row.label,row.value);
    if(model.balanceWords)identity.addRow([model.currency,model.balanceWords]).alignment={wrapText:true};
    identity.getColumn(1).width=42;
    identity.eachRow(row=>{row.height=Math.max(26,row.height||0);});
  }
  if (model.preparedBy) identity.addRow([model.labels.prepared, model.preparedBy]);
  if (model.preparedAt) identity.addRow(['',model.preparedAt]);
  if (model.issuer.website) identity.addRow([model.issuer.website, model.issuer.shortName]);
  if (model.appVersion) identity.addRow([`EasyCommercial ${model.appVersion}`]);
  const type = { key: 'work_type', label: model.labels.work_type, weight: 18, kind: 'text' };
  const subtotal = (description,totals) => ({...totals,rate:null,...(model.showDetailQuantities===false?{count:null,quantities:[]}:{}),description,subtotal:true,
    billed_quantity:model.showDetailQuantities===false?null:totals.quantities?.map(({value,unit}) => `${value} ${unit}`).join('\n') || null});
  const detailRows = bands => bands?.map(({kind,path,line,totals,shade}) => {
    if (kind === 'group') return {groupName:path.at(-1).name};
    if (kind === 'subtotal') return subtotal(subtotalLabelParts(model,path.at(-1)).join(' '),totals);
    return {...line,shade};
  }) ?? model.detailGroups?.flatMap((group) => [
    ...group.lines,
    ...(model.showGroupSubtotals && group.name ? [subtotal(`${model.labels.subtotal} · ${group.name}`,group.totals)] : []),
  ]) ?? model.lines;
  const detailTitle=model.schedule&&model.schedule!=='cumulative'?model.labels.current_detail:model.labels.detail;
  addWorksheet(workbook, model, detailTitle, [type, ...model.columns], [...detailRows(model.detailBands),subtotal(model.labels.total,model.detailTotals||model.workTotals)]);
  if(model.appendix)addWorksheet(workbook,model,model.labels.appendix,[type,...model.appendix.columns],
    [...detailRows(model.appendix.detailBands),subtotal(model.labels.total,model.workTotals)]);
  const summaries = model.summarySections?.length ? model.summarySections : model.showSummaryRate || model.showSummaryProgress ?
    [{title:model.labels.cover,textColumns:model.coverTextColumns,rows:model.coverRows}] : [];
  for (const section of summaries) {
    const columns = [...section.textColumns,
      ...(model.showSummaryRate ? [{key:'rate',label:model.labels.rate,weight:14,kind:'money'}] : []),
      ...(model.showSummaryQuantities !== false && model.workTotals.count != null ? [{key:'count',label:model.labels.count,weight:8,kind:'number'}] : []),
      ...(model.showSummaryQuantities !== false && model.workTotals.quantities?.length ? [{key:'billed_quantity',label:model.labels.billed_quantity,weight:26,kind:'quantity'}] : []),
      ...(model.showSummaryProgress ? [{key:'cumulative_progress',label:model.labels.cumulative_progress,weight:14,kind:'percent'}] : []),
      ...model.moneyKeys.map(key => ({key,label:model.labels[key],weight:18,kind:'money'})),
    ];
    const rows = [...section.rows,{name:model.labels.total,...model.workTotals,rates:[],subtotal:true}].map(row => ({...row,
      rate:row.subtotal ? null : row.rates?.length===1 ? row.rates[0].rate : row.rates?.map(entry=>`${entry.rate} / ${entry.unit}`).join('\n'),
      billed_quantity:row.quantities?.map(({value,unit}) => `${value} ${unit}`).join('\n'),
    }));
    const sheet = addWorksheet(workbook,model,section.title,columns,rows);
    const quantityColumn = columns.findIndex(column => column.key === 'billed_quantity') + 1;
    if (quantityColumn) rows.forEach((row,index) => {
      sheet.getRow(index + 2).getCell(quantityColumn).alignment = {horizontal:'center',vertical:'middle',wrapText:true,readingOrder:model.direction};
      if (row.quantities?.length > 1) sheet.getRow(index + 2).height = 15 * row.quantities.length + 2;
    });
  }
  if (model.financeRows.length) addWorksheet(workbook, model, model.labels.finance, [
    { key: 'label', label: model.labels.finance, weight: 38, kind: 'text' },
    { key: 'basis', label: model.labels.basis, weight: 19, kind: 'text' },
    { key: 'basisValue', label: `${model.labels.basis} (${model.currency})`, weight: 16, kind: 'money' },
    { key: 'previous', label: `${model.labels.previous} (${model.currency})`, weight: 20, kind: 'money' },
    { key: 'current', label: `${model.labels.current} (${model.currency})`, weight: 20, kind: 'money' },
    { key: 'cumulative', label: `${model.labels.cumulative} (${model.currency})`, weight: 20, kind: 'money' },
  ], model.financeRows.map(row=>({...row,subtotal:row.subtotal||row.emphasis})));
  if (model.receipts.length) addWorksheet(workbook, model, model.labels.receipts, model.receiptColumns,
    model.receiptTotal==null?model.receipts:[...model.receipts,{subtotal:true,reference:model.labels.receipts_total,amount:model.receiptTotal}]);
  if(model.variant==='internal'&&model.holds?.length)addWorksheet(workbook,model,model.locale==='ar'?'المحتجزات':'Retentions',[
    {key:'label',label:model.locale==='ar'?'الاستقطاع':'Deduction',weight:30,kind:'text'},
    {key:'collection_date',label:model.locale==='ar'?'تاريخ التحصيل':'Collection date',weight:20,kind:'text'},
    {key:'balance',label:model.locale==='ar'?'المحتجز':'Held',weight:18,kind:'money'}],model.holds);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function initializeCertificateArtifacts(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS cert_pdf_artifacts (
      certificate_id INTEGER NOT NULL REFERENCES cert_revisions(id),
      variant TEXT NOT NULL CHECK(variant IN ('customer', 'internal')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'ready', 'failed')),
      template_version INTEGER NOT NULL,
      document_json TEXT NOT NULL,
      pdf BLOB,
      checksum TEXT,
      pagination_json TEXT,
      failure TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(certificate_id, variant)
    );
    CREATE INDEX IF NOT EXISTS idx_certificate_pdf_status ON cert_pdf_artifacts(status, certificate_id);
  `);
}

function enqueueCertificateRender(database, certificateId, frozenInput) {
  if(frozenInput.project_id) frozenInput=require('./certificate-report-context.cjs').reportContext(database,frozenInput);
  const variants = frozenInput.receipts?.length||frozenInput.totals?.holds?.some(hold=>hold.balance>0) ? ['customer', 'internal'] : ['customer'];
  for (const variant of variants) {
    const model = buildCertificateDocument(frozenInput, { variant });
    database.run(`INSERT OR IGNORE INTO cert_pdf_artifacts(certificate_id, variant, template_version, document_json)
      VALUES (?,?,?,?)`, [certificateId, variant, model.modelVersion, JSON.stringify(model)]);
  }
}

function processCertificateRender(database, certificateId) {
  let pending = activeRenders.get(database);
  if (!pending) {
    pending = new Map();
    activeRenders.set(database, pending);
  }
  if (pending.has(certificateId)) return pending.get(certificateId);

  const task = (async () => {
    const jobs = database.all(`SELECT variant, document_json FROM cert_pdf_artifacts
      WHERE certificate_id = ? AND status = 'pending' ORDER BY variant`, [certificateId]);
    for (const job of jobs) {
      if (!database.db) return;
      if (!database.get("SELECT 1 FROM cert_pdf_artifacts WHERE certificate_id=? AND variant=? AND status='pending'",[certificateId,job.variant])) continue;
      let buffer = null;
      let pagination = null;
      let failure = null;
      try {
        const { buffer: pdf, ...meta } = await renderCertificatePdf(JSON.parse(job.document_json),database);
        buffer = pdf;
        pagination = JSON.stringify(meta);
      } catch (error) {
        failure = String(error.message || error).slice(0, 1200);
        console.error('Certificate PDF render failed', certificateId, job.variant, failure);
      }
      const checksum = buffer && createHash('sha256').update(buffer).digest('hex');
      const status = buffer ? 'ready' : 'failed';
      if (!database.db) return;
      database.transaction(() => {
        const changed = database.run(`UPDATE cert_pdf_artifacts SET status = ?, pdf = ?, checksum = ?, pagination_json = ?, failure = ?,
          updated_at = CURRENT_TIMESTAMP WHERE certificate_id = ? AND variant = ? AND status = 'pending' AND document_json = ?`,
        [status, buffer, checksum, pagination, failure, certificateId, job.variant,job.document_json]);
        if (job.variant === 'customer' && changed.modified) database.run('UPDATE cert_revisions SET pdf_status = ? WHERE id = ?', [status, certificateId]);
      });
    }
  })().catch((error) => {
    console.error('Could not persist certificate PDF render state', certificateId, error);
  }).finally(() => {pending.delete(certificateId);if(database.db&&database.get("SELECT 1 FROM cert_pdf_artifacts WHERE certificate_id=? AND status='pending'",[certificateId]))void processCertificateRender(database,certificateId);});
  database.keepAlive?.(task);
  pending.set(certificateId, task);
  return task;
}

async function resumeCertificateRenders(database) {
  const jobs = database.all(`SELECT DISTINCT certificate_id FROM cert_pdf_artifacts WHERE status = 'pending' ORDER BY certificate_id`);
  for (const row of jobs) await processCertificateRender(database, row.certificate_id);
}

function getArtifact(database, certificateId, variant, includePdf) {
  const fields = `status, document_json, pagination_json, checksum${includePdf ? ', pdf' : ''}`;
  return database.get(`SELECT ${fields} FROM cert_pdf_artifacts WHERE certificate_id = ? AND variant = ?`, [certificateId, variant])
    || (variant === 'internal' ? database.get(`SELECT ${fields} FROM cert_pdf_artifacts WHERE certificate_id = ? AND variant = 'customer'`, [certificateId]) : null);
}

function setPagination(res, { pageCount, detailPages, hasCover }) {
  res.set({ 'X-Certificate-Page-Count': String(pageCount), 'X-Certificate-Detail-Pages': String(detailPages), 'X-Certificate-Has-Cover': hasCover ? '1' : '0' });
}

function sendDocument(res, data, model, extension, disposition) {
  const filename = documentFilename(model, extension);
  const safeFallback = `Certificate.${extension}`;
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  res.set({
    'Content-Type': extension === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `${disposition}; filename="${safeFallback}"; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }).send(Buffer.from(data));
}

function registerCertificateDocumentRoutes(router, { database, authorize, documentFor, getCertificate }) {
  const previews = new Map();

  function access(req, capability, projectId) {
    if (authorize(req, capability, projectId) === false) throw documentError(403, 'Certificate access is required');
  }

  function input(req, capability = 'export') {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw documentError(404, 'Certificate was not found');
    const row = getCertificate(id);
    if (!row) throw documentError(404, 'Certificate was not found');
    access(req, 'view', row.project_id);
    access(req, capability, row.project_id);
    const variant = req.query.variant === 'internal' ? 'internal' : 'customer';
    if (variant === 'internal' || req.query.receipts === '1' || req.query.collections_through)
      access(req, 'view_collections', row.project_id);
    return { row, variant };
  }

  function route(handler) {
    return async (req, res, next) => {
      try {
        await handler(req, res);
      } catch (error) {
        const status = error.status || error.statusCode;
        if (status >= 400 && status < 600) return res.status(status).json({ error: error.message });
        return next(error);
      }
    };
  }

  function recheck(req, snapshot) {
    const { row } = input(req);
    if (snapshot.version !== row.version || snapshot.status !== row.status) {
      throw documentError(409, 'The certificate changed while preparing its output. Refresh and try again.');
    }
  }

  async function draftPdf(req, row, variant) {
    const draft = await documentFor(req, row);
    const key = createHash('sha256').update(JSON.stringify([draft, variant,require("./report-page-setup.cjs").current()])).digest('hex');
    if (!previews.has(key)) {
      const model = {...buildCertificateDocument(draft, { variant }),pageSetup:require("./report-page-setup.cjs").current()};
      require("./report-page-setup.cjs").publish(model.paymentReport?.pageSetup||model.pageSetup||require("./report-page-setup.cjs").normalize({paper:model.paper,orientation:model.landscape?"landscape":"portrait",margins:{top:8,right:13,bottom:9,left:13}}));
      const promise = renderCertificatePdf(model,database).then((rendered) => ({ ...rendered, model }))
        .finally(() => previews.delete(key));
      previews.set(key, promise);
    }
    return previews.get(key);
  }

  function pdf(disposition) {
    return route(async (req, res) => {
      const { row, variant } = input(req);
      if (row.status === 'issued' && req.query.fresh !== '1') {
        const artifact = getArtifact(database, row.id, variant, true);
        if (!artifact) throw documentError(404, 'No archived PDF for this certificate.');
        if (!artifact || artifact.status !== 'ready' || !artifact.pdf) {
          const failed = artifact?.status === 'failed';
          throw documentError(failed ? 409 : 425, failed ? 'Certificate PDF failed. An issuer can retry rendering.' : 'Certificate PDF is still processing.');
        }
        setPagination(res, JSON.parse(artifact.pagination_json));
        return sendDocument(res, await require('./report-page-setup.cjs').fitPdf(artifact.pdf), JSON.parse(artifact.document_json), 'pdf', disposition);
      }
      if(database.cloudRuntime&&(!database.cloudPrint||req.get('x-report-native')==='1')){
        const model={...buildCertificateDocument(await documentFor(req,row),{variant}),pageSetup:require('./report-page-setup.cjs').current()};
        recheck(req,row);
        return res.attachment(documentFilename(model,'pdf')).type('application/vnd.easycommercial.print+json').send(JSON.stringify({
          type:'certificate',html:printHtml(model),files:model.paymentReport?.files,
          options:{payment:!!model.paymentReport,issued:model.issued,measured:model.measured,outputMode:model.outputMode,hasReceipts:model.receipts.length>0,isoIpc:model.isoIpc===true}
        }));
      }
      const { buffer, model, ...pagination } = await draftPdf(req, row, variant);
      recheck(req, row);
      setPagination(res, pagination);
      return sendDocument(res, buffer, model, 'pdf', disposition);
    });
  }

  router.get('/:id/preview', pdf('inline'));
  router.get('/:id/pdf', pdf('attachment'));
  router.post('/:id/preview',pdf('inline'));
  router.post('/:id/pdf',pdf('attachment'));
  const spreadsheet=route(async (req, res) => {
    const { row, variant } = input(req);
    const artifact = row.status === 'issued' && req.query.fresh !== '1' ? getArtifact(database, row.id, variant, false) : null;
    const model = artifact ? JSON.parse(artifact.document_json) : buildCertificateDocument(await documentFor(req, row), { variant });
    const buffer = await writeCertificateXlsx(model);
    recheck(req, row);
    return sendDocument(res, buffer, model, 'xlsx', 'attachment');
  });
  router.get('/:id/xlsx',spreadsheet);
  router.post('/:id/xlsx',spreadsheet);
  router.post('/:id/render', route(async (req, res) => {
    const { row, variant } = input(req, 'issue');
    if (row.status !== 'issued') throw documentError(409, 'Only issued certificates have an archival render.');
    database.transaction(() => {
      const changed = database.run(`UPDATE cert_pdf_artifacts SET status = 'pending', failure = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE certificate_id = ? AND variant = ? AND status = 'failed'`, [row.id, variant]);
      if (variant === 'customer' && changed.modified) database.run("UPDATE cert_revisions SET pdf_status = 'pending' WHERE id = ?", [row.id]);
    });
    await processCertificateRender(database, row.id);
    input(req, 'issue');
    const artifact = getArtifact(database, row.id, variant, false);
    if (!artifact || artifact.status !== 'ready') throw documentError(409, 'Could not render the PDF. The issued certificate remains available.');
    res.json({ status: 'ready', ...JSON.parse(artifact.pagination_json) });
  }));
}

module.exports = {
  buildCertificateDocument, renderCertificatePdf, writeCertificateXlsx, documentFilename,
  initializeCertificateArtifacts, enqueueCertificateRender, processCertificateRender, resumeCertificateRenders,
  registerCertificateDocumentRoutes,
};
