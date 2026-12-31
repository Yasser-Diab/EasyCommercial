// The embedded preview and the isolated Electron print window run this exact pass.
async function paginate() {
  const pages = document.querySelector('#pages'),
    source = document.querySelector('#content').content,
    layout = document.querySelector('#page').content;
  const warnings = new Set(), links = [], ar = document.documentElement.lang === 'ar', t = (a, b) => ar ? a : b;
  let main, page, contents;
  function add(before = null) {
    page = layout.querySelector('article').cloneNode(true);
    pages.insertBefore(page, before);
    main = page.querySelector('main');
  }
  const fits = () => main.scrollHeight <= main.clientHeight + 1;
  const mark = (title) => {
    if (title) links.push({ title, page });
  };
  add();
  const assets = [...layout.querySelectorAll('img'), ...source.querySelectorAll('img')];
  await Promise.all(assets.map(async (img) => {
    const test = new Image();
    test.src = img.src;
    try {
      await test.decode();
    } catch {
      warnings.add(t('تعذر تحميل صورة', 'Image failed to load'));
    }
  }));
  await document.fonts.ready;
  for (const node of page.querySelectorAll('header,header strong')) {
    const font = getComputedStyle(node).fontFamily.split(',')[0];
    const context = document.createElement('canvas').getContext('2d');
    const measure = (family) => {
      context.font = '20px ' + family;
      return context.measureText('Wim123 التصميم').width;
    };
    if (['monospace', 'serif'].every((f) => measure(font + ', ' + f) === measure(f))) {
      warnings.add(t('خط غير متاح', 'Font unavailable') + ' · ' + font);
    }
  }
  const config = JSON.parse(pages.dataset.auto), tables = [...source.querySelectorAll('table.items')];
  const canvas = document.createElement('canvas').getContext('2d');
  const style = getComputedStyle(main);
  canvas.font = style.fontSize + ' ' + style.fontFamily;
  const usable = main.clientWidth;
  if (pages.dataset.fit === '1' && tables.length) {
    const minima = config.map(([key, , kind], i) => {
      const head = tables[0].tHead.rows[tables[0].tHead.rows.length - 1].cells[i];
      let size = Math.max(
        23,
        ...head.textContent.split(/\s+/).map((word) => canvas.measureText(word).width * 1.09),
      ) + 11;
      if (kind !== 'text') {
        for (const table of tables) {
          for (const row of table.tBodies[0].rows) {
            const cell = row.classList.contains('subtotal')
              ? (key === 'amount' && row.querySelector('td.money bdi'))
              : row.cells[i];
            if (cell) size = Math.max(size, canvas.measureText(cell.textContent).width + 13);
          }
        }
      }
      return key === 'description' ? Math.max(size, usable * .2) : size;
    });
    const free = usable - minima.reduce((a, b) => a + b, 0);
    if (free < 0) {
      warnings.add(
        t('المساحة ضيقة، استخدم الاتجاه الأفقي أو ورقًا أكبر', 'Tight columns. Try landscape or larger paper.'),
      );
    }
    const weight = config.reduce((a, [, w]) => a + w, 0);
    for (const table of tables) {
      table.querySelectorAll('col').forEach((col, i) =>
        col.style.width = Math.max(20, minima[i] + free * config[i][1] / weight) + 'px'
      );
    }
  } else {
    const weight = config.reduce((a, [, w]) => a + w, 0);
    for (const table of tables) {
      table.querySelectorAll('col').forEach((col, i) => col.style.width = 100 * config[i][1] / weight + '%');
    }
  }
  const overflow = t('المحتوى يتجاوز الصفحة، راجع الورق والهوامش', 'Page overflow. Check paper size and margins.');
  function place(node) {
    const had = main.childElementCount;
    main.append(node);
    window.fitReportSignatures?.(node);
    if (!fits() && had) {
      node.remove();
      add();
      main.append(node);
      window.fitReportSignatures?.(node);
    }
    if (!fits()) warnings.add(overflow);
    mark(node.dataset.name);
  }
  for (const node of [...source.children]) {
    if (node.classList.contains('index')) {
      if (main.childElementCount) add();
      main.append(node);
      contents = node;
      add();
      continue;
    }
    if (node.classList.contains('cover')) {
      // Size against the actual free height after header, footers and page margins.
      main.append(node);
      const logos = [...node.querySelectorAll('img')];
      await Promise.all(logos.map(img => img.decode().catch(() => {})));
      const space = () => main.clientHeight - node.getBoundingClientRect().height;
      if (space() < 0) node.classList.add('compact');
      for (let mm = 32; space() < 0 && mm >= 8 && logos.length; mm -= 4) {
        for (const img of logos) img.style.maxHeight = Math.min(mm, parseFloat(img.style.maxHeight)) + 'mm';
      }
      const baseSize = parseFloat(getComputedStyle(node).fontSize);
      for (let scale = 0.95; space() < 0 && scale >= 0.6; scale -= 0.05) {
        node.style.fontSize = Math.max(10, baseSize * scale) + 'px';
      }
      if (space() < 0) warnings.add(overflow);
      else node.style.marginTop = Math.floor(space() / 2) + 'px';
      mark(node.dataset.name);
      add();
      continue;
    }
    if (node.tagName !== 'TABLE') {
      // Match the last Amount column, including when the totals move to the next page.
      if (node.classList.contains('ending') && config.at(-1)?.[0] === 'amount') {
        const head = pages.querySelector('th[data-column=amount]');
        if (head) node.style.setProperty('--amount-width', Math.min(usable * .3, head.getBoundingClientRect().width) + 'px');
      }
      place(node);
      continue;
    }
    if (node.dataset.new && main.childElementCount) add();
    const rows = [...node.tBodies[0].rows];
    if (!rows.length) continue;
    const label = node.dataset.name;
    let table, body, started = false;
    function start() {
      table = node.cloneNode(false);
      for (const x of node.querySelectorAll('colgroup,thead')) table.append(x.cloneNode(true));
      body = table.createTBody();
      main.append(table);
      if (started && label) {
        const title = table.querySelector('.group th') || table.querySelector('th:last-child');
        title.textContent += ' · ' + pages.dataset.cont;
      }
    }
    start();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], sub = rows[i + 1]?.classList.contains('subtotal') ? rows[i + 1] : null;
      const append = () => {
        body.append(row);
        if (sub) body.append(sub);
      };
      append();
      // Legacy imports occasionally store a code as a zero-value row on its own.
      const probe = row.dataset.keep && rows[i + 1] && !sub ? rows[i + 1].cloneNode(true) : null;
      if (probe) body.append(probe);
      const spilled = !fits();
      probe?.remove();
      if (spilled) {
        row.remove();
        sub?.remove();
        // Move a pair of rows when the last row would otherwise be alone.
        const previous = !row.dataset.keep && i + (sub ? 2 : 1) === rows.length && body.rows.length > 2
          ? body.lastElementChild
          : null;
        const move = previous &&
          previous.offsetHeight + row.offsetHeight + (sub?.offsetHeight || 0) + table.tHead.offsetHeight <
            main.clientHeight * .65;
        if (!body.rows.length) table.remove();
        if (main.childElementCount) {
          add();
          start();
          if (move) body.append(previous);
        } else main.append(table);
        append();
        if (!fits()) {
          // Split only a description too tall for an empty sheet. Other values occur once.
          const cell = row.querySelector('[data-key=description] bdi,[data-key=description]:not(:has(bdi))');
          const chars = Array.from(cell?.textContent || '');
          if (chars.length) {
            sub?.remove();
            let lo = 0, hi = chars.length;
            while (lo < hi) {
              const n = Math.ceil((lo + hi) / 2);
              cell.textContent = chars.slice(0, n).join('');
              if (fits()) lo = n;
              else hi = n - 1;
            }
            if (lo > 0 && chars.length > 1) {
              let cut = Math.min(lo, chars.length - 1);
              for (let j = cut; j > lo * .85; j--) {
                if (/\s/.test(chars[j])) {
                  cut = j + 1;
                  break;
                }
              }
              if (cut === chars.length) cut--;
              cell.textContent = chars.slice(0, cut).join('');
              const next = row.cloneNode(true);
              for (const td of next.cells) {
                if (td.dataset.key !== 'description' && td.dataset.key !== 'ref') td.textContent = '';
              }
              next.querySelector('[data-key=description]').textContent = chars.slice(cut).join('');
              rows.splice(i + 1, 0, next);
            } else {
              cell.textContent = chars.join('');
              if (sub) body.append(sub);
              warnings.add(overflow);
            }
          } else warnings.add(overflow);
        }
      }
      if (!started) {
        mark(label || pages.dataset.title);
        started = true;
      }
      if (sub && sub.parentNode === body) i++;
    }
  }
  if (contents) {
    const first = contents.closest('article'), after = first.nextElementSibling;
    main = first.querySelector('main');
    let list = contents;
    for (const link of links) {
      const div = document.createElement('div'), number = document.createElement('b');
      div.append(link.title, number);
      list.append(div);
      link.number = number;
      number.textContent = '000';
      if (!fits()) {
        add(after);
        list = contents.cloneNode(false);
        main.append(list);
        list.append(contents.firstElementChild.cloneNode(true), div);
      }
    }
  }
  const sheets = [...pages.children];
  const bookmarks = links.map(({ title, page, number }) => {
    const index = sheets.indexOf(page);
    if (number) number.textContent = String(index + 1);
    return { title, index };
  });
  sheets.forEach((sheet, i) => {
    const n = sheet.querySelector('footer b');
    if (n) n.textContent = (i + 1) + ' / ' + sheets.length;
    const area = sheet.querySelector('main');
    if (area.scrollHeight > area.clientHeight + 1 || sheet.scrollHeight > sheet.clientHeight + 1) {
      warnings.add(overflow);
    }
    for (const cell of sheet.querySelectorAll('td,th,.figures bdi,header,footer')) {
      if (cell.scrollWidth > cell.clientWidth + 1 && cell.clientWidth) {
        warnings.add(t('تجاوز عرض الخلية، اضبط الأعمدة', 'Cell overflow. Adjust columns.'));
      }
    }
  });
  document.querySelectorAll('template').forEach((x) => x.remove());
  const result = { pages: sheets.length, bookmarks, warnings: [...warnings] };
  if (pages.dataset.preview === '1') {
    const resize = () => {
      pages.style.zoom = Math.min(1.35, (document.documentElement.clientWidth - 16) / sheets[0].offsetWidth);
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('message', (event) => {
      if (event.source === parent && Number.isInteger(event.data?.studioPage)) {
        sheets[event.data.studioPage]?.scrollIntoView();
      }
    });
    parent.postMessage({ studioPreview: result }, '*');
  }
  return result;
}
module.exports = { paginate };
