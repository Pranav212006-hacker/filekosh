import { dropzone, fileList, panel, progress, runJob, showResults, el, toast, tick, libs } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isPdf, loadPdfLib, savePdf, openPdf, thumb, canvasToBlob } from '../lib/pdf.js';
import { isImage, loadImage, imageToCanvas } from '../lib/image.js';

export async function render(root) {
  const files = [];
  const thumbs = new WeakMap();
  const pick = panel();
  const listBox = el('<div></div>');
  const opts = panel('Options');
  const out = el('<div></div>');
  const prog = progress();

  const add = list => {
    files.push(...list);
    drawList();
  };
  pick.appendChild(dropzone({
    multiple: true, accept: 'application/pdf,.pdf,image/*,.heic',
    title: 'Choose PDF files', hint: 'Select 2 or more. You can add images too, and they become pages.',
    filter: f => isPdf(f) || isImage(f), onFiles: add,
  }));

  function drawList() {
    listBox.innerHTML = '';
    if (!files.length) { opts.style.display = 'none'; return; }
    opts.style.display = '';
    listBox.appendChild(fileList(files, {
      reorder: true, onChange: drawList,
      thumb: async f => {
        if (thumbs.has(f)) return thumbs.get(f);
        let url = null;
        if (isPdf(f)) { const d = await openPdf(f); url = URL.createObjectURL(await canvasToBlob(await thumb(d, 1, 60))); d.destroy(); }
        else if (isImage(f)) url = URL.createObjectURL(f);
        thumbs.set(f, url); return url;
      },
    }));
    listBox.appendChild(dropzone({ multiple: true, compact: true, accept: 'application/pdf,.pdf,image/*,.heic', title: 'Add more files', hint: '', filter: f => isPdf(f) || isImage(f), onFiles: add }));
    go.disabled = files.length < 1;
  }

  opts.insertAdjacentHTML('beforeend', `<div class="opts">
    <label class="field"><span>File name</span><input type="text" id="mName" value="merged.pdf"></label>
  </div>
  <label class="check"><input type="checkbox" id="mBlank"> Add a blank page after each file with an odd number of pages (for double-sided printing)</label>`);
  const actions = el('<div class="actions"></div>');
  const go = el(`<button class="btn primary" type="button">${icon('file-stack', 20)} Merge PDFs</button>`);
  actions.appendChild(go); opts.appendChild(actions); opts.appendChild(prog.el);
  opts.style.display = 'none';

  go.addEventListener('click', () => runJob(go, prog, async p => {
    if (files.length < 2 && !files.some(f => !isPdf(f))) toast('Tip: add at least 2 files to merge.');
    const { PDFDocument, PageSizes } = await libs.pdfLib();
    const outDoc = await PDFDocument.create();
    const blank = opts.querySelector('#mBlank').checked;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      p.set(i / files.length, `Adding ${f.name} (${i + 1} of ${files.length})…`);
      await tick();
      let added = 0;
      if (isPdf(f)) {
        const src = await loadPdfLib(f);
        const pages = await outDoc.copyPages(src, src.getPageIndices());
        pages.forEach(pg => outDoc.addPage(pg));
        added = pages.length;
      } else {
        const img = await loadImage(f);
        const c = imageToCanvas(img);
        const isPng = /png/.test(f.type);
        const bytes = new Uint8Array(await (await canvasToBlob(c, isPng ? 'image/png' : 'image/jpeg', 0.92)).arrayBuffer());
        const emb = isPng ? await outDoc.embedPng(bytes) : await outDoc.embedJpg(bytes);
        // Fit on A4, same orientation as the picture.
        let [pw, ph] = PageSizes.A4; if (c.width > c.height) [pw, ph] = [ph, pw];
        const s = Math.min((pw - 40) / c.width, (ph - 40) / c.height, 1);
        const page = outDoc.addPage([pw, ph]);
        page.drawImage(emb, { x: (pw - c.width * s) / 2, y: (ph - c.height * s) / 2, width: c.width * s, height: c.height * s });
        added = 1;
      }
      if (blank && added % 2 === 1 && i < files.length - 1) {
        const last = outDoc.getPage(outDoc.getPageCount() - 1).getSize();
        outDoc.addPage([last.width, last.height]);
      }
    }
    p.set(0.95, 'Saving…');
    const blob = await savePdf(outDoc);
    let name = opts.querySelector('#mName').value.trim() || 'merged.pdf';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    p.set(1, `Merged ${files.length} files into ${outDoc.getPageCount()} pages.`);
    showResults(out, [{ blob, name, note: `${outDoc.getPageCount()} pages` }]);
  }));

  root.append(pick, listBox, opts, out);
}
