import { panel, progress, runJob, showResults, el, seg, baseName, tick, libs, fmtBytes } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, renderPage, canvasToBlob, isPdf } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';

const LEVELS = {
  light: { dpi: 150, q: 0.75, label: 'Light', sub: 'Best quality' },
  medium: { dpi: 110, q: 0.6, label: 'Medium', sub: 'Recommended' },
  strong: { dpi: 80, q: 0.45, label: 'Strong', sub: 'Smallest file' },
};

export async function render(root) {
  let file = null;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Compression');
  opts.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      file = f; out.innerHTML = '';
      if (!f) { opts.style.display = 'none'; return; }
      const d = await openPdf(f); picker.info(`${d.numPages} pages`); d.destroy();
      opts.style.display = '';
    },
  });

  let level = 'medium';
  const levelSeg = seg([
    ...Object.entries(LEVELS).map(([k, v]) => ({ value: k, label: `${v.label} · ${v.sub}` })),
    { value: 'target', label: 'Target size' },
    { value: 'lossless', label: 'Lossless' },
  ], level, v => { level = v; sync(); });
  const targetBox = el(`<div class="opts" style="margin-top:14px">
    <label class="field"><span>Make it smaller than</span><div class="row" style="flex-wrap:nowrap"><input type="number" min="20" step="10" value="500" id="cT" style="flex:1"><select id="cU" style="width:90px"><option value="1024">KB</option><option value="1048576">MB</option></select></div></label>
  </div>`);
  const grayRow = el(`<label class="check"><input type="checkbox" id="cGray"> Black &amp; white (smaller, good for scanned documents)</label>`);
  const info = el('<p class="hint"></p>');
  function sync() {
    targetBox.style.display = level === 'target' ? '' : 'none';
    grayRow.style.display = level === 'lossless' ? 'none' : '';
    info.textContent = level === 'lossless'
      ? 'Keeps text sharp and selectable. It only removes waste (unused objects, metadata), so savings are usually small.'
      : 'Pages are re-drawn as compressed images. This shrinks scanned and photo-heavy PDFs a lot, but text is no longer selectable.';
  }
  sync();

  const go = el(`<button class="btn primary" type="button">${icon('minimize-2', 20)} Compress PDF</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(levelSeg, targetBox, grayRow, info, actions, prog.el);

  async function rasterize(doc, dpi, q, gray, p, from, to) {
    const { PDFDocument } = await libs.pdfLib();
    const outDoc = await PDFDocument.create();
    for (let n = 1; n <= doc.numPages; n++) {
      p.set(from + (to - from) * (n - 1) / doc.numPages, `Compressing page ${n} of ${doc.numPages}…`);
      await tick();
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const { canvas } = await renderPage(doc, n, dpi / 72);
      if (gray) {
        const ctx = canvas.getContext('2d'); const id = ctx.getImageData(0, 0, canvas.width, canvas.height); const d = id.data;
        for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; d[i] = d[i + 1] = d[i + 2] = l; }
        ctx.putImageData(id, 0, 0);
      }
      const jpg = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', q)).arrayBuffer());
      canvas.width = canvas.height = 0;
      const img = await outDoc.embedJpg(jpg);
      const pg = outDoc.addPage([vp1.width, vp1.height]);
      pg.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    }
    return savePdf(outDoc);
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const name = `${baseName(file.name)} - compressed.pdf`;
    const gray = grayRow.querySelector('input').checked;
    let blob, note = '';
    if (level === 'lossless') {
      p.set(0.3, 'Optimizing…');
      const d = await loadPdfLib(file);
      d.setProducer('FileKosh'); d.setCreator('FileKosh');
      ['setTitle', 'setAuthor', 'setSubject', 'setKeywords'].forEach(m => { try { d[m](m === 'setKeywords' ? [] : ''); } catch (e) {} });
      blob = await savePdf(d);
    } else {
      const doc = await openPdf(file);
      try {
        if (level === 'target') {
          const max = (+targetBox.querySelector('#cT').value || 500) * +targetBox.querySelector('#cU').value;
          // Try progressively stronger settings until it fits.
          const steps = [[150, 0.7], [120, 0.6], [100, 0.5], [85, 0.42], [72, 0.35], [60, 0.3], [50, 0.25], [40, 0.2]];
          for (let s = 0; s < steps.length; s++) {
            const [dpi, q] = steps[s];
            blob = await rasterize(doc, dpi, q, gray, p, s / steps.length, (s + 1) / steps.length);
            if (blob.size <= max) break;
          }
          if (blob.size > max) note = `Smallest possible was ${fmtBytes(blob.size)}`;
        } else {
          const L = LEVELS[level];
          blob = await rasterize(doc, L.dpi, L.q, gray, p, 0, 0.97);
        }
      } finally { doc.destroy(); }
    }
    if (blob.size >= file.size) {
      p.set(1, 'This PDF is already well compressed. Your original is smaller, so keep that one. Try “Strong” or “Black & white” for more.');
      showResults(out, [{ blob, name, before: file.size, note: 'not smaller than the original' }]);
      return;
    }
    p.set(1, `Saved ${Math.round((1 - blob.size / file.size) * 100)}%.`);
    showResults(out, [{ blob, name, before: file.size, note }]);
  }));

  root.append(picker, opts, out);
}
