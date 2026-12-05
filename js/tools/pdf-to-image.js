import { panel, progress, runJob, showResults, el, seg, baseName, tick, parseRanges } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, renderPage, canvasToBlob, isPdf, thumb } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';
import { setDpi } from '../lib/image.js';

export async function render(root) {
  let file = null, doc = null;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Image settings');
  opts.style.display = 'none';
  const firstPrev = el('<div style="display:flex;justify-content:center;margin-bottom:14px"></div>');

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      out.innerHTML = ''; firstPrev.innerHTML = '';
      if (doc) { doc.destroy(); doc = null; }
      file = f;
      if (!f) { opts.style.display = 'none'; return; }
      doc = await openPdf(f); picker.info(`${doc.numPages} pages`);
      opts.style.display = '';
      const c = await thumb(doc, 1, 160); c.style.cssText = 'width:160px;height:auto;border-radius:6px;box-shadow:var(--shadow)';
      firstPrev.appendChild(c);
    },
  });

  let fmt = 'image/jpeg', dpi = 150;
  const fmtSeg = seg([{ value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WEBP' }], fmt, v => fmt = v);
  const dpiSeg = seg([{ value: '72', label: 'Screen · 72 DPI' }, { value: '150', label: 'Standard · 150 DPI' }, { value: '300', label: 'Print · 300 DPI' }], String(dpi), v => dpi = +v);
  const pagesIn = el(`<label class="field" style="margin-top:14px;max-width:320px"><span>Pages (leave empty for all)</span><input type="text" placeholder="e.g. 1-3, 5"></label>`);
  const go = el(`<button class="btn primary" type="button">${icon('file-image', 20)} Convert to images</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(firstPrev, el('<div class="field"><span>Format</span></div>'), fmtSeg, el('<div class="field" style="margin-top:14px"><span>Quality</span></div>'), dpiSeg, pagesIn, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const list = pagesIn.querySelector('input').value.trim() ? [...new Set(parseRanges(pagesIn.querySelector('input').value, doc.numPages).flat())] : [...Array(doc.numPages).keys()];
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[fmt];
    const items = [];
    for (let k = 0; k < list.length; k++) {
      p.set(k / list.length, `Page ${list[k] + 1} (${k + 1} of ${list.length})…`);
      await tick();
      const { canvas } = await renderPage(doc, list[k] + 1, dpi / 72);
      let blob = await canvasToBlob(canvas, fmt, 0.92);
      canvas.width = canvas.height = 0;
      blob = await setDpi(blob, dpi);
      items.push({ blob, name: `${baseName(file.name)} - page ${list[k] + 1}.${ext}` });
    }
    p.set(1, `Created ${items.length} image${items.length > 1 ? 's' : ''}.`);
    showResults(out, items, { zipName: `${baseName(file.name)} - images.zip` });
  }));

  root.append(picker, opts, out);
}
