import { panel, progress, runJob, showResults, el, seg, baseName, tick, libs } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, renderPage, canvasToBlob, isPdf } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';

export async function render(root) {
  let file = null;
  const out = el('<div></div>');
  const prog = progress();
  const opts = panel('Conversion mode');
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

  let mode = 'text';
  const info = el('<p class="hint"></p>');
  const modeSeg = seg([{ value: 'text', label: 'Editable text' }, { value: 'both', label: 'Text + page pictures' }, { value: 'image', label: 'Exact look (pictures)' }], mode, v => { mode = v; sync(); });
  const sync = () => {
    info.textContent = {
      text: 'Rebuilds paragraphs, headings and alignment so you can edit everything. Fonts, tables and pictures are not kept.',
      both: 'Editable text for each page, followed by a picture of the original page for reference.',
      image: 'Each page becomes a full-page picture in Word. Looks identical, but the text is not editable. Good for scanned PDFs.',
    }[mode];
  };
  sync();
  const go = el(`<button class="btn primary" type="button">${icon('file-type', 20)} Convert to Word</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  opts.append(modeSeg, info, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const D = await libs.docx();
    const doc = await openPdf(file);
    const sections = [];
    let textChars = 0;
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        p.set((n - 1) / doc.numPages, `Converting page ${n} of ${doc.numPages}…`);
        await tick();
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 1, rotation: page.rotate });
        const pageSize = { width: Math.round(vp.width * 20), height: Math.round(vp.height * 20) };
        const children = [];
        if (mode !== 'image') {
          const paras = await extractParagraphs(page, vp);
          for (const para of paras) {
            textChars += para.text.length;
            children.push(new D.Paragraph({
              alignment: para.center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT,
              spacing: { after: Math.round(para.size * 6) },
              heading: para.heading === 1 ? D.HeadingLevel.HEADING_1 : para.heading === 2 ? D.HeadingLevel.HEADING_2 : undefined,
              children: [new D.TextRun({ text: para.text, size: Math.round(para.size * 2), bold: para.heading > 0, font: 'Calibri' })],
            }));
          }
        }
        if (mode !== 'text') {
          const { canvas } = await renderPage(doc, n, 150 / 72);
          const data = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.85)).arrayBuffer());
          const full = mode === 'image';
          // Width in px at 96 DPI.
          const wpx = full ? vp.width * 96 / 72 : Math.min(600, vp.width * 96 / 72 - 96 * 2);
          if (!full && children.length) children.push(new D.Paragraph({ children: [new D.PageBreak()] }));
          children.push(new D.Paragraph({ children: [new D.ImageRun({ type: 'jpg', data, transformation: { width: wpx, height: wpx * canvas.height / canvas.width } })] }));
          canvas.width = canvas.height = 0;
        }
        if (!children.length) children.push(new D.Paragraph(''));
        sections.push({
          properties: { page: { size: pageSize, margin: mode === 'image' ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: 1080, right: 1080, bottom: 1080, left: 1080 } } },
          children,
        });
      }
    } finally { doc.destroy(); }
    p.set(0.97, 'Writing .docx…');
    const docx = new D.Document({ creator: 'FileKosh', sections });
    const blob = await D.Packer.toBlob(docx);
    p.set(1, mode !== 'image' && textChars < 20 ? 'Almost no text was found. This looks like a scanned PDF: use “Exact look”, or the OCR tool to get the text.' : 'Done.');
    showResults(out, [{ blob, name: `${baseName(file.name)}.docx` }]);
  }));

  root.append(picker, opts, out);
}

// Group PDF.js text items into lines, then lines into paragraphs.
export async function extractParagraphs(page, vp) {
  const tc = await page.getTextContent();
  const items = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim() && !it.hasEOL) { if (it.str === ' ' && items.length) items[items.length - 1].str += ' '; continue; }
    const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    items.push({ str: it.str, x, y, w: it.width, size });
  }
  if (!items.length) return [];
  // Lines: sort by baseline, merge items whose baselines are close.
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const ln = lines[lines.length - 1];
    if (ln && Math.abs(ln.y - it.y) < Math.max(2, it.size * 0.45)) ln.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  for (const ln of lines) {
    ln.items.sort((a, b) => a.x - b.x);
    let text = '', prevEnd = null;
    for (const it of ln.items) {
      if (prevEnd != null && it.x - prevEnd > it.size * 0.18 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
      text += it.str; prevEnd = it.x + it.w;
    }
    ln.text = text.replace(/\s+/g, ' ').trim();
    ln.x = ln.items[0].x; ln.end = prevEnd;
    ln.size = Math.max(...ln.items.map(i => i.size));
  }
  const sizes = lines.map(l => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 11;
  const paras = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.text) continue;
    const prev = lines[i - 1];
    const gap = prev ? ln.y - prev.y : 0;
    const center = Math.abs((ln.x + ln.end) / 2 - vp.width / 2) < vp.width * 0.06 && (ln.end - ln.x) < vp.width * 0.65 && ln.x > vp.width * 0.15;
    const heading = ln.size > body * 1.6 ? 1 : ln.size > body * 1.2 ? 2 : 0;
    const startsList = /^([•\-–*]|\d+[.)]|[a-z][.)])\s/i.test(ln.text);
    const newPara = !cur || gap > Math.max(ln.size, prev.size) * 1.65 || Math.abs(ln.size - cur.size) > 1 || heading !== cur.heading
      || center !== cur.center || startsList || (ln.x - cur.x > ln.size * 1.5) || /[.:?!]$/.test(cur.lastText) && ln.x > cur.x + ln.size;
    if (newPara) { cur = { text: ln.text, size: ln.size, heading, center, x: ln.x, lastText: ln.text }; paras.push(cur); }
    else {
      cur.text = cur.text.endsWith('-') && /[a-z]$/i.test(cur.text.slice(-2, -1)) ? cur.text.slice(0, -1) + ln.text : cur.text + ' ' + ln.text;
      cur.lastText = ln.text;
    }
  }
  return paras;
}
