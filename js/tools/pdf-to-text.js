import { renameField, panel, progress, runJob, el, download, toast, baseName, tick } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, isPdf } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';
import { extractParagraphs } from './pdf-to-word.js';

export async function render(root) {
  let file = null;
  const out = el('<div></div>');
  const prog = progress();
  const box = panel();
  box.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: 'Choose a PDF', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      file = f; out.innerHTML = '';
      if (!f) { box.style.display = 'none'; return; }
      const d = await openPdf(f); picker.info(`${d.numPages} pages`); d.destroy();
      box.style.display = '';
      go.click();
    },
  });
  box.insertAdjacentHTML('beforeend', `<label class="check"><input type="checkbox" id="ptPages" checked> Mark where each page starts</label>`);
  const go = el(`<button class="btn primary" type="button">${icon('file-text', 20)} Extract text</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const doc = await openPdf(file);
    const parts = [];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        p.set((n - 1) / doc.numPages, `Reading page ${n} of ${doc.numPages}…`); if (n % 5 === 0) await tick();
        const page = await doc.getPage(n);
        const paras = await extractParagraphs(page, page.getViewport({ scale: 1, rotation: page.rotate }));
        const txt = paras.map(x => x.text).join('\n\n');
        parts.push(box.querySelector('#ptPages').checked ? `--- Page ${n} ---\n${txt}` : txt);
      }
    } finally { doc.destroy(); }
    const text = parts.join('\n\n').trim();
    const chars = text.replace(/--- Page \d+ ---/g, '').trim().length;
    p.set(1, chars < 20 ? 'No text layer found. This is probably a scanned PDF. Use “Image to text (OCR)” instead.' : `Found ${chars.toLocaleString()} characters.`);
    out.innerHTML = '';
    const pnl = el(`<div class="panel"><h2>Text</h2><label class="field"><span class="sr">Extracted text</span><textarea style="min-height:300px"></textarea></label>
      <div class="actions"><button class="btn primary" type="button" data-a="copy">${icon('copy', 20)} Copy text</button><button class="btn" type="button" data-a="dl">${icon('download', 20)} Save as .txt</button>
      ${chars < 20 ? `<a class="btn" href="#/ocr">${icon('scan-text', 20)} Open OCR tool</a>` : ''}</div></div>`);
    const ta = pnl.querySelector('textarea'); ta.value = text;
    pnl.querySelector('[data-a="copy"]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(ta.value); } catch (e) { ta.select(); document.execCommand('copy'); } toast('Copied.'); });
    const fileItem = { name: `${baseName(file.name)}.txt` };
    const nameRow = el('<div class="field" style="margin-top:12px"><span>File name</span></div>'); nameRow.appendChild(renameField(fileItem));
    pnl.querySelector('.actions').before(nameRow);
    pnl.querySelector('[data-a="dl"]').addEventListener('click', () => download(new Blob([ta.value], { type: 'text/plain;charset=utf-8' }), fileItem.name));
    out.appendChild(pnl);
  }));

  root.append(picker, box, out);
}
