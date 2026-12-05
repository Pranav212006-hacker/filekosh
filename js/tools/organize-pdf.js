import { panel, progress, runJob, showResults, el, baseName, tick, libs, toast, dropzone } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, thumb, isPdf } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';

export async function render(root, opts) {
  const rotateMode = opts.mode === 'rotate';
  let sources = []; // [{ file, doc }]
  let pages = [];   // [{ s: sourceIndex, i: pageIndex, rot: 0, blank: false, w, h, canvas }]
  const out = el('<div></div>');
  const prog = progress();
  const work = panel();
  work.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      out.innerHTML = '';
      sources.forEach(s => s.doc.destroy()); sources = []; pages = [];
      if (!f) { work.style.display = 'none'; return; }
      await addSource(f);
      picker.info(`${pages.length} pages`);
      work.style.display = '';
    },
  });

  async function addSource(f) {
    const doc = await openPdf(f);
    const s = sources.push({ file: f, doc }) - 1;
    const start = pages.length;
    for (let i = 0; i < doc.numPages; i++) pages.push({ s, i, rot: 0, blank: false });
    draw();
    for (let k = start; k < pages.length; k++) {
      const pg = pages[k];
      if (pg.s !== s) continue;
      pg.canvas = await thumb(doc, pg.i + 1, 120);
      const holder = grid.querySelector(`[data-k="${k}"] .cv`);
      if (holder && pages[k] === pg) { holder.innerHTML = ''; holder.appendChild(pg.canvas); applyRot(holder, pg.rot); }
      else draw();
    }
  }

  const bar = el(`<div class="toolbar">
    <span class="hint" style="margin:0 6px 0 0">${rotateMode ? 'Rotate all pages:' : 'All pages:'}</span>
    <button class="btn small" type="button" data-all="-90">${icon('undo-2', 16)} Left</button>
    <button class="btn small" type="button" data-all="90">${icon('rotate-cw', 16)} Right</button>
    <button class="btn small" type="button" data-all="180">180°</button>
    ${rotateMode ? '' : `<button class="btn small" type="button" data-rev>Reverse order</button>`}
  </div>`);
  bar.querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => { pages.forEach(p => p.rot = (p.rot + +b.dataset.all + 360) % 360); draw(); }));
  bar.querySelector('[data-rev]')?.addEventListener('click', () => { pages.reverse(); draw(); });
  const help = el(`<p class="hint">${rotateMode ? 'Or rotate single pages with the buttons under each page.' : 'Use the buttons under each page to move, rotate, delete or add a blank page after it. On a computer you can also drag pages.'}</p>`);
  const grid = el('<div class="pages"></div>');
  const addMore = dropzone({ compact: true, accept: PDF_ACCEPT, title: 'Add pages from another PDF', hint: '', filter: isPdf, onFiles: ([f]) => addSource(f).catch(e => toast(e.message)) });
  if (rotateMode) addMore.style.display = 'none';
  addMore.style.marginTop = '14px';

  const applyRot = (holder, rot) => { holder.style.transform = `rotate(${rot}deg) scale(${rot % 180 ? 0.75 : 1})`; };

  let dragFrom = null;
  function draw() {
    grid.innerHTML = '';
    pages.forEach((pg, k) => {
      const card = el(`<div class="pg" data-k="${k}" draggable="true">
        <div class="cv" style="width:100%;display:grid;place-items:center;min-height:80px;transition:transform .2s">${pg.blank ? '<div style="width:100%;aspect-ratio:1/1.41;background:#fff;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.15)"></div>' : ''}</div>
        <span class="n">${pg.blank ? 'Blank' : `Page ${pg.i + 1}${sources.length > 1 ? ` · file ${pg.s + 1}` : ''}`}</span>
        <div class="row">
          ${rotateMode ? '' : `<button class="mini" type="button" data-a="left" aria-label="Move earlier" ${k === 0 ? 'disabled' : ''}>${icon('chevron-left', 16)}</button>`}
          <button class="mini" type="button" data-a="rot" aria-label="Rotate page">${icon('rotate-cw', 16)}</button>
          ${rotateMode ? '' : `<button class="mini" type="button" data-a="blank" aria-label="Add blank page after">${icon('plus', 16)}</button>
          <button class="mini danger" type="button" data-a="del" aria-label="Delete page">${icon('trash-2', 16)}</button>
          <button class="mini" type="button" data-a="right" aria-label="Move later" ${k === pages.length - 1 ? 'disabled' : ''}>${icon('chevron-right', 16)}</button>`}
        </div></div>`);
      const holder = card.querySelector('.cv');
      if (pg.canvas && !pg.blank) holder.appendChild(pg.canvas);
      applyRot(holder, pg.rot);
      card.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
        const a = b.dataset.a;
        if (a === 'rot') { pg.rot = (pg.rot + 90) % 360; applyRot(holder, pg.rot); return; }
        if (a === 'del') { if (pages.length === 1) { toast('A PDF needs at least one page.'); return; } pages.splice(k, 1); }
        if (a === 'blank') pages.splice(k + 1, 0, { s: pg.s, i: pg.i, rot: 0, blank: true });
        if (a === 'left') [pages[k - 1], pages[k]] = [pages[k], pages[k - 1]];
        if (a === 'right') [pages[k + 1], pages[k]] = [pages[k], pages[k + 1]];
        draw();
      }));
      card.addEventListener('dragstart', () => { dragFrom = k; card.style.opacity = '.4'; });
      card.addEventListener('dragend', () => { card.style.opacity = ''; });
      card.addEventListener('dragover', e => e.preventDefault());
      card.addEventListener('drop', e => {
        e.preventDefault();
        if (dragFrom == null || dragFrom === k) return;
        const [m] = pages.splice(dragFrom, 1); pages.splice(k, 0, m); dragFrom = null; draw();
      });
      grid.appendChild(card);
    });
    if (picker.info && sources.length) picker.info(`${pages.length} pages`);
  }

  const go = el(`<button class="btn primary" type="button">${icon('check', 20)} ${rotateMode ? 'Save rotated PDF' : 'Save PDF'}</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  work.append(bar, help, grid, addMore, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const { PDFDocument, degrees } = await libs.pdfLib();
    p.set(0.05, 'Reading…');
    const srcDocs = [];
    for (const s of sources) srcDocs.push(await loadPdfLib(s.file));
    const d = await PDFDocument.create();
    for (let k = 0; k < pages.length; k++) {
      const pg = pages[k];
      if (k % 10 === 0) { p.set(0.1 + 0.8 * k / pages.length, `Page ${k + 1} of ${pages.length}…`); await tick(); }
      const src = srcDocs[pg.s];
      if (pg.blank) {
        const ref = src.getPage(pg.i); const { width, height } = ref.getSize();
        const r = ref.getRotation().angle % 180;
        const np = d.addPage(r ? [height, width] : [width, height]);
        if (pg.rot) np.setRotation(degrees(pg.rot));
        continue;
      }
      const [copy] = await d.copyPages(src, [pg.i]);
      copy.setRotation(degrees((copy.getRotation().angle + pg.rot) % 360));
      d.addPage(copy);
    }
    p.set(0.95, 'Saving…');
    const blob = await savePdf(d);
    p.set(1, 'Done.');
    showResults(out, [{ blob, name: `${baseName(sources[0].file.name)} - ${rotateMode ? 'rotated' : 'organized'}.pdf`, note: `${pages.length} pages` }]);
  }));

  root.append(picker, work, out);
}
