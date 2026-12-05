import { panel, progress, runJob, showResults, el, seg, baseName, libs, parseRanges, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, isPdf, hexToRgb, isWinAnsi, textToPng, thumb, canvasToBlob } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';
import { loadImage, imageToCanvas } from '../lib/image.js';

export async function render(root) {
  let file = null, total = 0, logo = null;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Watermark');
  opts.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      file = f; out.innerHTML = '';
      if (!f) { opts.style.display = 'none'; return; }
      const d = await openPdf(f); total = d.numPages; picker.info(`${total} pages`);
      pageCanvas = await thumb(d, 1, 260); d.destroy();
      opts.style.display = ''; preview();
    },
  });
  let pageCanvas = null;

  let kind = 'text';
  const kindSeg = seg([{ value: 'text', label: 'Text' }, { value: 'image', label: 'Image / logo' }], kind, v => { kind = v; sync(); preview(); });
  const textBox = el(`<div class="opts" style="margin-top:14px">
    <label class="field" style="grid-column:1/-1"><span>Text</span><input type="text" id="wText" value="CONFIDENTIAL"></label>
    <label class="field"><span>Colour</span><input type="color" id="wColor" value="#e5484d"></label>
    <label class="field"><span>Font size</span><input type="number" id="wSize" value="60" min="8" max="300"></label>
  </div>`);
  const imgBox = el(`<div style="margin-top:14px"><label class="btn small">${icon('image-plus', 16)} Choose logo image<input type="file" accept="image/*" hidden id="wImg"></label> <span class="hint" id="wImgName"></span>
    <label class="field" style="margin-top:12px;max-width:260px"><span>Logo width (% of page)</span><input type="range" id="wImgW" min="5" max="100" value="40"></label></div>`);
  const common = el(`<div class="opts" style="margin-top:14px">
    <label class="field"><span>Opacity: <b id="wOpV">25%</b></span><input type="range" id="wOp" min="5" max="100" value="25"></label>
    <label class="field"><span>Angle: <b id="wAngV">45°</b></span><input type="range" id="wAng" min="-90" max="90" value="45"></label>
    <label class="field"><span>Layout</span><select id="wLayout"><option value="center">Once, in the centre</option><option value="tile">Repeated (tiled)</option></select></label>
    <label class="field"><span>Only these pages (optional)</span><input type="text" id="wPages" placeholder="all pages"></label>
  </div>`);
  const prevWrap = el('<div style="display:flex;justify-content:center;margin:14px 0"><canvas id="wPrev" style="box-shadow:var(--shadow);border-radius:6px;max-width:100%"></canvas></div>');
  const go = el(`<button class="btn primary" type="button">${icon('stamp', 20)} Add watermark</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(kindSeg, textBox, imgBox, common, prevWrap, actions, prog.el);

  const q = s => opts.querySelector(s);
  function sync() { textBox.style.display = kind === 'text' ? '' : 'none'; imgBox.style.display = kind === 'image' ? '' : 'none'; }
  sync();
  q('#wImg').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { logo = imageToCanvas(await loadImage(f)); q('#wImgName').textContent = f.name; preview(); } catch (err) { toast(err.userMessage || 'Could not open that image.'); }
  });
  opts.addEventListener('input', () => { q('#wOpV').textContent = q('#wOp').value + '%'; q('#wAngV').textContent = q('#wAng').value + '°'; preview(); });

  // Draw the watermark on a canvas sized like the page (used for preview only).
  function preview() {
    if (!pageCanvas) return;
    const c = q('#wPrev'); c.width = pageCanvas.width; c.height = pageCanvas.height;
    c.style.width = Math.min(260, pageCanvas.width) + 'px';
    const x = c.getContext('2d'); x.drawImage(pageCanvas, 0, 0);
    const pts = c.width / 595; // approx px per PDF point for A4-ish width
    x.globalAlpha = +q('#wOp').value / 100;
    const ang = -q('#wAng').value * Math.PI / 180;
    const stamp = (cx, cy) => {
      x.save(); x.translate(cx, cy); x.rotate(ang);
      if (kind === 'text') {
        x.fillStyle = q('#wColor').value; x.font = `700 ${(+q('#wSize').value || 60) * pts}px Inter, sans-serif`;
        x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(q('#wText').value, 0, 0);
      } else if (logo) {
        const w = c.width * q('#wImgW').value / 100, h = w * logo.height / logo.width;
        x.drawImage(logo, -w / 2, -h / 2, w, h);
      }
      x.restore();
    };
    if (q('#wLayout').value === 'tile') {
      const step = Math.max(c.width, c.height) / 3;
      for (let yy = step / 2; yy < c.height + step; yy += step) for (let xx = step / 2; xx < c.width + step; xx += step) stamp(xx, yy);
    } else stamp(c.width / 2, c.height / 2);
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const PDFLib = await libs.pdfLib();
    const { degrees } = PDFLib;
    const d = await loadPdfLib(file);
    const opacity = +q('#wOp').value / 100, angle = +q('#wAng').value;
    const tile = q('#wLayout').value === 'tile';
    const only = q('#wPages').value.trim() ? new Set(parseRanges(q('#wPages').value, total).flat()) : null;
    let draw;
    if (kind === 'text') {
      const text = q('#wText').value.trim(); if (!text) { toast('Type the watermark text first.'); return; }
      const size = +q('#wSize').value || 60, color = hexToRgb(PDFLib, q('#wColor').value);
      if (isWinAnsi(text)) {
        const font = await d.embedFont(PDFLib.StandardFonts.HelveticaBold);
        const tw = font.widthOfTextAtSize(text, size), th = font.heightAtSize(size) * 0.7;
        draw = (page, cx, cy) => {
          // Rotate around the text centre.
          const a = angle * Math.PI / 180;
          const x = cx - (tw / 2) * Math.cos(a) + (th / 2) * Math.sin(a);
          const y = cy - (tw / 2) * Math.sin(a) - (th / 2) * Math.cos(a);
          page.drawText(text, { x, y, size, font, color, opacity, rotate: degrees(angle) });
        };
      } else {
        const png = await textToPng(text, { size, color: q('#wColor').value, bold: true });
        const img = await d.embedPng(png.bytes);
        draw = (page, cx, cy) => drawCentered(page, img, png.width, png.height, cx, cy);
      }
    } else {
      if (!logo) { toast('Choose a logo image first.'); return; }
      const img = await d.embedPng(new Uint8Array(await (await canvasToBlob(logo, 'image/png')).arrayBuffer()));
      draw = (page, cx, cy) => { const w = page.getSize().width * q('#wImgW').value / 100; drawCentered(page, img, w, w * logo.height / logo.width, cx, cy); };
    }
    function drawCentered(page, img, w, h, cx, cy) {
      const a = angle * Math.PI / 180;
      const x = cx - (w / 2) * Math.cos(a) + (h / 2) * Math.sin(a);
      const y = cy - (w / 2) * Math.sin(a) - (h / 2) * Math.cos(a);
      page.drawImage(img, { x, y, width: w, height: h, opacity, rotate: degrees(angle) });
    }
    d.getPages().forEach((page, i) => {
      if (only && !only.has(i)) return;
      const { width: W, height: H } = page.getSize();
      const box = page.getCropBox();
      if (tile) {
        const step = Math.max(W, H) / 3;
        for (let y = step / 2; y < H + step; y += step) for (let x = step / 2; x < W + step; x += step) draw(page, box.x + x, box.y + y);
      } else draw(page, box.x + box.width / 2, box.y + box.height / 2);
    });
    p.set(0.9, 'Saving…');
    const blob = await savePdf(d);
    p.set(1, 'Done.');
    showResults(out, [{ blob, name: `${baseName(file.name)} - watermarked.pdf` }]);
  }));

  root.append(picker, opts, out);
}
