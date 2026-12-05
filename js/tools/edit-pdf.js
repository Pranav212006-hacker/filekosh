import { panel, progress, runJob, showResults, el, esc, baseName, libs, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, isPdf, hexToRgb, isWinAnsi, textToPng, renderPage, canvasToBlob } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';
import { loadImage, imageToCanvas } from '../lib/image.js';
import { signatureDialog } from '../lib/signature.js';

// Elements are stored in "viewport points": PDF.js viewport at scale 1 (top-left origin,
// page rotation applied). On save we map them back to PDF user space.
export async function render(root, opts) {
  const signMode = opts.mode === 'sign';
  let file = null, doc = null, pageInfo = [], els = [], sel = null, armed = null, seq = 0, lastSig = null;
  const out = el('<div></div>');
  const prog = progress();
  const work = panel();
  work.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: signMode ? 'Choose the PDF to sign' : 'Choose a PDF to edit', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      out.innerHTML = ''; els = []; sel = null;
      if (doc) { doc.destroy(); doc = null; }
      file = f;
      if (!f) { work.style.display = 'none'; return; }
      doc = await openPdf(f);
      picker.info(`${doc.numPages} pages`);
      work.style.display = '';
      await layoutPages();
      if (signMode) setTimeout(() => toolbar.querySelector('[data-t="sig"]').click(), 150);
    },
  });

  const TOOLS = [
    ['text', 'type', 'Text'], ['sig', 'signature', 'Signature'], ['img', 'image-plus', 'Image'],
    ['date', 'hash', 'Date'], ['tick', 'check', 'Tick'], ['cross', 'x', 'Cross'],
    ['white', 'eraser', 'White-out'], ['hl', 'pen-line', 'Highlight'], ['rect', 'square', 'Box'],
  ];
  const toolbar = el(`<div class="toolbar ed-tools" style="position:sticky;top:64px;z-index:6;background:var(--surface);padding:8px 0;margin:-8px 0 8px">
    ${TOOLS.map(([k, ic, l]) => `<button class="btn small" type="button" data-t="${k}">${icon(ic, 16)} ${l}</button>`).join('')}
  </div>`);
  const hint = el(`<p class="hint" style="margin:0 0 10px">Pick a tool, then tap on the page where it should go. Drag to move; drag the purple dot to resize.</p>`);
  const props = el('<div class="panel" style="display:none;padding:12px;margin:0 0 12px;box-shadow:none"></div>');
  const pagesWrap = el('<div class="ed-wrap"></div>');
  const imgInput = el('<input type="file" accept="image/*,.heic" hidden>');
  const go = el(`<button class="btn primary" type="button">${icon('download', 20)} ${signMode ? 'Save signed PDF' : 'Save edited PDF'}</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  work.append(toolbar, hint, props, pagesWrap, imgInput, actions, prog.el);

  // ---------- pages ----------
  async function layoutPages() {
    pagesWrap.innerHTML = '';
    pageInfo = [];
    const avail = Math.min(860, pagesWrap.clientWidth - 26);
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1, rotation: page.rotate });
      const scale = avail / vp.width;
      const stage = el(`<div class="stage" data-p="${n - 1}" style="width:${vp.width * scale}px;height:${vp.height * scale}px;margin:0 auto 14px;background:#fff;box-shadow:var(--shadow);display:block"></div>`);
      pagesWrap.appendChild(stage);
      pageInfo.push({ vp, scale, stage, rendered: false });
      stage.addEventListener('pointerdown', e => {
        if (e.target !== stage && !e.target.matches('canvas')) return;
        if (armed) { const r = stage.getBoundingClientRect(); place(armed, n - 1, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale); }
        else select(null);
      });
    }
    const io = new IntersectionObserver(entries => entries.forEach(async en => {
      if (!en.isIntersecting) return;
      const i = +en.target.dataset.p, info = pageInfo[i];
      if (!info || info.rendered) return;
      info.rendered = true; io.unobserve(en.target);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { canvas } = await renderPage(doc, i + 1, info.scale * dpr);
      canvas.style.cssText = 'width:100%;height:100%;display:block';
      info.stage.prepend(canvas);
    }), { rootMargin: '600px' });
    pageInfo.forEach(p => io.observe(p.stage));
  }

  // ---------- tools ----------
  toolbar.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', async () => {
    const t = b.dataset.t;
    if (t === 'img') { imgInput.click(); return; }
    if (t === 'sig') {
      const sig = await signatureDialog(lastSig);
      if (!sig) return;
      lastSig = sig;
      arm({ type: 'image', src: sig, w: 160, h: 160 * sig.height / sig.width, isSig: true });
      return;
    }
    const presets = {
      text: { type: 'text', text: 'Your text', size: 14, color: '#000000', bold: false },
      date: { type: 'text', text: new Date().toLocaleDateString('en-GB'), size: 12, color: '#000000', bold: false },
      tick: { type: 'text', text: '✓', size: 18, color: '#000000', bold: true },
      cross: { type: 'text', text: '✗', size: 18, color: '#000000', bold: true },
      white: { type: 'box', w: 120, h: 24, color: '#ffffff', fill: true, opacity: 1 },
      hl: { type: 'box', w: 140, h: 18, color: '#ffe500', fill: true, opacity: 0.4, hl: true },
      rect: { type: 'box', w: 140, h: 60, color: '#e5484d', fill: false, opacity: 1, border: 2 },
    };
    arm({ ...presets[t] });
  }));

  imgInput.addEventListener('change', async () => {
    const f = imgInput.files[0]; imgInput.value = '';
    if (!f) return;
    try {
      const c = imageToCanvas(await loadImage(f));
      const w = Math.min(200, c.width);
      arm({ type: 'image', src: c, w, h: w * c.height / c.width });
    } catch (e) { toast(e.userMessage || 'Could not open that image.'); }
  });

  function arm(proto) {
    armed = proto;
    pagesWrap.style.cursor = 'crosshair';
    pageInfo.forEach(p => p.stage.style.cursor = 'crosshair');
    toast('Now tap on the page where you want it.');
  }
  function disarm() { armed = null; pageInfo.forEach(p => p.stage.style.cursor = ''); pagesWrap.style.cursor = ''; }

  function place(proto, page, x, y) {
    const e = { ...proto, id: ++seq, page, x, y };
    if (e.type !== 'text') { e.x -= e.w / 2; e.y -= e.h / 2; }
    else e.y -= e.size * 0.6;
    els.push(e); disarm(); drawEl(e); select(e);
    if (e.type === 'text' && (e.text === 'Your text')) setTimeout(() => props.querySelector('textarea')?.select(), 50);
  }

  // ---------- element rendering & interaction ----------
  function drawEl(e) {
    const info = pageInfo[e.page], s = info.scale;
    let d = info.stage.querySelector(`[data-id="${e.id}"]`);
    if (!d) {
      d = el(`<div class="ed-el" data-id="${e.id}"><i class="rs" aria-hidden="true"></i></div>`);
      if (e.type === 'image') { const im = document.createElement('img'); im.src = e.src.toDataURL('image/png'); im.alt = ''; d.prepend(im); }
      if (e.type === 'text') d.prepend(document.createElement('span'));
      info.stage.appendChild(d);
      bindDrag(d, e);
    }
    d.style.left = e.x * s + 'px'; d.style.top = e.y * s + 'px';
    if (e.type === 'text') {
      const sp = d.querySelector('span');
      sp.textContent = e.text;
      Object.assign(d.style, { fontSize: e.size * s + 'px', color: e.color, fontWeight: e.bold ? 700 : 400, fontFamily: 'Arial, Helvetica, sans-serif', width: '', height: '' });
      e.w = d.offsetWidth / s; e.h = d.offsetHeight / s;
    } else {
      d.style.width = e.w * s + 'px'; d.style.height = e.h * s + 'px';
      if (e.type === 'box') {
        d.style.background = e.fill ? e.color : 'transparent';
        d.style.opacity = e.opacity;
        d.style.mixBlendMode = e.hl ? 'multiply' : '';
        d.style.outline = e.fill ? '' : `${(e.border || 2) * s}px solid ${e.color}`;
        d.style.outlineOffset = e.fill ? '' : `-${(e.border || 2) * s}px`;
      }
    }
  }

  function bindDrag(d, e) {
    let start = null;
    d.addEventListener('pointerdown', ev => {
      ev.stopPropagation(); ev.preventDefault();
      select(e);
      const resize = ev.target.classList.contains('rs');
      start = { x: ev.clientX, y: ev.clientY, ex: e.x, ey: e.y, ew: e.w, eh: e.h, size: e.size, resize };
      d.setPointerCapture(ev.pointerId);
    });
    d.addEventListener('pointermove', ev => {
      if (!start) return;
      const s = pageInfo[e.page].scale;
      const dx = (ev.clientX - start.x) / s, dy = (ev.clientY - start.y) / s;
      if (start.resize) {
        if (e.type === 'text') e.size = Math.max(5, start.size * (start.ew + dx) / start.ew);
        else if (e.type === 'image') { e.w = Math.max(10, start.ew + dx); e.h = e.w * start.eh / start.ew; }
        else { e.w = Math.max(6, start.ew + dx); e.h = Math.max(4, start.eh + dy); }
      } else {
        const vp = pageInfo[e.page].vp;
        e.x = Math.min(vp.width - 5, Math.max(-e.w + 5, start.ex + dx));
        e.y = Math.min(vp.height - 5, Math.max(-e.h + 5, start.ey + dy));
      }
      drawEl(e);
    });
    const end = () => { if (start) { start = null; showProps(); } };
    d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
  }

  function select(e) {
    sel = e;
    pagesWrap.querySelectorAll('.ed-el').forEach(n => n.classList.toggle('sel', !!e && +n.dataset.id === e.id));
    showProps();
  }

  function showProps() {
    if (!sel) { props.style.display = 'none'; return; }
    props.style.display = '';
    const e = sel;
    let h = '<div class="opts" style="align-items:end">';
    if (e.type === 'text') {
      h += `<label class="field" style="grid-column:1/-1"><span>Text</span><textarea rows="2" style="min-height:64px" data-k="text">${esc(e.text)}</textarea></label>
        <label class="field"><span>Size</span><input type="number" min="5" max="200" step="1" data-k="size" value="${Math.round(e.size)}"></label>
        <label class="field"><span>Colour</span><input type="color" data-k="color" value="${e.color}"></label>
        <label class="check"><input type="checkbox" data-k="bold" ${e.bold ? 'checked' : ''}> Bold</label>`;
    } else if (e.type === 'box') {
      h += `<label class="field"><span>Colour</span><input type="color" data-k="color" value="${e.color}"></label>
        <label class="field"><span>Opacity</span><input type="range" min="10" max="100" data-k="opacity" value="${Math.round(e.opacity * 100)}"></label>`;
    } else {
      h += `<p class="hint" style="margin:0">${e.isSig ? 'Signature' : 'Image'} · drag to move, drag the dot to resize.</p>`;
    }
    h += `<div class="row"><button class="btn small" type="button" data-act="dup">${icon('copy', 16)} Copy to every page</button>
      <button class="btn small" type="button" data-act="del" style="color:var(--err)">${icon('trash-2', 16)} Delete</button></div></div>`;
    props.innerHTML = h;
    props.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.k;
      e[k] = inp.type === 'checkbox' ? inp.checked : k === 'size' ? Math.max(5, +inp.value || 5) : k === 'opacity' ? +inp.value / 100 : inp.value;
      drawEl(e);
    }));
    props.querySelector('[data-act="del"]').addEventListener('click', () => removeEl(e));
    props.querySelector('[data-act="dup"]').addEventListener('click', () => {
      pageInfo.forEach((p, i) => { if (i !== e.page) { const c = { ...e, id: ++seq, page: i }; els.push(c); drawEl(c); } });
      toast(`Copied to ${pageInfo.length - 1} more page${pageInfo.length > 2 ? 's' : ''}.`);
    });
  }

  function removeEl(e) {
    els = els.filter(x => x !== e);
    pageInfo[e.page].stage.querySelector(`[data-id="${e.id}"]`)?.remove();
    select(null);
  }
  const keyH = ev => {
    if (!document.body.contains(work)) { document.removeEventListener('keydown', keyH); return; }
    if (sel && (ev.key === 'Delete' || ev.key === 'Backspace') && !ev.target.matches('input,textarea')) { ev.preventDefault(); removeEl(sel); }
    if (ev.key === 'Escape') { disarm(); select(null); }
  };
  document.addEventListener('keydown', keyH);

  // ---------- save ----------
  go.addEventListener('click', () => runJob(go, prog, async p => {
    if (!els.length) { toast(signMode ? 'Add your signature first.' : 'Add something to the page first.'); return; }
    const PDFLib = await libs.pdfLib();
    const { degrees, StandardFonts, BlendMode } = PDFLib;
    const d = await loadPdfLib(file);
    const fonts = {};
    const font = async bold => fonts[bold] || (fonts[bold] = await d.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica));
    const imgCache = new Map();
    for (let k = 0; k < els.length; k++) {
      const e = els[k];
      p.set(k / els.length, 'Applying changes…');
      const page = d.getPage(e.page);
      const vp = pageInfo[e.page].vp;
      const rot = degrees(vp.rotation);
      const pt = (x, y) => vp.convertToPdfPoint(x, y);
      if (e.type === 'text' && isWinAnsi(e.text)) {
        const f = await font(e.bold);
        // CSS line box (Arial, line-height 1.15): first baseline ≈ 0.92 × size below the top.
        const [x, y] = pt(e.x + 1 / pageInfo[e.page].scale, e.y + e.size * 0.92);
        page.drawText(e.text, { x, y, size: e.size, font: f, color: hexToRgb(PDFLib, e.color), lineHeight: e.size * 1.15, rotate: rot });
      } else if (e.type === 'text' || e.type === 'image') {
        let img, w = e.w, h = e.h;
        if (e.type === 'text') {
          const png = await textToPng(e.text, { size: e.size, color: e.color, bold: e.bold, font: 'Arial, "Noto Sans Devanagari", "Nirmala UI", Mangal, sans-serif' });
          img = await d.embedPng(png.bytes); w = png.width; h = png.height;
        } else {
          if (!imgCache.has(e.src)) imgCache.set(e.src, await d.embedPng(new Uint8Array(await (await canvasToBlob(e.src, 'image/png')).arrayBuffer())));
          img = imgCache.get(e.src);
        }
        const [x, y] = pt(e.x, e.y + h);
        page.drawImage(img, { x, y, width: w, height: h, rotate: rot });
      } else if (e.type === 'box') {
        const [x, y] = pt(e.x, e.y + e.h);
        const o = { x, y, width: e.w, height: e.h, rotate: rot, opacity: e.opacity, borderOpacity: e.opacity };
        if (e.fill) Object.assign(o, { color: hexToRgb(PDFLib, e.color), borderWidth: 0 });
        else Object.assign(o, { borderColor: hexToRgb(PDFLib, e.color), borderWidth: e.border || 2 });
        if (e.hl) o.blendMode = BlendMode.Multiply;
        page.drawRectangle(o);
      }
    }
    p.set(0.95, 'Saving…');
    const blob = await savePdf(d);
    p.set(1, 'Done.');
    showResults(out, [{ blob, name: `${baseName(file.name)} - ${signMode ? 'signed' : 'edited'}.pdf` }]);
  }));

  root.append(picker, work, out);
}
