import { panel, progress, runJob, showResults, el, seg, parseRanges, baseName, tick, libs, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, thumb, isPdf } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';

export async function render(root) {
  let file = null, doc = null, total = 0;
  const selected = new Set();
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('How do you want to split it?');
  opts.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      out.innerHTML = ''; selected.clear();
      if (doc) { doc.destroy(); doc = null; }
      file = f;
      if (!f) { opts.style.display = 'none'; return; }
      doc = await openPdf(f); total = doc.numPages;
      picker.info(`${total} pages`);
      opts.style.display = '';
      rangeIn.placeholder = total > 1 ? `e.g. 1-${Math.ceil(total / 2)}, ${Math.ceil(total / 2) + 1}-${total}` : '1';
      setMode(mode);
    },
  });

  let mode = 'all';
  const modes = seg([
    { value: 'all', label: 'Every page' },
    { value: 'ranges', label: 'Page ranges' },
    { value: 'pick', label: 'Pick pages' },
    { value: 'size', label: 'Every N pages' },
  ], mode, v => setMode(v));
  const body = el('<div style="margin-top:14px"></div>');
  const rangeBox = el(`<div><label class="field"><span>Ranges, each becomes its own PDF</span><input type="text" id="sRanges"></label>
    <p class="hint">Use commas between files. “1-3, 4-6” makes two PDFs. “5-” means page 5 to the end.</p></div>`);
  const rangeIn = rangeBox.querySelector('input');
  const nBox = el(`<div><label class="field" style="max-width:220px"><span>Pages per file</span><input type="number" min="1" value="2" id="sN"></label></div>`);
  const pickBox = el(`<div><p class="hint">Tap pages to select them. Selected pages are saved together in one new PDF.</p>
    <div class="row" style="margin-top:8px"><button class="btn small" type="button" data-a="all">Select all</button><button class="btn small" type="button" data-a="none">Clear</button>
    <button class="btn small" type="button" data-a="odd">Odd pages</button><button class="btn small" type="button" data-a="even">Even pages</button></div>
    <div class="pages"></div></div>`);
  const allBox = el(`<p class="hint">Each page is saved as a separate PDF. You'll get them all in one ZIP.</p>`);
  const pagesGrid = pickBox.querySelector('.pages');

  pickBox.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
    selected.clear();
    for (let i = 0; i < total; i++) {
      if (b.dataset.a === 'all' || (b.dataset.a === 'odd' && i % 2 === 0) || (b.dataset.a === 'even' && i % 2 === 1)) selected.add(i);
    }
    pagesGrid.querySelectorAll('.pg').forEach((pg, i) => pg.classList.toggle('sel', selected.has(i)));
  }));

  let thumbsFor = null;
  async function drawThumbs() {
    if (thumbsFor === file) return;
    thumbsFor = file; const myDoc = doc;
    pagesGrid.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pg = el(`<button type="button" class="pg" aria-label="Page ${i + 1}" style="cursor:pointer;font:inherit;color:inherit"><span class="n">${i + 1}</span></button>`);
      pg.addEventListener('click', () => { selected.has(i) ? selected.delete(i) : selected.add(i); pg.classList.toggle('sel', selected.has(i)); pg.setAttribute('aria-pressed', selected.has(i)); });
      pagesGrid.appendChild(pg);
    }
    for (let i = 0; i < total; i++) {
      if (myDoc !== doc) return;
      const c = await thumb(doc, i + 1, 110);
      pagesGrid.children[i]?.prepend(c);
    }
  }

  function setMode(v) {
    mode = v; body.innerHTML = '';
    body.appendChild({ all: allBox, ranges: rangeBox, pick: pickBox, size: nBox }[v]);
    if (v === 'pick' && doc) drawThumbs();
  }

  const go = el(`<button class="btn primary" type="button">${icon('scissors', 20)} Split PDF</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(modes, body, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    let groups;
    if (mode === 'all') groups = [...Array(total).keys()].map(i => [i]);
    else if (mode === 'ranges') groups = parseRanges(rangeIn.value, total);
    else if (mode === 'size') {
      const n = Math.max(1, parseInt(nBox.querySelector('input').value) || 1);
      groups = []; for (let i = 0; i < total; i += n) groups.push([...Array(Math.min(n, total - i)).keys()].map(k => k + i));
    } else {
      if (!selected.size) { toast('Tap at least one page first.'); return; }
      groups = [[...selected].sort((a, b) => a - b)];
    }
    const { PDFDocument } = await libs.pdfLib();
    const src = await loadPdfLib(file);
    const name = baseName(file.name);
    const items = [];
    for (let g = 0; g < groups.length; g++) {
      p.set(g / groups.length, `Making file ${g + 1} of ${groups.length}…`);
      await tick();
      const d = await PDFDocument.create();
      (await d.copyPages(src, groups[g])).forEach(pg => d.addPage(pg));
      const label = groups[g].length === 1 ? `page ${groups[g][0] + 1}` : (mode === 'pick' ? 'selected pages' : `pages ${groups[g][0] + 1}-${groups[g][groups[g].length - 1] + 1}`);
      items.push({ blob: await savePdf(d), name: `${name} - ${label}.pdf`, note: `${groups[g].length} page${groups[g].length > 1 ? 's' : ''}` });
    }
    p.set(1, `Created ${items.length} PDF${items.length > 1 ? 's' : ''}.`);
    showResults(out, items, { zipName: `${name} - split.zip` });
  }));

  root.append(picker, opts, out);
}
