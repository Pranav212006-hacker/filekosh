import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, tick, libs, imageThumb, onPaste } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { canvasToBlob, savePdf } from '../lib/pdf.js';
import { isImage, isHeic, loadImage, imageToCanvas, scaleCanvas, dims } from '../lib/image.js';

const SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28] };

export async function render(root) {
  const files = [];
  const pick = panel();
  const listBox = el('<div></div>');
  const opts = panel('Page setup');
  const out = el('<div></div>');
  const prog = progress();
  opts.style.display = 'none';

  const add = list => { files.push(...list); draw(); };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose images', hint: 'JPG, PNG, WEBP, HEIC… Each image becomes a page.', filter: isImage, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(isImage)));

  function draw() {
    listBox.innerHTML = '';
    opts.style.display = files.length ? '' : 'none';
    if (!files.length) return;
    listBox.appendChild(fileList(files, { reorder: true, onChange: draw, thumb: f => isHeic(f) ? null : imageThumb(f) }));
    listBox.appendChild(dropzone({ multiple: true, compact: true, accept: 'image/*,.heic,.heif', title: 'Add more images', hint: '', filter: isImage, onFiles: add }));
  }

  let size = 'a4', orient = 'auto', margin = 'small', fit = 'fit';
  opts.append(
    el('<div class="field"><span>Page size</span></div>'),
    seg([{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }, { value: 'legal', label: 'Legal' }, { value: 'a5', label: 'A5' }, { value: 'image', label: 'Same as image' }], size, v => size = v),
    el('<div class="field" style="margin-top:14px"><span>Orientation</span></div>'),
    seg([{ value: 'auto', label: 'Auto (match image)' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }], orient, v => orient = v),
    el('<div class="field" style="margin-top:14px"><span>Margin</span></div>'),
    seg([{ value: 'none', label: 'None' }, { value: 'small', label: 'Small' }, { value: 'big', label: 'Big' }], margin, v => margin = v),
    el('<div class="field" style="margin-top:14px"><span>Image placement</span></div>'),
    seg([{ value: 'fit', label: 'Fit whole image' }, { value: 'fill', label: 'Fill page (may crop)' }], fit, v => fit = v),
    el(`<div class="opts" style="margin-top:14px">
      <label class="field"><span>File size</span><select id="ipQ"><option value="0.92">High quality</option><option value="0.8" selected>Balanced</option><option value="0.6">Smaller file</option></select></label>
      <label class="field"><span>File name</span><input type="text" id="ipName" value="images.pdf"></label></div>`),
  );
  const go = el(`<button class="btn primary" type="button">${icon('images', 20)} Create PDF</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const { PDFDocument } = await libs.pdfLib();
    const d = await PDFDocument.create();
    const q = +opts.querySelector('#ipQ').value;
    const m = { none: 0, small: 20, big: 48 }[margin];
    for (let i = 0; i < files.length; i++) {
      p.set(i / files.length, `Adding image ${i + 1} of ${files.length}…`);
      await tick();
      const img = await loadImage(files[i]);
      let { w, h } = dims(img);
      // Keep pages reasonable: cap the longest side at ~3000px.
      let c = imageToCanvas(img);
      const cap = 3000 / Math.max(w, h);
      if (cap < 1) { c = scaleCanvas(c, w * cap, h * cap); w = c.width; h = c.height; }
      const png = /png|gif/.test(files[i].type) && q >= 0.9;
      const bytes = new Uint8Array(await (await canvasToBlob(c, png ? 'image/png' : 'image/jpeg', q)).arrayBuffer());
      const emb = png ? await d.embedPng(bytes) : await d.embedJpg(bytes);
      let pw, ph;
      if (size === 'image') { pw = w * 0.75 + 2 * m; ph = h * 0.75 + 2 * m; } // 96 px per inch → points
      else {
        [pw, ph] = SIZES[size];
        const land = orient === 'landscape' || (orient === 'auto' && w > h);
        if (land) [pw, ph] = [ph, pw];
      }
      const page = d.addPage([pw, ph]);
      const bw = pw - 2 * m, bh = ph - 2 * m;
      const s = fit === 'fill' ? Math.max(bw / w, bh / h) : Math.min(bw / w, bh / h);
      const dw = w * s, dh = h * s;
      page.drawImage(emb, { x: m + (bw - dw) / 2, y: m + (bh - dh) / 2, width: dw, height: dh });
    }
    p.set(0.96, 'Saving…');
    const blob = await savePdf(d);
    let name = opts.querySelector('#ipName').value.trim() || 'images.pdf';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    p.set(1, `Created a ${files.length}-page PDF.`);
    showResults(out, [{ blob, name, note: `${files.length} pages` }]);
  }));

  root.append(pick, listBox, opts, out);
}
