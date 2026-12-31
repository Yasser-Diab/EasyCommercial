// Injected into the print window. Keep this function self-contained.
// Measure before pagination. Grid tracks also adapt when Chromium enters print media.
function fitReportSignatures(root = document) {
  const groups = root.querySelectorAll('.signatories, .signatures, .inspection-signatures, .approval-signatures');
  const tables = root.querySelectorAll('.ipc-signature-table, .ipc-approval-table');
  if (!groups.length && !tables.length) return;

  const ctx = document.createElement('canvas').getContext('2d');
  function measure(node) {
    const style = getComputedStyle(node);
    ctx.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    return Math.max(...node.textContent.split('\n').map(line => ctx.measureText(line.trim()).width));
  }
  function sharedWidth(labels) {
    const widest = labels.reduce((width, label) => Math.max(width, measure(label)), 0);
    // Leave 3 mm at each end. Snap up to a whole CSS pixel so a PDF line
    // doesn't gain or lose a pixel depending on its position across the page.
    const pxPerMm = 96 / 25.4;
    const mm = Math.max(35, Math.ceil(widest / pxPerMm) + 6);
    return Math.ceil(mm * pxPerMm) + 'px';
  }

  for (const group of groups) {
    const signers = [...group.children];
    if (!signers.length) continue;
    const labels = [];
    const headings = [];
    for (const signer of signers) {
      const heading = signer.querySelector(':scope > strong');
      const name = signer.querySelector(':scope > strong > bdi, :scope > .signature-name, :scope > bdi');
      if (signer.querySelector('.sign-space, .approval-sign-line')) {
        if (heading) headings.push(heading);
        const people = [...signer.querySelectorAll(':scope > bdi')].filter(n => n.textContent.trim());
        if (people.length) labels.push(...people);
        else if (heading) labels.push(heading);
      } else if (name) {
        labels.push(name);
      }
    }
    const width = sharedWidth(labels);
    Object.assign(group.style, {
      display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(35mm, 100%), 1fr))',
      columnGap:'5mm', justifyItems:'center', alignItems:'start',
    });
    for (const signer of signers) {
      Object.assign(signer.style, {
        inlineSize:width, maxInlineSize:'100%', minInlineSize:'0', boxSizing:'border-box',
        overflowWrap:'anywhere', textAlign:'center', breakInside:'avoid',
      });
      const ink = signer.querySelector('.sign-space, .approval-sign-line');
      if (ink) Object.assign(ink.style, {width:'100%', marginInline:'auto'});
    }
    // Approval and inspection roles sit above the line and can take two lines.
    if (headings.length) {
      for (const h of headings) Object.assign(h.style, {display:'block',minHeight:''});
      const height = Math.max(...headings.map(h => h.getBoundingClientRect().height));
      for (const h of headings) h.style.minHeight = height + 'px';
    }
  }

  // The ISO-IPC matrices have fixed columns, including reserved blank signers.
  // Keep their existing cells and cap the common rule at the available width.
  for (const table of tables) {
    const width = sharedWidth([...table.querySelectorAll('.signature-cell strong bdi, .approval-name bdi')]);
    for (const line of table.querySelectorAll('.signature-ink')) {
      Object.assign(line.style, {width, maxWidth:'100%', marginInline:'auto'});
      line.closest('td').style.verticalAlign = 'bottom';
    }
  }
}
// Both the desktop server and standalone print helper use this path. Inspections
// set their mapped paper width before measuring the signer headings.
function prepareReportSignatures(webContents, inspectionLayout) {
  return webContents.executeJavaScript(`(async () => {
    await document.fonts.ready;
    window.fitReportSignatures = (${fitReportSignatures.toString()});
    if (!${Boolean(inspectionLayout)}) window.fitReportSignatures();
  })()`);
}
module.exports = {fitReportSignatures, prepareReportSignatures};

