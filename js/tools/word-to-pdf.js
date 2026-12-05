import { panel, progress, runJob, showResults, el, seg, baseName, tick, libs, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { canvasToBlob, savePdf } from '../lib/pdf.js';
import { singlePicker } from '../lib/pick.js';

const PAGE = { a4: { w: 794, h: 1123, pt: [595.28, 841.89] }, letter: { w: 816, h: 1056, pt: [612, 792] } }; // CSS px at 96 DPI
const MARGIN = 72; // 0.75 inch

export async function render(root) {
  let file = null;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Options');
  opts.style.display = 'none';
  const previewBox = el('<div style="display:none;margin-top:14px"><div class="field"><span>Preview of the text found</span></div><div class="wprev" style="max-height:260px;overflow:auto;border:1px solid var(--border);border-radius:12px;padding:14px;background:#fff;color:#111;font-size:13px"></div></div>');

  const picker = singlePicker({
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', title: 'Choose a Word file (.docx)',
    filter: f => /\.docx$/i.test(f.name), wrongType: 'Please choose a .docx file. Old .doc files: open in Word or Google Docs and save as .docx first.',
    onFile: async f => {
      file = f; out.innerHTML = ''; previewBox.style.display = 'none';
      if (!f) { opts.style.display = 'none'; return; }
      opts.style.display = '';
      html = null;
      try {
        await getHtml();
        previewBox.querySelector('.wprev').innerHTML = html;
        previewBox.style.display = '';
      } catch (e) { toast('Could not read this Word file.'); throw e; }
    },
  });

  let html = null, warnings = [];
  async function getHtml() {
    if (html) return html;
    const mammoth = await libs.mammoth();
    const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => h2:fresh"] });
    html = sanitizeHtml(r.value); warnings = r.messages;
    return html;
  }

  let size = 'a4';
  const go = el(`<button class="btn primary" type="button">${icon('file-output', 20)} Convert to PDF</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(el('<div class="field"><span>Page size</span></div>'), seg([{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }], size, v => size = v),
    el(`<div class="note">${icon('sparkles', 18)}<span>Text, headings, lists, tables and pictures are kept. Exact Word fonts, headers/footers and page breaks may differ slightly.</span></div>`),
    previewBox, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    p.set(0.05, 'Reading document…');
    const content = await getHtml();
    const html2canvas = await libs.html2canvas();
    const P = PAGE[size];
    const inner = P.w - 2 * MARGIN, pageInner = P.h - 2 * MARGIN;
    const host = el(`<div style="position:absolute;left:-10000px;top:0;width:${P.w}px;background:#fff;color:#111"></div>`);
    host.innerHTML = `<style>
      .wd { width:${inner}px; padding:1px ${MARGIN}px 24px; font: 11pt/1.45 Calibri, Carlito, Arial, "Noto Sans Devanagari", "Nirmala UI", Mangal, sans-serif; color:#111; overflow-wrap:anywhere; }
      .wd h1 { font-size: 20pt; margin: 0 0 10pt; } .wd h2 { font-size: 16pt; margin: 14pt 0 8pt; } .wd h3 { font-size: 13pt; margin: 12pt 0 6pt; }
      .wd p { margin: 0 0 8pt; } .wd ul, .wd ol { margin: 0 0 8pt; padding-left: 24pt; }
      .wd table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; } .wd td, .wd th { border: 1px solid #999; padding: 4pt 6pt; vertical-align: top; }
      .wd img { max-width: 100%; height: auto; } .wd a { color: #1d4ed8; }
    </style><div class="wd">${content || '<p></p>'}</div>`;
    document.body.appendChild(host);
    try {
      await Promise.all([...host.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
      p.set(0.2, 'Laying out pages…'); await tick();
      const scale = 2;
      const wd = host.querySelector('.wd');
      const canvas = await html2canvas(wd, { scale, backgroundColor: '#ffffff', logging: false, useCORS: false, width: wd.offsetWidth, height: wd.scrollHeight, windowWidth: P.w + 40, windowHeight: wd.scrollHeight + 200, scrollX: 0, scrollY: 0 });
      const breaks = findBreaks(canvas, pageInner * scale);
      const { PDFDocument } = await libs.pdfLib();
      const d = await PDFDocument.create();
      const ptPerPx = P.pt[0] / P.w;
      for (let i = 0; i < breaks.length - 1; i++) {
        p.set(0.3 + 0.65 * i / breaks.length, `Page ${i + 1}…`); await tick();
        const y0 = breaks[i], y1 = breaks[i + 1];
        const c = document.createElement('canvas'); c.width = canvas.width; c.height = y1 - y0;
        c.getContext('2d').drawImage(canvas, 0, y0, canvas.width, y1 - y0, 0, 0, canvas.width, y1 - y0);
        const img = await d.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()));
        const page = d.addPage(P.pt);
        const wPt = P.pt[0], hPt = (c.height / scale) * ptPerPx;
        page.drawImage(img, { x: 0, y: P.pt[1] - MARGIN * ptPerPx - hPt, width: wPt, height: hPt });
      }
      p.set(0.97, 'Saving…');
      const blob = await savePdf(d);
      p.set(1, `Created ${breaks.length - 1} page${breaks.length > 2 ? 's' : ''}.`);
      showResults(out, [{ blob, name: `${baseName(file.name)}.pdf`, note: `${breaks.length - 1} pages` }]);
    } finally { host.remove(); }
  }));

  root.append(picker, opts, out);
}

// Choose page cut positions, preferring blank rows so lines of text aren't sliced.
function findBreaks(canvas, pageH) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height;
  const breaks = [0];
  let y = 0;
  while (H - y > pageH) {
    let cut = Math.floor(y + pageH);
    const minCut = Math.floor(y + pageH * 0.75);
    const step = 2;
    const band = ctx.getImageData(0, minCut, W, cut - minCut).data;
    for (let r = cut - minCut - 1; r >= 0; r -= step) {
      let blank = true;
      for (let x = 0; x < W; x += 3) { const i = (r * W + x) * 4; if (band[i] < 245 || band[i + 1] < 245 || band[i + 2] < 245) { blank = false; break; } }
      if (blank) { cut = minCut + r; break; }
    }
    breaks.push(cut); y = cut;
  }
  breaks.push(H);
  return breaks;
}

// The .docx may come from anyone. Keep only harmless formatting tags, safe link targets
// (http, https, mailto, #) and embedded data images; drop everything else.
const TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUB', 'SUP', 'UL', 'OL', 'LI',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'A', 'IMG', 'BR', 'BLOCKQUOTE', 'PRE', 'CODE', 'SPAN', 'DIV', 'HR']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT']);
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><body>${html}</body>`, 'text/html');
  for (const node of [...doc.body.querySelectorAll('*')].reverse()) {
    if (DROP.has(node.tagName)) { node.remove(); continue; }
    if (!TAGS.has(node.tagName)) { node.replaceWith(...node.childNodes); continue; }
    for (const a of [...node.attributes]) {
      const n = a.name.toLowerCase(), v = a.value.trim();
      const keep = (node.tagName === 'A' && n === 'href' && /^(https?:|mailto:|#)/i.test(v))
        || (node.tagName === 'IMG' && n === 'src' && /^data:image\/(png|jpe?g|gif|webp|bmp);/i.test(v))
        || (node.tagName === 'IMG' && n === 'alt')
        || ((node.tagName === 'TD' || node.tagName === 'TH') && (n === 'colspan' || n === 'rowspan') && /^\d{1,3}$/.test(v));
      if (!keep) node.removeAttribute(a.name);
    }
    if (node.tagName === 'A') { node.setAttribute('rel', 'noopener noreferrer'); node.setAttribute('target', '_blank'); }
    if (node.tagName === 'IMG' && !node.hasAttribute('src')) node.remove();
  }
  return doc.body.innerHTML;
}
