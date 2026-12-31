const assert = require('node:assert/strict');
const { build } = require('../server/studio-model.cjs');
const { html } = require('../server/studio-html.cjs');
const { paginate } = require('../server/studio-pagination.cjs');
const { workbook } = require('../server/studio-files.cjs');
const Excel = require('exceljs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function run() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1350, height: 900 } });
    for (const language of ['en', 'ar']) {
      const en = language === 'en';
      const data = {
        title: en ? 'Quotation' : 'عرض سعر', serial: '004458', project: en ? 'Example project' : 'مشروع تجريبي',
        party: en ? 'Example client' : 'عميل تجريبي', entry_date: '2026-12-15',
        branding: { companyNameEn: 'Example Architectural Designs', companyNameAr: 'شركة التصميمات المعمارية',
          bodyFontStack: 'Arial', headingFontStack: 'Georgia' },
        rows: [
          ['W01', 530, 145, 4, 34389.46, 137557.84], ['W02', 70, 80, 4, 4545.78, 18183.12],
          ['D01', 100, 220, 4, 11190.73, 44762.92],
        ].map(([tag, width_cm, height_cm, quantity, rate, gross_total], i) => ({
          tag, width_cm, height_cm, item_count: quantity, quantity, rate, gross_total, unit_code: 'count',
          building_unit: en ? 'PARCEL 1.03B Guard Rooms' : 'مباني الحراسة',
          description: en ? ['U-shaped aluminium fixed/sliding window with architrave and fittings',
            'Single-leaf aluminium window', 'Single-leaf hinged aluminium door'][i]
            : ['شباك ألومنيوم ثابت وجرار مع البرور والإكسسوارات', 'شباك ألومنيوم ضلفة واحدة', 'باب ألومنيوم مفصلي ضلفة واحدة'][i],
        })),
        totals: { gross_total: 200503.88, net_total: 200503.88 },
      };
      const keys = ['ref', 'description', 'width', 'height', 'each', 'qty', 'unit', 'rate', 'amount'];
      const config = { language, dimension: 'cm', landscape: true, paper: 'A4', size: 11,
        group: 'building', subtotals: true, sign: false, summary: false, total: true,
        columns: keys.map(key => ({ key, visibility: 'show', en: key === 'ref' ? 'Type' : '' })) };
      const model = build(data, config);
      assert.equal(model.columns.find(x => x.key === 'width').heading, en ? 'Width\n(cm)' : 'العرض\n(سم)');
      assert.ok(!model.columns.find(x => x.key === 'amount').heading.includes('EGP'));
      const extended = build(data, {...config, output: 'internal',
        columns: model.c.columns.map(x => ({ ...x, visibility: 'show' })) });
      for (const column of extended.columns) {
        const align = column.key === 'description' ? 'start' : 'center';
        assert.equal(column.headingAlign, align, column.key);
        assert.equal(column.align, align, column.key);
      }
      const extra = [...config.columns, {key: 'building', visibility: 'show'}];
      for (const order of [config.columns, [...config.columns].reverse(), extra]) {
        await page.setContent(html(build(data, { ...config, columns: order }), data));
        const pagination = await page.evaluate(paginate);
        assert.equal(pagination.pages, 1);
        const result = await page.evaluate(() => {
          const all = selector => [...document.querySelectorAll(selector)];
          const center = el => { const b = el.getBoundingClientRect(); return (b.left + b.right) / 2; };
          const amount = document.querySelector('[data-key=amount]');
          const subtotal = document.querySelector('tr.subtotal td.money');
          const stack = document.querySelector('.figures .amount-stack');
          const number = stack.querySelector('bdi');
          const edge = document.documentElement.lang === 'en' ? 'left' : 'right';
          const units = all('.amount-stack');
          const currency = units.length === 2 && units.every(wrap => {
            const digits = wrap.querySelector('bdi'), label = wrap.querySelector('small');
            const a = digits.getBoundingClientRect(), b = label.getBoundingClientRect();
            return Math.abs(a[edge] - b[edge]) < 1 && b.top >= a.bottom - 1 &&
              getComputedStyle(label).fontWeight === '400' &&
              parseFloat(getComputedStyle(label).fontSize) < parseFloat(getComputedStyle(digits).fontSize);
          });
          return {
            headers: all('th[scope=col]').every(el => getComputedStyle(el).textAlign ===
              (el.dataset.column === 'description' ? 'start' : 'center')),
            data: all('td[data-key]').every(el => {
              const style = getComputedStyle(el);
              if (el.dataset.key === 'description') return style.textAlign === 'start' &&
                style.direction === document.documentElement.dir;
              return style.textAlign === 'center' && Math.abs(center(el.querySelector('bdi')) - center(el)) < 1;
            }),
            subtotal: Math.abs(center(subtotal) - center(amount)) < 1,
            total: !!amount.nextElementSibling || Math.abs(center(number) - center(amount)) < 1,
            currency,
            fits: all('th,td,.figures').every(el => el.scrollWidth <= el.clientWidth + 1),
          };
        });
        assert.ok(Object.values(result).every(Boolean), JSON.stringify(result));
        if (process.env.AM_ALIGN_SAMPLE && order === config.columns) {
          const path = process.env.AM_ALIGN_SAMPLE + '-' + language;
          await page.locator('article').first().screenshot({path: path + '.png'});
          await page.pdf({path: path + '.pdf', preferCSSPageSize: true, printBackground: true});
        }
      }
      for (const register of [false, true]) {
        const book = new Excel.Workbook();
        await book.xlsx.load(await workbook(model, data, register));
        const sheet = book.worksheets[0], h = Number(sheet.pageSetup.printTitlesRow.split(':')[0].replace(/\D/g, ''));
        const header = sheet.getRow(h), row = sheet.getRow(h + (register ? 1 : 2));
        model.columns.forEach((col, idx) => {
          assert.equal(header.getCell(idx + 1).alignment.horizontal,
            col.key === 'description' ? (en ? 'left' : 'right') : 'center');
          assert.equal(header.getCell(idx + 1).value, col.heading);
          assert.equal(row.getCell(idx + 1).alignment.horizontal,
            col.key === 'description' ? (en ? 'left' : 'right') : 'center');
        });
        const summary = register ? book.worksheets.at(-1) : sheet;
        const n = register ? 2 : model.columns.length;
        const label = summary.getRow(summary.rowCount).getCell(n);
        assert.equal(label.value, 'EGP');
        assert.equal(label.alignment.horizontal, en ? 'left' : 'right');
        assert.ok(!label.font.bold && label.font.size < config.size);
        if (register) assert.equal(book.worksheets[1].getRow(2).getCell(1).alignment.horizontal, 'center');
        assert.equal(summary.getRow(summary.rowCount - 1).getCell(n).value, 200503.88);
      }
      console.log(language, 'headers, all cells, reordered subtotals, currency and both workbooks passed');
    }
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
