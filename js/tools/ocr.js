import { renameField, dropzone, fileList, panel, progress, runJob, el, download, toast, libs, imageThumb, onPaste, baseName } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, scaleCanvas } from '../lib/image.js';
import { isPdf, openPdf, renderPage } from '../lib/pdf.js';

const LANGS = [['eng', 'English'], ['hin', 'हिन्दी Hindi'], ['mar', 'मराठी Marathi']];

export async function render(root) {
  const files = [];
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('Languages in the picture');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const ok = f => isImage(f) || isPdf(f);
  const add = list => { files.push(...list); draw(); };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif,application/pdf,.pdf', title: 'Choose images or a scanned PDF', hint: 'Photos of documents, screenshots, scans', filter: ok, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(ok)));
  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) return;
    listBox.appendChild(fileList(files, { reorder: true, onChange: draw, thumb: f => isHeic(f) || isPdf(f) ? null : imageThumb(f) }));
  }

  box.insertAdjacentHTML('beforeend', `<div class="row">${LANGS.map(([c, l], i) => `<label class="check" style="margin-right:12px"><input type="checkbox" value="${c}" ${i === 0 ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <p class="hint">Language models are part of FileKosh (1–3 MB each, loaded the first time you use them). Nothing is uploaded.</p>`);
  const go = el(`<button class="btn primary" type="button">${icon('scan-text', 20)} Extract text</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const langs = [...box.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value);
    if (!langs.length) { toast('Pick at least one language.'); return; }
    // Build the list of page images first.
    const pages = [];
    for (const f of files) {
      if (isPdf(f)) {
        const doc = await openPdf(f);
        for (let n = 1; n <= doc.numPages; n++) pages.push({ label: `${f.name} · page ${n}`, get: async () => (await renderPage(doc, n, 2.2)).canvas });
      } else pages.push({ label: f.name, get: async () => { let c = imageToCanvas(await loadImage(f), '#fff'); const m = Math.max(c.width, c.height); if (m > 3500) c = scaleCanvas(c, c.width * 3500 / m, c.height * 3500 / m, '#fff'); return c; } });
    }
    const T = await libs.tesseract();
    const abs = s => new URL(s, document.baseURI).href;
    let stage = 'Starting…', pageNo = 0;
    p.set(0.02, 'Loading text recognition…');
    let failLoad;
    const loadFailed = new Promise((_, rej) => failLoad = rej);
    const worker = await Promise.race([loadFailed, T.createWorker(langs, 1, {
      workerPath: abs('vendor/tesseract/worker.min.js'),
      corePath: abs('vendor/tesseract/'),
      langPath: abs('vendor/tesseract/lang'),
      errorHandler: err => failLoad(Object.assign(new Error(String(err)), { userMessage: 'Text recognition could not start. Refresh the page and try again.' })),
      logger: m => {
        if (m.status === 'recognizing text') p.set((pageNo + m.progress) / pages.length, `Reading ${pages[pageNo]?.label || ''} (${pageNo + 1} of ${pages.length})…`);
        else if (/loading|initializ/i.test(m.status)) { stage = m.status; p.set(0.02 + 0.08 * (m.progress || 0), stage.replace(/^\w/, c => c.toUpperCase()) + '…'); }
      },
    })]);
    const results = [];
    try {
      for (pageNo = 0; pageNo < pages.length; pageNo++) {
        const c = await pages[pageNo].get();
        const { data } = await worker.recognize(c);
        results.push({ label: pages[pageNo].label, text: data.text.trim(), conf: data.confidence });
        c.width = c.height = 0;
      }
    } finally { await worker.terminate(); }
    const all = results.map(r => results.length > 1 ? `--- ${r.label} ---\n${r.text}` : r.text).join('\n\n');
    const avg = results.reduce((s, r) => s + r.conf, 0) / results.length;
    p.set(1, `Done. Recognition confidence: ${Math.round(avg)}%.${avg < 60 ? ' Low confidence: try a sharper, straighter photo with good light.' : ''}`);
    showText(all, baseName(files[0].name));
  }));

  function showText(text, name) {
    out.innerHTML = '';
    const pnl = el(`<div class="panel"><h2>Text found</h2>
      <label class="field"><span class="sr">Recognised text</span><textarea style="min-height:280px"></textarea></label>
      <div class="actions"><button class="btn primary" type="button" data-a="copy">${icon('copy', 20)} Copy text</button><button class="btn" type="button" data-a="dl">${icon('download', 20)} Save as .txt</button></div></div>`);
    const ta = pnl.querySelector('textarea'); ta.value = text || '(No text found)';
    pnl.querySelector('[data-a="copy"]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(ta.value); toast('Copied.'); } catch (e) { ta.select(); document.execCommand('copy'); toast('Copied.'); } });
    const fileItem = { name: `${name}-text.txt` };
    const nameRow = el('<div class="field" style="margin-top:12px"><span>File name</span></div>'); nameRow.appendChild(renameField(fileItem));
    pnl.querySelector('.actions').before(nameRow);
    pnl.querySelector('[data-a="dl"]').addEventListener('click', () => download(new Blob([ta.value], { type: 'text/plain;charset=utf-8' }), fileItem.name));
    out.appendChild(pnl);
    pnl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  root.append(pick, listBox, box, out);
}
