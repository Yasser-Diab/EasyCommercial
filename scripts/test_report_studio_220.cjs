const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  Excel = require('exceljs'),
  { PDFDocument, PDFName } = require('pdf-lib');
module.exports = async function ({ api, db, origin, user }) {
  const { build } = require('../server/studio-model.cjs');
  const samples = {
    title: 'Offer',
    rows: [
      {
        description: 'A',
        unit_code: 'count',
        item_count: 10,
        width_cm: 56,
        height_cm: 82.5,
        quantity: 10,
        rate: 12,
        gross_total: 120,
      },
      {
        description: 'A',
        unit_code: 'count',
        item_count: 10,
        width_cm: 56,
        height_cm: 82.5,
        quantity: 10,
        rate: 12,
        gross_total: 120,
      },
      {
        description: 'B',
        unit_code: 'sqm',
        measurement_mode: 'engineering',
        item_count: 1,
        width_cm: 56,
        height_cm: 82.5,
        quantity: .46,
        rate: 12,
        gross_total: 5.52,
      },
      { description: 'C', unit_code: 'count', quantity: 4, rate: 1, gross_total: 4 },
      {
        description: 'H',
        unit_code: 'count',
        category: 'accessory',
        width_cm: 30,
        height_cm: 40,
        quantity: 1,
        rate: 1,
        gross_total: 1,
      },
    ],
    totals: { gross_total: 250.52, net_total: 250.52 },
  };
  const beforeModel = JSON.stringify(samples),
    model = build(samples, { nominal: true, chargeable: true, consolidate: true, language: 'en' });
  assert.equal(model.totals.nominal.toFixed(3), '9.702');
  assert.equal(model.totals.chargeable.toFixed(3), '20.462');
  assert.equal(model.sections[0].items.length, 4);
  assert.equal(model.sections[0].items[0].qty, 20);
  assert.equal(model.totals.missing, 1);
  assert.equal(JSON.stringify(samples), beforeModel);
  const dir = 'tmp/studio220/';
  fs.mkdirSync(dir, { recursive: true });
  const seed = async (type, n) => {
    const rows = Array.from({ length: n }, (_, i) => ({
      client_row_id: type + ':row:' + i,
      data: {
        document_type: type === 'offer' ? 'price_offer' : type,
        document_status: 'draft',
        party_role: 'customer',
        party_category: 'unselected',
        customer_name: 'Studio customer',
        base_party_name: 'Studio customer',
        entry_date: '2026-12-13',
        project: 'Garden Court',
        building_unit: i < 32 ? 'North' : 'South',
        floor_apartment: '03 / Room ' + (i % 3 + 1),
        work_type: 'Aluminium',
        description: 'W' + String(i + 1).padStart(2, '0') + '\n' +
          (i % 2
            ? 'شباك جرار ضلفتين مع ثابت علوي'
            : 'Supply and fit a two-leaf sliding window with upper fixed panel'),
        profile_spec: 'Sonata 45',
        glass_spec: '6 mm',
        unit_code: ['count', 'sqm', 'lm'][i % 3],
        width_cm: i < 1 ? 56 : 145,
        height_cm: i % 3 === 2 ? null : i < 1 ? 82.5 : 165,
        item_count: i ? 2 : 10,
        completion_ratio: type === 'invoice' && i === 0 ? .5 : 1,
        rate: 7876.54,
        vat_enabled: true,
      },
    }));
    const result = await api('/entries/batch', 'POST', { rows });
    return result.rows[0].document_id;
  };
  async function binary(action, input, status = 200) {
    const r = await fetch(origin + '/api/report-studio/' + action, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + user.certificate_session, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (r.status !== status) throw Error(action + ' ' + r.status + ' ' + (await r.text()).slice(0, 300));
    return Buffer.from(await r.arrayBuffer());
  }
  for (const type of ['offer', 'invoice']) {
    const id = await seed(type, type === 'offer' ? 52 : 6), payload = { type, document_id: id };
    console.log('studio seed', db.get('SELECT id,document_type FROM documents WHERE id=?', [id]));
    const before = db.all('SELECT * FROM work_items WHERE document_id=?', [id]);
    const settings = await api('/report-studio/settings', 'POST', payload);
    if (type === 'offer') {
      for (
        const [scope, overrides] of [['company', { margin: 14 }], ['type', { margin: 14, density: 'compact' }], [
          'project',
          { margin: 14, density: 'compact', paper: 'A3' },
        ]]
      ) {
        await api('/report-studio/preset', 'POST', {
          ...payload,
          scope,
          asDefault: true,
          config: { ...settings.defaults, ...overrides },
        });
      }
      const current = await api('/report-studio/preset', 'POST', {
        ...payload,
        scope: 'company',
        version: 1,
        asDefault: true,
        config: { ...settings.defaults, margin: 15 },
      });
      assert.equal(current.defaults.margin, 15);
      assert.equal(current.defaults.density, 'compact');
      assert.equal(current.defaults.paper, 'A3');
      for (const scope of ['project', 'type', 'company']) {
        await api('/report-studio/preset', 'POST', {
          ...payload,
          scope,
          asDefault: true,
          remove: true,
          version: scope === 'company' ? 2 : 1,
        });
      }
    }
    const config = {
      ...settings.defaults,
      language: type === 'offer' ? 'en' : 'ar',
      terms: true,
      nominal: true,
      chargeable: true,
      groupAreas: true,
      revision: true,
      group: 'building',
    };
    await api('/report-studio/preset', 'POST', { ...payload, scope: 'personal', name: 'Site', config });
    await api('/report-studio/preset', 'POST', { ...payload, scope: 'personal', name: 'Site', config }, 409);
    const preview = await api('/report-studio/preview', 'POST', { ...payload, config });
    assert.equal(preview.lines, before.length);
    const legacy = await api('/documents/' + type + '?document_id=' + id);
    assert.equal(legacy.totals.net_total, preview.amount);
    const data = { ...payload, config, stamp: preview.stamp, revision: preview.revision };
    const html = (await binary('html', data)).toString();
    assert.ok(html.includes('W01') && html.includes('W02') && !html.includes('<script'));
    if(type==='offer'){
      const wording=/inclusive of|exclusive of|VAT and Exclusions|__VAT_LINE__|شاملة ضريبة|ضريبة القيمة المضافة والاستثناءات/i;
      for(const language of ['en','ar']){
        const saved=await api('/documents/offer?exact_id=1&document_id='+id+'&report_language='+language);
        assert.ok(saved.totals.vat_amount>0);
        assert.ok(saved.tax_breakdown.find(row=>row.key==='vat_amount')?.amount>0);
        assert.equal(saved.totals.net_total,preview.amount);
        const terms=JSON.stringify(saved.terms);
        assert.doesNotMatch(terms,wording);
        assert.match(terms,language==='en'?/Scaffolding/:/السقالات/);
        const localized=await api('/report-studio/preview','POST',{...payload,config:{...config,language}});
        assert.doesNotMatch(localized.html,wording);
        assert.match(localized.html,language==='en'?/Scaffolding/:/السقالات/);
      }
      assert.doesNotMatch(html,wording);
      const standardPdf=await api('/documents/offer/pdf?document_id='+id+'&exact_id=1&report_language=en');
      assert.ok(Buffer.isBuffer(standardPdf));
      fs.writeFileSync(dir+'standard-offer.pdf',standardPdf);
      const standard=await fetch(origin+'/api/documents/offer/xlsx?document_id='+id+'&exact_id=1&report_language=en',{headers:{Authorization:'Bearer '+user.certificate_session}});
      assert.ok(standard.ok);
      for(const bytes of [await binary('xlsx',data),await standard.arrayBuffer()]){
        const excel=new Excel.Workbook();
        await excel.xlsx.load(bytes);
        const content=excel.worksheets.map(sheet=>sheet.getSheetValues().flat().join(' ')).join(' ');
        assert.match(content,/Scaffolding/);
        assert.doesNotMatch(content,wording);
      }
      console.log('Charged VAT retained in totals and omitted from EN/AR quotation terms, standard and Studio Excel passed');
    }
    fs.writeFileSync(dir + type + '.html', html);
    const pdf = await binary('pdf', { ...data, issue: true });
    const doc = await PDFDocument.load(pdf);
    assert.ok(doc.catalog.get(PDFName.of('Outlines')));
    assert.equal(doc.getPageCount(), (html.match(/<article>/g) || []).length);
    fs.writeFileSync(dir + type + '.pdf', pdf);
    assert.deepEqual(await binary('download', { ...payload, revision: data.revision }), pdf);
    await binary('pdf', { ...data, issue: true }, 409);
    const sheet = new Excel.Workbook();
    await sheet.xlsx.load(
      await binary('xlsx', {
        ...data,
        config: {
          ...config,
          revision: false,
          columns: [{ key: 'each', visibility: 'show' }, { key: 'chargeable', visibility: 'show' }],
        },
        register: true,
      }),
    );
    assert.ok(sheet.worksheets[0].autoFilter);
    assert.equal(sheet.worksheets[0].getCell('A2').result, .462);
    assert.equal(sheet.worksheets[0].getCell('B2').result, 10);
    if (type === 'invoice') {
      const actual = sheet.worksheets[0].getRow(2);
      assert.ok(preview.columns.includes('progress'));
      assert.ok(actual.values.some((v) => v?.formula?.includes('/100,2)') && v.result === 39382.7));
    }
    const safe = {
      ...data,
      config: {
        ...config,
        output: 'technical',
        revision: false,
        columns: [{ key: 'amount', visibility: 'show' }, { key: 'rate', visibility: 'show' }],
      },
    };
    const check = await api('/report-studio/preview', 'POST', safe);
    assert.equal(check.amount, null);
    assert.ok(!check.columns.includes('amount') && !check.columns.includes('rate'));
    assert.ok(!check.html.includes('7,876.54'));
    const unpriced = new Excel.Workbook();
    await unpriced.xlsx.load(await binary('xlsx', safe));
    assert.ok(!JSON.stringify(unpriced.worksheets[0].model).includes('7876.54'));
    if (type === 'invoice') {
      const added = await binary('pdf', {
        ...safe,
        attachments: [{ name: 'Drawings', mime: 'application/pdf', data: pdf.toString('base64') }],
        reviewed: true,
      });
      assert.ok((await PDFDocument.load(added)).getPageCount() > doc.getPageCount());
    }
    if (type === 'invoice') {
      const long = 'A uniquely long description ' + ('نص طويل للاختبار • '.repeat(590)) + 'END OF DESCRIPTION';
      db.run('UPDATE work_items SET description=? WHERE id=?', [long, before[0].id]);
      await binary('pdf', { ...data, config: { ...config, revision: false } }, 409);
      assert.deepEqual(await binary('download', { ...payload, revision: data.revision }), pdf);
      const next = {
        ...payload,
        config: {
          ...config,
          cover: true,
          contents: true,
          specs: true,
          landscape: true,
          output: 'technical',
          group: 'room',
        },
      };
      const after = await api('/report-studio/preview', 'POST', next);
      const printed = await binary('html', { ...next, stamp: after.stamp, revision: after.revision });
      assert.ok(printed.toString().includes('END OF DESCRIPTION'));
      assert.ok(printed.toString().includes('المحتويات'));
      assert.ok(!printed.toString().includes('7,876.54'));
      db.run('UPDATE work_items SET description=? WHERE id=?', [before[0].description, before[0].id]);
    }
    assert.deepEqual(db.all('SELECT * FROM work_items WHERE document_id=?', [id]), before);
    console.log(type, preview.summary, preview.amount, doc.getPageCount(), 'pages');
    if (process.env.AM_STUDIO_UI === '1') await ui({ origin, user, type, id });
  }
};
async function ui({ origin, user, type, id }) {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1380, height: 850 } });
  const errors = [];
  page.setDefaultTimeout(9500);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (r) => {
    if (r.url().includes('/report-studio/') && r.status() >= 400) {
      console.log('studio response', r.status(), r.url());
    }
  });
  try {
    await page.addInitScript(({ origin, user }) => {
      if (location.origin !== origin || window.top !== window) return;
      localStorage.setItem('priceOfferUser', JSON.stringify(user));
      localStorage.setItem('priceOfferApiBase', origin);
      localStorage.setItem('easyCommercialUiLanguage', 'en');
    }, { origin, user });
    await page.goto(origin + '/dashboard');
    await page.locator('.terms-gate,[data-nav-id=project-operations]').first().waitFor();
    const terms = page.getByRole('checkbox', { name: 'I agree to the service terms and cookie notice.' });
    if (await terms.isVisible()) {
      await terms.check();
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
    }
    await page.locator('[data-nav-id=' + type + ']').first().click();
    await page.locator('[data-report-tools]').click();
    const search = page.locator('.document-id-search input').first();
    await search.fill(String(id));
    await page.locator('.document-id-suggestions button').first().click();
    await page.locator('[data-report-studio]').first().click();
    const studio = page.locator('dialog.studio');
    const exportButton = studio.locator('.studio-top .primary:enabled');
    await exportButton.waitFor();
    await studio.locator('iframe').contentFrame().locator('article').first().waitFor();
    if (type === 'offer') await studio.getByLabel('Document language').selectOption('en');
    await exportButton.waitFor();
    await page.screenshot({ path: 'tmp/studio220/' + type + '-screen.png' });
    await studio.locator('summary').filter({ hasText: 'Save and compare presets' }).first().click();
    await studio.getByLabel('Compare with').selectOption('technical');
    await studio.locator('iframe').nth(1).contentFrame().locator('article').first().waitFor();
    await page.screenshot({ path: 'tmp/studio220/' + type + '-compare.png' });
    await studio.getByRole('button', { name: 'End comparison' }).click();
    await studio.locator('.studio-primary select').first().selectOption('technical');
    await exportButton.waitFor();
    const frame = studio.locator('iframe').contentFrame();
    assert.equal(await frame.locator('[data-key=amount]').count(), 0);
    assert.ok(await frame.locator('article').count());
    await studio.locator('.studio-top select').selectOption('register');
    const download = page.waitForEvent('download');
    await exportButton.click();
    assert.match((await download).suggestedFilename(), /xlsx$/);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log(errors, (await page.locator('body').innerText()).slice(-490));
    await page.screenshot({ path: 'tmp/studio220/error.png' });
    throw e;
  } finally {
    await browser.close();
  }
}
