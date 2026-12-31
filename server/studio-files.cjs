const { generatedTime, author } = require('./studio-footer.cjs');
const { PDFDocument, PDFName, PDFHexString } = require('pdf-lib');
const ExcelJS = require('exceljs');
async function pdf(result, files, bookmarks) {
  const doc = await PDFDocument.load(result.buffer, { updateMetadata: false });
  const links = [...result.bookmarks];
  for (const file of files) {
    const bytes = Buffer.from(file.data, 'base64');
    links.push({ title: file.name, index: doc.getPageCount() });
    if (file.mime === 'application/pdf') {
      const attachment = await PDFDocument.load(bytes);
      const pages = await doc.copyPages(attachment, attachment.getPageIndices());
      for (const page of pages) doc.addPage(page);
    } else {
      const image = await (file.mime === 'image/png' ? doc.embedPng(bytes) : doc.embedJpg(bytes));
      const { width: w, height: h } = doc.getPage(0).getSize(),
        page = doc.addPage([w, h]),
        size = image.scaleToFit(w - 40, h - 40);
      page.drawImage(image, { x: (w - size.width) / 2, y: (h - size.height) / 2, ...size });
    }
  }
  if (bookmarks && links.length) {
    const ctx = doc.context, parent = ctx.nextRef(), refs = links.map(() => ctx.nextRef());
    links.forEach(({ title, index }, i) =>
      ctx.assign(
        refs[i],
        ctx.obj({
          Title: PDFHexString.fromText(title),
          Parent: parent,
          ...(i ? { Prev: refs[i - 1] } : {}),
          ...(refs[i + 1] ? { Next: refs[i + 1] } : {}),
          Dest: [doc.getPage(index).ref, PDFName.of('Fit')],
        }),
      )
    );
    ctx.assign(parent, ctx.obj({ Type: 'Outlines', Count: links.length, First: refs[0], Last: refs.at(-1) }));
    doc.catalog.set(PDFName.of('Outlines'), parent);
  }
  return Buffer.from(await doc.save());
}
async function workbook(m, d, register) {
  const w = new ExcelJS.Workbook(), { c, columns, t, summary, value } = m;
  const name = register ? t('السجل', 'Register') : t('التقرير', 'Report');
  const s = w.addWorksheet(name, {
    views: [{ rightToLeft: !m.en, showGridLines: false, ...(register ? { state: 'frozen', ySplit: 1 } : {}) }],
    pageSetup: {
      orientation: c.landscape ? 'landscape' : 'portrait',
      paperSize: ({ A4: 9, A3: 8, A5: 11, Letter: 1, Legal: 5 })[c.paper],
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: c.margin / 25.4,
        right: c.margin / 25.4,
        top: c.margin / 25.4,
        bottom: c.margin / 25.4,
        header: .2,
        footer: .2,
      },
    },
  });
  const style = (r, bg, fg = '#252525', bold = false) => {
    r.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = {
        name: c.font === 'inherit' ? 'Arial' : c.font,
        size: c.size,
        bold,
        color: { argb: 'FF' + fg.slice(1) },
      };
      if (bg) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + bg.slice(1) } };
      cell.alignment = { vertical: 'middle', horizontal: m.en ? 'left' : 'right', wrapText: true };
    });
  };
  const currencyBelow = (sheet, index, bg, fg = '#252525') => {
    // Leave amounts numeric so totals and the register remain usable in Excel.
    const row = sheet.addRow([]);
    const cell = row.getCell(index);
    cell.value = 'EGP';
    cell.alignment = { vertical: 'middle', horizontal: m.en ? 'left' : 'right' };
    cell.font = { name: c.font === 'inherit' ? 'Arial' : c.font, bold: false,
      size: Math.max(7, Math.round(c.size * .76)), color: { argb: 'FF' + fg.slice(1) } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + bg.slice(1) } };
    row.height = cell.font.size + 4;
  };
  const band = (text, bg = c.subtotalBg, fg, bold = true) => {
    const r = s.addRow([text]);
    if (columns.length > 1) s.mergeCells(r.number, 1, r.number, columns.length);
    style(r, bg, fg, bold);
    r.height = 20 + 15 * Math.floor(String(text).length / 85);
    return r;
  };
  const letter = (k) => {
    const i = columns.findIndex((x) => x.key === k);
    return i < 0 ? '' : s.getColumn(i + 1).letter;
  };
  const fmt = (col) =>
    (col.kind === 'money' ? '#,##0' : '0') +
    (col.precision ? '.' + (col.kind === 'money' ? '0' : '#').repeat(col.precision) : '');
  columns.forEach((col, i) =>
    s.getColumn(i + 1).width = Math.max(12, col.width * 1.65, col.kind === 'money' ? 18 : 0)
  );
  if (!register) {
    const b = d.branding, logo = c.logo && /^data:image\/(png|jpeg);base64,/.exec(b.logoDataUri || '');
    const heading = band(
      [
        m.en ? b.companyNameEn : b.companyNameAr,
        m.title,
        d.operation_no || d.serial,
        c.revision ? 'R' + d.revision : '',
        d.entry_date,
      ].filter(Boolean).join('   ·   '),
      c.thead,
      c.ink,
    );
    if (logo) {
      heading.height = 54;
      heading.getCell(1).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      s.addImage(w.addImage({ base64: b.logoDataUri, extension: logo[1] }), {
        tl: { col: 0, row: 0 },
        ext: { width: 62, height: 55 },
      });
    }
    if (c.customer) band([d.party, d.project, d.building_unit].filter(Boolean).join(' · '), c.groupBg);
    if (c.summary) band(summary(m.totals, true));
  }
  if (c.page || c.reference || c.version || c.prepared || c.website || c.phone || c.email || c.timestamp) {
    const text = (items) => items.filter(Boolean).join(' · ').replaceAll('&', '&&').slice(0, 90);
    s.headerFooter.oddFooter = '&L' +
      text([
        c.website && d.branding.website,
        c.phone && d.branding.companyPhone,
        c.email && (c.contactEmail || d.email),
      ]) +
      (c.page ? '&C&P / &N' : '') + '&R' +
      text([
        c.reference && (d.operation_no || d.serial),
        c.version && d.version,
        c.prepared && author(d.prepared_by),
        c.timestamp && generatedTime(d.generated_at),
      ]);
  }
  const horizontal = (align) => align === 'center' ? 'center' : (align === 'start') === m.en ? 'left' : 'right';
  const header = s.addRow(columns.map((x) => x.heading));
  style(header, c.thead, c.ink, true);
  let headerLines = 2;
  columns.forEach((col, i) => {
    header.getCell(i + 1).alignment = { vertical: 'middle', horizontal: horizontal(col.headingAlign), wrapText: true };
    const width = Math.max(1, (s.getColumn(i + 1).width - (register ? 3 : 1)) * 10 / c.size);
    const lines = col.heading.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / width)), 0);
    headerLines = Math.max(headerLines, lines);
  });
  header.height = Math.max(34, Math.ceil(c.size * 1.4 * headerLines + 4));
  s.pageSetup.printTitlesRow = header.number + ':' + header.number;
  let lines = 0;
  for (const group of m.sections) {
    if (!register && group.label) band(group.label, c.groupBg);
    for (const item of group.items) {
      const row = s.addRow(columns.map((col) => value(item, col.key) ?? null));
      const n = row.number;
      lines++;
      style(row, c.striped && lines % 2 ? c.stripe : null);
      let height = 22;
      for (const [i, col] of columns.entries()) {
        const cell = row.getCell(i + 1);
        cell.alignment = {
          vertical: 'middle',
          wrapText: col.kind === 'text',
          horizontal: horizontal(col.align),
        };
        if (col.kind === 'text') {
          height = Math.max(
            height,
            16 *
              String(cell.value ?? '').split('\n').reduce(
                (a, l) => a + Math.max(1, Math.ceil(l.length / (s.getColumn(i + 1).width * .88))),
                0,
              ),
          );
          continue;
        }
        cell.numFmt = fmt(col);
        if (!register || cell.value == null) continue;
        const ref = (k) => letter(k) ? letter(k) + n : '',
          each = ref('width') && ref('height')
            ? ref('width') + '*' + ref('height') + '/' + (10000 * m.dim * m.dim)
            : '';
        let formula = '';
        if (col.key === 'each') formula = each;
        if (col.key === 'nominal' && ref('count') && (each || ref('each'))) {
          formula = (ref('each') || each) + '*' + ref('count');
        }
        if (col.key === 'chargeable' && ref('count') && (each || ref('each'))) {
          formula = 'MAX(' + (item.rule ? 1 : 0) + ',' + (ref('each') || each) + ')*' + ref('count');
        }
        if (col.key === 'length') formula = ref('qty');
        if (col.key === 'amount' && !item.fixed && ref('qty') && ref('rate')) {
          const fraction = (item.progress ?? 100) / 100;
          const product = Math.round(item.qty * item.rate * 100) / 100;
          const calculated = Math.round(product * fraction * 100) / 100;
          if ((fraction === 1 || ref('progress')) && Math.abs(calculated - item.amount) < 1e-7) {
            formula = 'ROUND(' + ref('qty') + '*' + ref('rate') + ',2)';
            if (item.progress != null && ref('progress')) {
              formula = 'ROUND(' + formula + '*' + ref('progress') + '/100,2)';
            }
          }
        }
        if (col.key === 'equivalent' && ref('amount') && ref('nominal')) {
          formula = 'IFERROR(' + ref('amount') + '/' + ref('nominal') + ',"")';
        }
        if (formula) cell.value = { formula, result: cell.value };
      }
      row.height = Math.min(height, 406);
    }
    if (!register && c.subtotals && group.label) {
      const text = summary(group.totals, c.groupAreas);
      const at = columns.findIndex((col) => col.key === 'amount');
      if (m.priced && c.total && at >= 0 && columns.length > 1) {
        const row = s.addRow(columns.map(() => null));
        const after = columns.length - at - 1;
        const first = at >= after ? 1 : at + 2, last = at >= after ? at : columns.length;
        if (last > first) s.mergeCells(row.number, first, row.number, last);
        row.getCell(first).value = text;
        const cell = row.getCell(at + 1);
        cell.value = group.totals.amount;
        cell.numFmt = '#,##0.00';
        style(row, c.subtotalBg, undefined, true);
        cell.alignment = { vertical: 'middle', horizontal: horizontal(columns[at].align) };
        row.height = 20 + 15 * Math.floor(text.length / 70);
        currencyBelow(s, at + 1, c.subtotalBg);
      } else {
        band([text, ...(m.priced && c.total ? [m.fmt(group.totals.amount, 2, true)] : [])].join('  ·  '));
      }
    }
  }
  if (register) {
    s.autoFilter = { from: { row: 1, column: 1 }, to: { row: lines + 1, column: columns.length } };
    if (c.total) {
      const totals = s.addRow(
        columns.map((col) =>
          ['nominal', 'chargeable', 'amount', 'length', 'count', 'qty'].includes(col.key) &&
            !(col.key === 'qty' && m.totals.units.length > 1)
            ? {
              formula: 'SUBTOTAL(109,' + letter(col.key) + '2:' + letter(col.key) + (lines + 1) + ')',
              result: m.rows.reduce((a, r) => a + (r[col.key] || 0), 0),
            }
            : col.key === 'description'
            ? t('الإجمالي الظاهر', 'Visible total')
            : null
        ),
      );
      style(totals, c.subtotalBg, undefined, true);
      columns.forEach((col, i) => {
        if (col.kind === 'text') return;
        totals.getCell(i + 1).numFmt = fmt(col);
        totals.getCell(i + 1).alignment = { vertical: 'middle', horizontal: horizontal(col.align) };
      });
    }
  } else if (c.total) band(summary(m.totals, true));
  if (register && c.total && letter('qty') && letter('unit')) {
    // Register quantities remain separated by commercial unit.
    const amounts = w.addWorksheet(t('الكميات', 'Quantities'), { views: [{ rightToLeft: !m.en }] });
    amounts.columns = [{ width: 18 }, { width: 25 }];
    const unitHeader = amounts.addRow([t('الوحدة', 'Unit'), t('إجمالي الكمية', 'Total quantity')]);
    style(unitHeader, c.thead, c.ink, true);
    unitHeader.eachCell((cell) => { cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
    const column = (k) => "'" + name + "'!$" + letter(k);
    const range = (k) => column(k) + '$2:$' + letter(k) + '$' + (lines + 1);
    for (const [label, n] of m.totals.units) {
      const r = amounts.addRow([label]);
      r.getCell(2).value = {
        formula: 'SUMIF(' + range('unit') + ',A' + r.number + ',' + range('qty') + ')',
        result: n,
      };
      r.getCell(2).numFmt = '#,##0.00####';
      r.getCell(1).alignment = { horizontal: 'center' };
      r.getCell(2).alignment = { horizontal: 'center' };
    }
  }
  if (c.total && m.figures.length) {
    const sheet = register
      ? w.addWorksheet(t('الملخص المحفوظ', 'Saved summary'), { views: [{ rightToLeft: !m.en }] })
      : s;
    if (register) {
      sheet.getColumn(1).width = 48;
      sheet.getColumn(2).width = 24;
    }
    for (const [label, amount] of m.figures) {
      const count = register ? 2 : Math.max(2, columns.length);
      const row = sheet.addRow([label, ...Array(count - 2).fill(null), amount]);
      if (count > 2) sheet.mergeCells(row.number, 1, row.number, count - 1);
      row.getCell(count).numFmt = '#,##0.00';
      row.height = 25;
      style(row, c.grandBg, c.grandText, true);
      row.getCell(count).alignment = { vertical: 'middle', horizontal: 'center' };
    }
    currencyBelow(sheet, register ? 2 : Math.max(2, columns.length), c.grandBg, c.grandText);
  }
  if (m.note) band(m.note, c.subtotalBg, undefined, false);
  if (c.specs) {
    for (const r of m.rows) if (m.specs(r)) band(r.ref + ' · ' + m.specs(r), c.stripe, undefined, false);
  }
  if (!register) {
    if (c.terms && m.priced) {
      for (const term of d.terms || []) {
        band(term.title, c.groupBg);
        for (const line of term.lines) band(line, '#FFFFFF', undefined, false);
      }
    }
    if (c.sign) {
      band(
        (d.signatures || []).map((p) => [p.name, p.title].filter(Boolean).join(' · ')).join('        ') ||
          t('التوقيع المعتمد', 'Authorized signatory'),
      ).height = 54;
    }
    if (c.stamp) band(t('ختم الشركة', 'Company stamp')).height = 60;
    if (c.accept) band(t('موافقة العميل', 'Customer acceptance')).height = 54;
  }
  w.calcProperties.fullCalcOnLoad = true;
  return Buffer.from(await w.xlsx.writeBuffer());
}
module.exports = { pdf, workbook };
