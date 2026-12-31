// The Studio projects stored commercial rows. No write-back or price calculation.
const { rowBuildingName, rowUnitName } = require('./document-locations.cjs');
const fields = [
  ['ref', 'المرجع', 'Ref.', 7],
  ['building', 'المبنى', 'Building', 10],
  ['floor', 'الدور', 'Floor', 8],
  ['room', 'الوحدة', 'Unit / room', 10],
  ['category', 'الفئة', 'Category', 9],
  ['system', 'النظام', 'System', 10],
  ['work', 'نوع الأعمال', 'Work type', 14],
  ['description', 'البيان', 'Description', 32],
  ['profile', 'القطاع', 'Profile', 12],
  ['glass', 'الزجاج', 'Glass', 12],
  ['color', 'اللون', 'Colour', 10],
  ['width', 'العرض', 'Width', 7, 'number'],
  ['height', 'الارتفاع', 'Height', 7, 'number'],
  ['count', 'العدد', 'Count', 6, 'number'],
  ['each', 'م² للفتحة', 'm² each', 8, 'area'],
  ['nominal', 'مساحة فعلية م²', 'Actual area m²', 9, 'area'],
  ['chargeable', 'مساحة محاسبية م²', 'Chargeable area m²', 10, 'area'],
  ['length', 'الطول م', 'Length m', 8, 'number'],
  ['qty', 'الكمية', 'Quantity', 8, 'number'],
  ['unit', 'الوحدة', 'Unit', 6],
  ['rate', 'سعر الوحدة', 'Unit rate', 11, 'money'],
  ['inclusive', 'السعر شامل الضريبة', 'Rate incl. VAT', 11, 'money'],
  ['progress', 'النسبة %', 'Progress %', 7, 'number'],
  ['amount', 'الإجمالي', 'Amount', 13, 'money'],
  ['equivalent', 'القيمة لكل م² فعلي', 'Value / actual m²', 12, 'money'],
].map(([key, ar, en, width, kind = 'text']) => ({ key, ar, en, width, kind }));
const defaults = {
  output: 'commercial',
  language: 'ar',
  paper: 'A4',
  landscape: false,
  density: 'standard',
  header: 'architectural',
  dimension: 'cm',
  margin: 12,
  group: 'building',
  secondary: 'none',
  consolidate: false,
  subtotals: true,
  groupAreas: false,
  summary: true,
  total: true,
  nominal: false,
  chargeable: false,
  minimum: 'source',
  specs: false,
  sign: true,
  accept: false,
  cover: false,
  contents: false,
  logo: true,
  partnerLogos: true,
  partnerLogoWidth: 56,
  partnerLogoHeight: 30,
  areaNote: false,
  customer: true,
  revision: false,
  terms: true,
  qr: true,
  website: true,
  email: false,
  phone: false,
  page: true,
  reference: true,
  prepared: false,
  version: false,
  timestamp: false,
  bookmarks: true,
  fit: true,
  grid: false,
  striped: true,
  print: 'office',
  font: 'inherit',
  heading: 'inherit',
  size: 10,
  weight: 700,
  qrSize: 14,
  precision: 2,
  stamp: false,
  qrColor: '#111111',
  textColor: '#252525',
  even: '#FFFFFF',
  contactEmail: '',
  brand: '#896D3B',
  accent: '#C6A15B',
  thead: '#222222',
  ink: '#E7D8B8',
  stripe: '#FAF8F2',
  border: '#E4DFD5',
  groupBg: '#E7D8B8',
  subtotalBg: '#EDE5D5',
  grandBg: '#222222',
  grandText: '#F1E2C0',
  columns: [],
};
const groups = [
  'none',
  'building',
  'floor',
  'room',
  'category',
  'system',
  'work',
  'profile',
  'glass',
  'color',
  'unit',
  'description',
];
const enums = {
  group: groups,
  secondary: groups,
  output: ['commercial', 'priced', 'unpriced', 'technical', 'quantity', 'catalogue', 'internal'],
  language: ['ar', 'en'],
  paper: ['A3', 'A4', 'A5', 'Letter', 'Legal'],
  density: ['standard', 'compact', 'detailed'],
  header: ['architectural', 'corporate', 'executive'],
  dimension: ['cm', 'mm', 'm'],
  minimum: ['source', 'none', 'one'],
  print: ['office', 'screen', 'press'],
  font: ['inherit', 'Arial', 'Tahoma', 'Segoe UI', 'Times New Roman', 'Cairo', 'Noto Sans Arabic'],
};
enums.heading = enums.font;
const range = { margin: [6, 30], size: [8, 16], weight: [400, 900], precision: [0, 6], qrSize: [10, 26], partnerLogoWidth: [12, 90], partnerLogoHeight: [8, 50] };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
const clean = (v) => String(v ?? '').trim();
function normalize(input = {}) {
  const result = {};
  for (const [key, val] of Object.entries(defaults)) {
    const v = input?.[key];
    if (key === 'columns') {
      const seen = new Set();
      result.columns = [];
      for (const col of [...(Array.isArray(v) ? v : []), ...fields.map((f) => ({ key: f.key }))]) {
        const field = fields.find((f) => f.key === col?.key);
        if (!field || seen.has(col.key)) continue;
        seen.add(col.key);
        result.columns.push({
          key: col.key,
          visibility: ['show', 'hide'].includes(col.visibility) ? col.visibility : 'auto',
          width: clamp(col.width || field.width, 3, 85),
          ar: clean(col.ar).slice(0, 65),
          en: clean(col.en).slice(0, 65),
          align: ['start', 'center', 'end'].includes(col.align) ? col.align : 'auto',
          precision: col.precision == null || col.precision === '' ? null : Math.round(clamp(col.precision, 0, 6)),
        });
      }
    } else if (key === 'contactEmail') result[key] = clean(v).slice(0, 120);
    else if (typeof val === 'boolean') result[key] = typeof v === 'boolean' ? v : val;
    else if (enums[key]) result[key] = enums[key].includes(v) ? v : val;
    else if (range[key]) result[key] = Number.isFinite(v) ? Math.round(clamp(v, ...range[key])) : val;
    else result[key] = /^#[0-9a-f]{6}$/i.test(v) ? v : val;
  }
  return result;
}
function totals(rows) {
  const units = new Map();
  let nominal = 0, chargeable = 0, amount = 0, count = 0, measured = 0, missing = 0;
  for (const r of rows) {
    units.set(r.unit, (units.get(r.unit) || 0) + r.qty);
    amount += r.amount || 0;
    if (r.count != null) count += r.count;
    if (r.nominal != null) {
      nominal += r.nominal;
      chargeable += r.chargeable;
      measured++;
    } else if (r.incomplete) missing++;
  }
  return {
    units: [...units],
    amount,
    count,
    nominal: measured ? nominal : null,
    chargeable: measured ? chargeable : null,
    missing,
  };
}
function merge(rows, catalogue) {
  const map = new Map();
  for (const row of rows) {
    const key = JSON.stringify([
      row.category,
      row.system,
      row.description,
      row.work,
      row.profile,
      row.glass,
      row.color,
      row.width,
      row.height,
      row.unit,
      row.rate,
      row.inclusive,
      row.rule,
      row.fixed,
      row.progress,
      row.incomplete,
      ...(catalogue ? [] : [row.building, row.room, row.floor]),
    ]);
    const prior = map.get(key);
    if (!prior) {
      map.set(key, { ...row });
      continue;
    }
    for (const k of ['count', 'nominal', 'chargeable', 'length', 'qty', 'amount']) {
      if (row[k] != null) prior[k] = (prior[k] || 0) + row[k];
    }
    if (prior.equivalent != null) prior.equivalent = prior.amount / prior.nominal;
    prior.ref += ', ' + row.ref;
    for (const k of ['building', 'room', 'floor']) if (row[k] !== prior[k]) prior[k] = '';
  }
  return [...map.values()];
}
function build(data, input, helpers = {}) {
  const c = normalize(input), en = c.language === 'en', t = (ar, eng) => en ? eng : ar;
  const priced = ['commercial', 'priced', 'internal'].includes(c.output), internal = c.output === 'internal';
  const title = ({
    commercial: data.title,
    priced: t('جدول الكميات المسعّر', 'Priced BOQ'),
    unpriced: t('جدول الكميات غير المسعّر', 'Unpriced BOQ'),
    technical: t('الجدول الفني', 'Technical schedule'),
    quantity: t('حصر الكميات', 'Quantity summary'),
    catalogue: t('دليل الفتحات', 'Opening catalogue'),
    internal: t('تحليل داخلي للقيمة', 'Internal value analysis'),
  })[c.output];
  const direction = en ? 'ltr' : 'rtl', units = { count: t('عدد', 'No.'), lm: t('م ط', 'lm'), sqm: t('م²', 'm²') };
  const dim = { cm: 1, m: 0.01, mm: 10 }[c.dimension],
    unitLabel = en ? c.dimension : ({ cm: 'سم', m: 'م', mm: 'مم' })[c.dimension];
  const warnings = [], missing = [];
  const rows = data.rows.map((r, i) => {
    const parts = clean(r.description).split(/\r?\n/);
    const code = /^[A-Za-z]{1,6}[-. ]?\d[\w./-]*$/u.test(parts[0]) ? parts[0] : '';
    const ref = clean(r.opening_tag || r.tag || code || r.id || i + 1);
    if (code && code === ref && parts.length > 1) parts.shift();
    const w = Number(r.width_cm),
      h = Number(r.height_cm),
      qty = Number(r.quantity) || 0,
      unit = r.unit_code || 'sqm';
    const count = Number(r.item_count) > 0
      ? Number(r.item_count)
      : unit === 'count'
      ? Math.abs(qty)
      : w > 0 && h > 0
      ? 1
      : null;
    const excluded = ['accessory', 'accessories', 'service', 'services', 'hardware', 'transport'].includes(
      clean(r.category).toLowerCase(),
    );
    const eligible = !excluded && w > 0 && h > 0 && count > 0;
    const rule = c.minimum === 'one' || (c.minimum === 'source' && r.measurement_mode !== 'engineering');
    const each = eligible ? w * h / 10000 : null, sign = qty < 0 ? -1 : 1;
    const nominal = eligible ? each * count * sign : null;
    const chargeable = eligible ? (rule ? Math.max(1, each) : each) * count * sign : null;
    const incomplete = !excluded && !eligible && (unit !== 'lm' || h > 0);
    if (incomplete) missing.push(ref);
    const location = clean(r.floor_apartment).split('/').map(clean);
    const row = {
      ref,
      referenceOnly: !!code && parts[0] === code && !qty && !Number(r.gross_total) && !w && !h,
      building: rowBuildingName(r),
      floor: location.length > 1 ? location[0] : '',
      room: rowUnitName(r),
      category: clean(r.category),
      system: clean(r.system),
      work: clean(r.work_type),
      description: clean(parts.join('\n')) || clean(r.work_type) || '—',
      profile: clean(r.profile_spec),
      glass: clean(r.glass_spec),
      color: clean(r.color),
      width: w > 0 ? w * dim : null,
      height: h > 0 ? h * dim : null,
      count: count == null ? null : count * sign,
      each,
      nominal,
      chargeable,
      rule,
      incomplete,
      qty,
      unit: units[unit] || unit,
      length: unit === 'lm' ? qty : null,
    };
    if (priced) {
      Object.assign(row, {
        rate: +r.rate || 0,
        progress: data.type === 'invoice' ? Number(r.completion_percent ?? 100) : null,
        amount: Number(r.work_gross_total ?? r.gross_total) || 0,
        fixed: !!Number(r.building_unit_price),
        inclusive: Number(r.vat_enabled) && helpers.rateAfterVat ? helpers.rateAfterVat(r) : null,
      });
    }
    if (internal) row.equivalent = nominal ? row.amount / nominal : null;
    return row;
  });
  const auto = new Set(['ref', 'description', 'qty', 'unit']);
  if (rows.some((r) => r.width)) auto.add('width');
  if (rows.some((r) => r.height)) auto.add('height');
  if (rows.some((r) => r.count != null && r.count !== r.qty)) auto.add('count');
  if (rows.some((r) => r.length != null)) {
    auto.add('length');
    if (rows.every((r) => r.length != null)) auto.delete('qty');
  }
  if (
    rows.some((r) => r.nominal != null) &&
    (rows.some((r) => r.unit === units.sqm) ||
      ['technical', 'quantity', 'catalogue', 'internal'].includes(c.output))
  ) auto.add('nominal');
  if (priced) {
    auto.add('rate');
    auto.add('amount');
    if (rows.some((x) => x.progress != null && x.progress !== 100)) auto.add('progress');
  }
  if (internal) auto.add('equivalent');
  if (c.output === 'catalogue' || c.output === 'technical') {
    for (const key of ['system', 'category']) if (rows.some((row) => row[key])) auto.add(key);
  }
  // The summary and the grid have independent visibility switches.
  const areaTitle = (key, both) => !both ? t('المساحة', 'Area')
    : key === 'nominal' ? t('مساحة فعلية', 'Actual area') : t('مساحة محاسبية', 'Chargeable area');
  const bothAreaColumns = ['nominal', 'chargeable'].every((key) =>
    c.columns.some(col => col.key === key && (col.visibility === 'show' || col.visibility === 'auto' && auto.has(key)))
  );
  const columns = c.columns.flatMap((col) => {
    const f = fields.find((f) => f.key === col.key);
    if (
      !priced && (f.kind === 'money' || col.key === 'progress') || !internal && col.key === 'equivalent' ||
      col.visibility === 'hide' || col.visibility === 'auto' && !auto.has(col.key)
    ) return [];
    const label = col[c.language] ||
      (['nominal', 'chargeable'].includes(col.key) ? areaTitle(col.key, bothAreaColumns) + ' ' + units.sqm
        : f[c.language] + (['width', 'height'].includes(col.key) ? ' (' + unitLabel + ')' : ''));
    // Automatic alignment follows the column's role in both print and Excel.
    const alignment = col.key === 'description' ? 'start' : 'center';
    let heading = label;
    if (['width', 'height', 'length', 'nominal', 'chargeable', 'progress'].includes(col.key)) {
      heading = label.replace(/\s+(\((?:mm|cm|m|مم|سم|م)\)|m²|م²|m|م|%)$/iu, '\n$1');
    }
    return [{
      ...col,
      label,
      heading,
      headingAlign: alignment,
      kind: f.kind,
      align: col.align === 'auto' ? alignment : col.align,
      precision: col.precision ??
        (f.kind === 'money'
          ? 2
          : col.key === 'count'
          ? 0
          : ['width', 'height'].includes(col.key) && c.dimension === 'm'
          ? 4
          : c.precision),
    }];
  });
  if (!columns.length) {
    throw Object.assign(new Error(t('اختر عمودًا واحدًا على الأقل', 'Choose at least one visible column')), {
      status: 400,
    });
  }
  const has = (key) => columns.some((x) => x.key === key);
  if (!has('unit') && has('qty') && new Set(rows.map((r) => r.unit)).size > 1) {
    warnings.push(t('وحدات مختلفة، أظهر عمود الوحدة', 'Mixed quantities. Show the Unit column.'));
  }
  const hasArea = c.nominal || c.chargeable || c.groupAreas ||
    columns.some((x) => x.kind === 'area' || x.key === 'equivalent');
  if (missing.length && hasArea) {
    warnings.push(
      t('استُبعدت بنود غير مكتملة من المساحة', 'Incomplete rows excluded from area') + ' (' + missing.length +
        ') · ' + missing.slice(0, 15).join(', '),
    );
  }
  const groupFields = [...new Set([c.group, c.secondary])].filter((k) => k !== 'none' && rows.some((r) => r[k]));
  const map = new Map();
  for (const row of rows) {
    const parts = groupFields.map((k) => row[k] || t('غير محدد', 'Unspecified'));
    const key = JSON.stringify(parts);
    if (!map.has(key)) map.set(key, { label: parts.join(' / '), items: [] });
    map.get(key).items.push(row);
  }
  const sections = [...map.values()].map((group) => ({
    ...group,
    totals: totals(group.items),
    items: c.consolidate || c.output === 'catalogue' ? merge(group.items, c.output === 'catalogue') : group.items,
  }));
  const figures = priced
    ? [
      [t('قيمة البنود', 'Line total'), data.totals.gross_total],
      ...(data.tax_breakdown || []).map((x) => [x.label, x.key === 'vat_amount' ? x.amount : -x.amount]),
      ...(data.totals.discount_amount
        ? [[data.discount_label || t('الخصم', 'Discount'), -data.totals.discount_amount]]
        : []),
      [t('الإجمالي النهائي', 'Grand total'), data.totals.net_total],
    ]
    : [];
  if (priced) {
    const diff = data.totals.net_total - figures.slice(0, -1).reduce((sum, [, value]) => sum + value, 0);
    const rounding = !data.rows.some((r) => Number(r.discount_amount)) &&
      Math.abs(diff) < .01 * (data.rows.length + 1);
    if (Math.abs(diff) >= .005) {
      figures.splice(-1, 0, [
        rounding
          ? t('فروق تقريب البنود', 'Line rounding difference')
          : t('تسويات البنود المسجلة', 'Recorded line adjustments'),
        Math.round(diff * 100) / 100,
      ]);
    }
  }
  const note = hasArea && c.areaNote
    ? [
      t('المساحة الفعلية = العرض × الارتفاع حتى للفتحات غير المنتظمة',
        'Actual area uses width × height even for irregular openings'),
      c.chargeable || has('chargeable')
        ? ({
          one: t('بحد أدنى ١ م² للفتحة', 'minimum 1 m² per opening'),
          none: t('بدون حد أدنى', 'no minimum'),
          source: t('بحد أدنى ١ م² للقياس العادي فقط', 'minimum 1 m² for standard measurements only'),
        })[c.minimum]
        : '',
      missing.length ? t('للقياسات المكتملة فقط', 'measured openings only') : '',
      t('للمعلومات فقط دون تغيير الأسعار', 'pricing unchanged'),
    ].filter(Boolean).join(t('، ', ', '))
    : '';
  const specs = (r) =>
    ['profile', 'glass', 'color'].filter((k) => !has(k)).map((k) => r[k]).filter(Boolean).join(' · ');
  const value = (r, k) =>
    k === 'description' && !c.specs ? [r.description, specs(r)].filter(Boolean).join('\n') : r[k];
  const fmt = (n, p = 2, money = false) =>
    n == null
      ? '—'
      : Number(n).toLocaleString('en-US', { minimumFractionDigits: money ? p : 0, maximumFractionDigits: p });
  const grand = totals(rows);
  const summary = (s, area) => {
    const areas = [];
    if (area && (c.nominal || (c.groupAreas && s !== grand && !c.chargeable)) && s.nominal != null) areas.push('nominal');
    if (area && c.chargeable && s.chargeable != null) areas.push('chargeable');
    return [
      ...s.units.map(([u, n]) => fmt(n, c.precision) + ' ' + u),
      ...areas.map(key => areaTitle(key, areas.length === 2) + ' ' + fmt(s[key], c.precision) + ' ' + units.sqm),
    ].join('   ·   ');
  };
  return {
    c,
    en,
    t,
    title,
    direction,
    priced,
    internal,
    sections,
    columns,
    rows,
    figures,
    note,
    warnings,
    totals: grand,
    fmt,
    specs,
    value,
    summary,
    missing,
    dim,
  };
}
module.exports = { fields, defaults, groups, normalize, build };
