import { panel, progress, runJob, showResults, el, baseName, libs, parseRanges } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, isPdf, hexToRgb, thumb } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';

const POS = [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']];

export async function render(root) {
  let file = null, total = 0;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Number style');
  opts.style.display = 'none';
  const previewBox = el('<div style="display:flex;justify-content:center;margin-bottom:14px"></div>');

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      file = f; out.innerHTML = ''; previewBox.innerHTML = '';
      if (!f) { opts.style.display = 'none'; return; }
      const d = await openPdf(f); total = d.numPages; picker.info(`${total} pages`);
      const c = await thumb(d, 1, 220); d.destroy();
      const wrap = el('<div class="stage" style="box-shadow:var(--shadow);border-radius:6px;overflow:hidden"></div>');
      c.style.width = '220px'; c.style.height = 'auto';
      wrap.append(c, el('<span id="pnPrev" style="position:absolute;font-weight:600;color:#000;white-space:nowrap"></span>'));
      previewBox.appendChild(wrap);
      opts.style.display = ''; update();
    },
  });

  opts.insertAdjacentHTML('beforeend', `
    <div class="field" style="margin-bottom:14px"><span>Position</span>
      <div class="seg" id="pnPos" role="group" style="display:grid;grid-template-columns:repeat(3,1fr)">
        ${POS.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === 'bc'}">${l}</button>`).join('')}
      </div></div>
    <div class="opts">
      <label class="field"><span>Format</span><select id="pnFmt">
        <option value="{n}">1</option><option value="Page {n}">Page 1</option><option value="Page {n} of {t}">Page 1 of 10</option>
        <option value="{n} / {t}">1 / 10</option><option value="- {n} -">- 1 -</option></select></label>
      <label class="field"><span>Start counting at</span><input type="number" id="pnStart" value="1" min="0"></label>
      <label class="field"><span>Font size</span><input type="number" id="pnSize" value="11" min="6" max="48"></label>
      <label class="field"><span>Colour</span><input type="color" id="pnColor" value="#000000"></label>
      <label class="field"><span>Distance from edge (mm)</span><input type="number" id="pnMargin" value="10" min="2" max="60"></label>
      <label class="field"><span>Only these pages (optional)</span><input type="text" id="pnPages" placeholder="e.g. 2-"></label>
    </div>
    <label class="check"><input type="checkbox" id="pnSkip"> Don't number the first page (cover)</label>`);
  const go = el(`<button class="btn primary" type="button">${icon('hash', 20)} Add page numbers</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.prepend(previewBox);
  opts.append(actions, prog.el);

  let pos = 'bc';
  opts.querySelectorAll('#pnPos button').forEach(b => b.addEventListener('click', () => {
    pos = b.dataset.v; opts.querySelectorAll('#pnPos button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); update();
  }));
  opts.addEventListener('input', update);

  const q = s => opts.querySelector(s);
  function label(n) { return q('#pnFmt').value.replace('{n}', n).replace('{t}', total + (+q('#pnStart').value || 1) - 1); }
  function update() {
    const s = previewBox.querySelector('#pnPrev'); if (!s) return;
    const scale = 220 / 595;
    s.textContent = label(+q('#pnStart').value || 1);
    s.style.color = q('#pnColor').value;
    s.style.fontSize = Math.max(6, (+q('#pnSize').value || 11) * scale * 1.1) + 'px';
    const m = (+q('#pnMargin').value || 10) * 2.835 * scale + 'px';
    s.style.top = s.style.bottom = s.style.left = s.style.right = ''; s.style.transform = '';
    s.style[pos[0] === 't' ? 'top' : 'bottom'] = m;
    if (pos[1] === 'l') s.style.left = m; else if (pos[1] === 'r') s.style.right = m; else { s.style.left = '50%'; s.style.transform = 'translateX(-50%)'; }
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const PDFLib = await libs.pdfLib();
    const d = await loadPdfLib(file);
    const font = await d.embedFont(PDFLib.StandardFonts.Helvetica);
    const size = +q('#pnSize').value || 11, margin = (+q('#pnMargin').value || 10) * 2.835;
    const color = hexToRgb(PDFLib, q('#pnColor').value);
    const start = +q('#pnStart').value || 1;
    const only = q('#pnPages').value.trim() ? new Set(parseRanges(q('#pnPages').value, total).flat()) : null;
    const skipFirst = q('#pnSkip').checked;
    const pagesArr = d.getPages();
    pagesArr.forEach((page, i) => {
      if ((skipFirst && i === 0) || (only && !only.has(i))) return;
      const text = label(start + i);
      const tw = font.widthOfTextAtSize(text, size);
      const { width: W, height: H } = page.getSize();
      const rot = page.getRotation().angle % 360;
      // Work in the page's *visible* orientation, then map back for rotated pages.
      const vw = rot % 180 ? H : W, vh = rot % 180 ? W : H;
      let x = pos[1] === 'l' ? margin : pos[1] === 'r' ? vw - margin - tw : (vw - tw) / 2;
      let y = pos[0] === 't' ? vh - margin - size : margin;
      let px = x, py = y;
      if (rot === 90) { px = W - y; py = x; }
      else if (rot === 180) { px = W - x; py = H - y; }
      else if (rot === 270) { px = y; py = H - x; }
      const box = page.getCropBox ? page.getCropBox() : { x: 0, y: 0 };
      page.drawText(text, { x: px + box.x, y: py + box.y, size, font, color, rotate: PDFLib.degrees(rot) });
    });
    p.set(0.9, 'Saving…');
    const blob = await savePdf(d);
    p.set(1, 'Done.');
    showResults(out, [{ blob, name: `${baseName(file.name)} - numbered.pdf` }]);
  }));

  root.append(picker, opts, out);
}
