const { createHash } = require('node:crypto');
const { certificateSessionUser, accessFor, fail } = require('./certificate-access.cjs');
const { identity, report } = require('./report-logos.cjs');
const { normalize, fields, groups, build } = require('./studio-model.cjs');
const { html } = require('./studio-html.cjs');
const files = require('./studio-files.cjs');
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
function initialize(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS studio_presets(
  scope TEXT NOT NULL, owner TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, config TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, updated_by INTEGER, PRIMARY KEY(scope,owner,kind,name));
 CREATE TABLE IF NOT EXISTS studio_issues(
  document_id INTEGER NOT NULL,revision INTEGER NOT NULL,kind TEXT NOT NULL, source_hash TEXT NOT NULL,
  config TEXT NOT NULL,branding TEXT NOT NULL, filename TEXT NOT NULL, content BLOB NOT NULL,issued_by INTEGER NOT NULL,
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(document_id,revision));`);
}
function attachments(input) {
  if (!Array.isArray(input) || input.length > 15) fail(400, 'Choose up to 15 attachments');
  let bytes = 0;
  return input.map((f) => {
    if (
      !['image/png', 'image/jpeg', 'application/pdf'].includes(f?.mime) || typeof f.data !== 'string' ||
      !/^[a-zA-Z0-9+/]+=*$/.test(f.data)
    ) fail(400, 'Invalid attachment');
    bytes += f.data.length;
    if (bytes > 26 * 1024 * 1024) fail(400, 'Attachments exceed 19 MB');
    return { mime: f.mime, name: String(f.name || 'Appendix').slice(0, 140), data: f.data };
  });
}
function register(app, db, h) {
  app.post('/api/report-studio/:action', async (req, res) => {
    try {
      const actor = certificateSessionUser(db, req);
      if (!actor) fail(401, 'Sign in again to use Report Studio');
      const input = req.body || {}, id = Number(input.document_id), action = req.params.action;
      if (!Number.isSafeInteger(id) || id <= 0) fail(400, 'Select one saved document');
      const access = accessFor(db, req), admin = ['admin', 'manager'].includes(actor.role);
      const doc = db.get('SELECT * FROM documents WHERE id=? AND deleted_at IS NULL', [id]);
      const kind = doc?.document_type === 'price_offer' ? 'offer' : doc?.document_type;
      if (!['offer', 'invoice'].includes(kind) || input.type !== kind) fail(404, 'Quotation or invoice not found');
      if (!admin && !access.all_projects) {
        if (!access.capabilities.includes('view') && !actor.can_create_invoices) {
          fail(403, 'Commercial report access required');
        }
        if (access.capabilities.includes('view')) identity(db, access, id);
      }
      const owner = String(actor.id), project = doc.project ? hash([doc.party_id, doc.project]) : '';
      const canShare = admin || !!actor.can_edit_table_styles;
      const canIssue = admin || !!actor.can_create_invoices;
      const history = () =>
        db.all(
          'SELECT revision,issued_at,filename,config FROM studio_issues WHERE document_id=? AND kind=? ORDER BY revision DESC',
          [id, kind],
        ).map((r) => ({ ...r, config: JSON.parse(r.config) }));
      const next = () =>
        db.get('SELECT coalesce(max(revision),0)+1 AS n FROM studio_issues WHERE document_id=?', [id]).n;
      res.set('Cache-Control', 'no-store');
      function download(buffer, ext, filename) {
        res.set('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(filename));
        res.type(
          ext === 'xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : ext === 'pdf'
            ? 'application/pdf'
            : 'text/html; charset=utf-8',
        );
        res.send(buffer);
      }
      if (action === 'download') {
        const prior = db.get(
          'SELECT content,filename FROM studio_issues WHERE document_id=? AND kind=? AND revision=?',
          [id, kind, Number(input.revision)],
        );
        if (!prior) fail(404, 'Issued report not found');
        return download(Buffer.from(prior.content), 'pdf', prior.filename);
      }
      const key = (scope) =>
        scope === 'company'
          ? ['*', '*']
          : scope === 'project'
          ? [project, kind]
          : scope === 'type'
          ? ['*', kind]
          : [owner, kind];
      const saved = () =>
        db.all(
          `SELECT scope,name,config,version FROM studio_presets WHERE (scope='company' AND kind='*') OR
    (kind=? AND (scope='type' OR (scope='project' AND owner=?) OR (scope='personal' AND owner=?))) ORDER BY name`,
          [kind, project, owner],
        ).map((r) => ({ ...r, config: JSON.parse(r.config) }));
      const brand = h.branding(), colors = {};
      for (
        const [k, field] of Object.entries({
          brand: 'companyNameColor',
          accent: 'lineColor',
          thead: 'tableHeaderBg',
          ink: 'tableHeaderText',
          stripe: 'tableOddBg',
          textColor: 'tableBodyText',
          even: 'tableEvenBg',
          qrColor: 'qrColor',
        })
      ) {
        if (brand[field] !== h.companyDefaults[field]) colors[k] = brand[field];
      }
      const base = normalize({
        language: doc.report_language,
        ...colors,
        partnerLogos: !!report(db, access, doc, {}).enabled,
      });
      function inherited(rows, until = 'personal') {
        let current = base;
        for (const scope of ['company', 'type', 'project']) {
          if (scope === until) break;
          current = normalize({ ...current, ...rows.find((r) => r.name === '' && r.scope === scope)?.config });
        }
        return current;
      }
      function settings() {
        const presets = saved();
        return {
          context: require('./report-export-context.cjs').resolve(db, req),
          fields,
          groups,
          base,
          defaults: inherited(presets),
          presets,
          project: doc.project,
          party: doc.customer_name,
          ref: doc.operation_no || doc.document_no,
          canShare,
          canIssue,
          history: history(),
          next: next(),
        };
      }
      if (action === 'settings') return res.json(settings());
      if (action === 'preset') {
        const scope = input.scope;
        if (!['personal', 'company', 'type', 'project'].includes(scope) || scope === 'project' && !project) {
          fail(400, 'Invalid preset scope');
        }
        if (scope !== 'personal' && !canShare) fail(403, 'Shared design permission required');
        const name = input.asDefault ? '' : String(input.name || '').trim().slice(0, 90);
        if (!name && (scope === 'personal' || !input.asDefault)) fail(400, 'Name your preset');
        const prior = saved(), parent = inherited(prior, scope), config = normalize(input.config);
        const values = name ? config : Object.fromEntries(
          Object.entries(config).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(parent[k])),
        );
        const params = [scope, ...key(scope), name];
        db.transaction(() => {
          const old = db.get(
            'SELECT version FROM studio_presets WHERE scope=? AND owner=? AND kind=? AND name=?',
            params,
          );
          if ((old?.version || 0) !== (Number(input.version) || 0)) {
            fail(409, 'This preset changed. Reload it first.');
          }
          if (input.remove) {
            db.run('DELETE FROM studio_presets WHERE scope=? AND owner=? AND kind=? AND name=?', params);
          } else {db.run(
              `INSERT INTO studio_presets(scope,owner,kind,name,config,updated_by) VALUES (?,?,?,?,?,?)
      ON CONFLICT(scope,owner,kind,name) DO UPDATE SET config=excluded.config,updated_by=excluded.updated_by,version=studio_presets.version+1`,
              [...params, JSON.stringify(values), actor.id],
            );}
        });
        return res.json(settings());
      }
      if (!['preview', 'pdf', 'xlsx', 'html'].includes(action)) fail(404, 'Unknown report operation');
      const c = normalize(input.config),
        query = {
          document_id: String(id),
          user_name: actor.display_name || actor.username,
          report_language: c.language,
          show_logos: c.partnerLogos ? '1' : '0',
        };
      function source() {
        const data = h.buildReportData(db, query, kind, access);
        if (!data.rows.length || data.rows.some((r) => Number(r.document_id) !== id)) {
          fail(409, 'The document has no reportable rows');
        }
        const linked = new Map(
          db.all(
            `SELECT oi.source_line_id,oi.category,oi.system,json_extract(oi.technical,'$.tag') AS tag
      FROM ops_items oi JOIN work_items wi ON wi.id=oi.source_line_id JOIN cert_projects p ON p.id=oi.project_id
      WHERE wi.document_id=? AND oi.active=1 AND p.customer_id=?`,
            [id, doc.party_id],
          ).map((item) => [item.source_line_id, item]),
        );
        data.rows = data.rows.map((r) => ({ ...r, ...linked.get(r.id) }));
        const branding = { ...data.branding, logoDataUri: data.branding.logoDataUri || h.logo() };
        return {
          ...data,
          entry_date: String(data.entry_date || '').slice(0, 10),
          version: h.version,
          email: h.email(),
          branding,
          report_logo_set: data.report_logo_set || report(db, access, doc, query),
          revision: next(),
        };
      }
      const d = source(), fingerprint = ({ generated_at, revision, ...rest }) => hash(rest), stamp = fingerprint(d);
      const m = build(d, c, h);
      if (action === 'preview') {
        if (input.check_only === true) return res.json({stamp,revision:d.revision});
        return res.json({
          html: html(m, d, true),
          warnings: m.warnings,
          stamp,
          revision: d.revision,
          columns: m.columns.map((x) => x.key),
          summary: m.summary(m.totals, true),
          lines: m.rows.length,
          shown: m.sections.reduce((a, g) => a + g.items.length, 0),
          amount: m.priced ? d.totals.net_total : null,
          groups: m.sections.map((g) => ({
            title: g.label,
            lines: g.items.length,
            summary: m.summary(g.totals, true),
          })),
        });
      }
      const issue = input.issue === true;
      if (issue && (!canIssue || action !== 'pdf')) {
        fail(403, 'Issuing a revision requires document editing permission');
      }
      if (input.stamp !== stamp || ((issue || c.revision) && input.revision !== d.revision)) {
        fail(409, 'The report changed. Refresh preview before exporting.');
      }
      const filename = [
        h.reportFileName(c.customer ? d : { ...d, party: '', project: '' }, action).replace(/\.[a-z]+$/i, '')
          .slice(0, 135),
        c.output === 'commercial' ? '' : m.title,
        action === 'xlsx' && input.register ? 'Register' : '',
        issue || c.revision ? 'R' + d.revision : '',
      ].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\r\n]/g, '-') + '.' + action;
      if (action === 'xlsx') return download(await files.workbook(m, d, input.register === true), 'xlsx', filename);
      const extra = attachments(input.attachments || []);
      if (extra.length && (action !== 'pdf' || !m.priced && !input.reviewed)) {
        fail(400, 'Review attachments for commercial information first');
      }
      if(db.cloudRuntime&&(!db.cloudPrint||(!issue&&req.get('x-report-native')==='1'))){
        if(issue)fail(409,'Archival issuance requires the verified rendering service');
        return res.attachment(filename).type('application/vnd.easycommercial.print+json').send(JSON.stringify({
          type:action,html:html(m,d),attachments:extra,bookmarks:c.bookmarks,
        }));
      }
      const result = await require('./certificate-documents.cjs').renderCertificatePdf({
        studio: action,
        studioHtml: html(m, d),
        receipts: [],
      },db);
      if (result.warnings.some((w) => /overflow|تجاوز/.test(w))) fail(422, result.warnings.join(' · '));
      if (action === 'html') return download(result.buffer, 'html', filename);
      const bytes = await files.pdf(result, extra, c.bookmarks);
      if (issue) {
        db.transaction(() => {
          if (d.revision !== next() || stamp !== fingerprint(source())) {
            fail(409, 'Document or revision changed. Refresh preview.');
          }
          db.run(
            `INSERT INTO studio_issues(document_id,revision,kind,source_hash,config,branding,filename,content,issued_by) VALUES(?,?,?,?,?,?,?,?,?)`,
            [
              id,
              d.revision,
              kind,
              stamp,
              JSON.stringify(c),
              JSON.stringify({
                branding: d.branding,
                logos: d.report_logo_set,
                attachments: extra.map((f) => f.name),
              }),
              filename,
              bytes,
              actor.id,
            ],
          );
        });
      }
      return download(bytes, 'pdf', filename);
    } catch (err) {
      res.status(err.status || 400).json({ error: err.message || 'Report Studio error' });
    }
  });
}
module.exports = { initialize, register };
