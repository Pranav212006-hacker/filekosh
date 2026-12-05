import { panel, progress, runJob, showResults, el, baseName, libs, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { openPdf, loadPdfLib, savePdf, isPdf, hexToRgb, isWinAnsi, textToPng, canvasToBlob } from '../lib/pdf.js';
import { singlePicker, PDF_ACCEPT } from '../lib/pick.js';
import { loadImage, imageToCanvas } from '../lib/image.js';
import { signatureDialog } from '../lib/signature.js';
import { removePageText } from '../lib/pdftext.js';

// Positions are stored in "viewport points": the PDF.js viewport at scale 1 (top-left origin,
// page rotation applied). On save they are mapped back to PDF space with convertToPdfPoint.

// Screen fonts and where their first baseline sits inside a line box of line-height 1.15.
const FAMILIES = {
  sans: { css: 'Arial, Helvetica, "Liberation Sans", Roboto, sans-serif', base: 0.92, std: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'] },
  serif: { css: '"Times New Roman", Times, "Liberation Serif", "Noto Serif", serif', base: 0.91, std: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'] },
  mono: { css: '"Courier New", Courier, "Liberation Mono", monospace', base: 0.84, std: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] },
};
const ZOOMS = [1, 1.5, 2, 3];

export async function render(root, opts) {
  const signMode = opts.mode === 'sign';
  let file = null, doc = null, pageInfo = [], els = [], sel = null, armed = null, seq = 0, lastSig = null;
  let zoomIdx = 0, editing = null, io = null;
  const out = el('<div></div>');
  const prog = progress();
  const work = panel();
  work.style.display = 'none';

  const picker = singlePicker({
    accept: PDF_ACCEPT, title: signMode ? 'Choose the PDF to sign' : 'Choose a PDF to edit', filter: isPdf, wrongType: 'Please choose a PDF file.',
    onFile: async f => {
      out.innerHTML = ''; els = []; sel = null; editing = null; zoomIdx = 0;
      if (doc) { doc.destroy(); doc = null; }
      file = f;
      if (!f) { work.style.display = 'none'; return; }
      doc = await openPdf(f);
      picker.info(`${doc.numPages} pages`);
      work.style.display = '';
      pageInfo = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        pageInfo.push({ page, vp: page.getViewport({ scale: 1, rotation: page.rotate }), lines: null });
      }
      layoutPages();
      if (signMode) setTimeout(() => bar.querySelector('[data-t="sig"]').click(), 150);
    },
  });

  // ---------- toolbar (sticky, with the properties row under it) ----------
  const TOOLS = [
    ['text', 'type', 'Add text'], ['sig', 'signature', 'Sign'], ['img', 'image-plus', 'Image'],
    ['date', 'hash', 'Date'], ['tick', 'check', 'Tick'], ['cross', 'x', 'Cross'],
    ['white', 'eraser', 'White-out'], ['hl', 'pen-line', 'Highlight'], ['rect', 'square', 'Box'],
  ];
  const sticky = el('<div class="ed-sticky"></div>');
  const bar = el(`<div class="toolbar ed-tools">
    ${TOOLS.map(([k, ic, l]) => `<button class="btn small" type="button" data-t="${k}">${icon(ic, 16)} ${l}</button>`).join('')}
    <span class="ed-zoom"><button class="mini" type="button" data-z="-1" aria-label="Zoom out">−</button><b id="edZ">100%</b><button class="mini" type="button" data-z="1" aria-label="Zoom in">+</button></span>
  </div>`);
  const props = el('<div class="ed-props" style="display:none"></div>');
  sticky.append(bar, props);
  const hint = el(`<p class="hint" style="margin:6px 0 10px"><b>Tap any text in the PDF to edit it.</b> Use the buttons above to add new things: pick one, then tap where it should go. Drag to move; drag the purple dot to resize.</p>`);
  const pagesWrap = el('<div class="ed-wrap"></div>');
  const imgInput = el('<input type="file" accept="image/*,.heic" hidden>');
  const go = el(`<button class="btn primary" type="button">${icon('download', 20)} ${signMode ? 'Save signed PDF' : 'Save edited PDF'}</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  work.append(sticky, hint, pagesWrap, imgInput, actions, prog.el);

  bar.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => {
    const next = Math.max(0, Math.min(ZOOMS.length - 1, zoomIdx + +b.dataset.z));
    if (next === zoomIdx) return;
    // Keep the page you are looking at in view.
    const mid = window.innerHeight / 2;
    const cur = pageInfo.findIndex(p => { const r = p.stage.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; });
    zoomIdx = next; layoutPages();
    if (cur >= 0) pageInfo[cur].stage.scrollIntoView({ block: 'center' });
  }));

  // ---------- pages ----------
  function layoutPages() {
    finishEditing();
    io?.disconnect();
    pagesWrap.innerHTML = '';
    bar.querySelector('#edZ').textContent = Math.round(ZOOMS[zoomIdx] * 100) + '%';
    const avail = Math.min(860, pagesWrap.clientWidth - 16) * ZOOMS[zoomIdx];
    pageInfo.forEach((info, i) => {
      info.scale = avail / info.vp.width;
      info.stage = el(`<div class="stage ed-stage" data-p="${i}" style="width:${info.vp.width * info.scale}px;height:${info.vp.height * info.scale}px"></div>`);
      info.rendered = false;
      pagesWrap.appendChild(info.stage);
      info.stage.addEventListener('click', e => {
        if (!armed) { if (e.target === info.stage || e.target.tagName === 'CANVAS') select(null); return; }
        const r = info.stage.getBoundingClientRect();
        place(armed, i, (e.clientX - r.left) / info.scale, (e.clientY - r.top) / info.scale);
      });
    });
    els.forEach(drawEl);
    io = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) renderStage(+en.target.dataset.p); }), { rootMargin: '800px' });
    pageInfo.forEach(p => io.observe(p.stage));
  }

  async function renderStage(i) {
    const info = pageInfo[i];
    if (info.rendered) return;
    info.rendered = true;
    const stage = info.stage;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rs = info.scale * dpr;
    const vp = info.page.getViewport({ scale: rs, rotation: info.page.rotate });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await info.page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    if (info.stage !== stage) return; // re-laid out while rendering
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    stage.prepend(canvas);
    info.canvas = canvas; info.rs = rs;
    if (!info.lines) info.lines = await extractLines(info);
    drawLines(i);
  }

  // Group PDF.js text pieces into editable lines, with font, size and style.
  async function extractLines(info) {
    const tc = await info.page.getTextContent();
    const vp = info.vp;
    const pieces = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) { if (it.str && pieces.length) pieces[pieces.length - 1].str += it.str; continue; }
      const [a, b, c, d, e, f] = it.transform;
      const [x0, y0] = vp.convertToViewportPoint(e, f);
      const len = Math.hypot(a, b) || 1;
      const [x1, y1] = vp.convertToViewportPoint(e + a / len, f + b / len);
      if (Math.abs(y1 - y0) > 0.02 || x1 <= x0) continue; // only horizontal text is editable
      const size = Math.hypot(c, d) || it.height || 10;
      pieces.push({ str: it.str, x: x0, base: y0, w: it.width, size, font: it.fontName });
    }
    pieces.sort((p, q) => p.base - q.base || p.x - q.x);
    const lines = [];
    for (const p of pieces) {
      const ln = lines.find(l => Math.abs(l.base - p.base) < l.size * 0.3 && l.font === p.font && Math.abs(l.size - p.size) < l.size * 0.12
        && p.x - (l.x + l.w) < l.size * 1.2 && p.x - (l.x + l.w) > -l.size * 0.5);
      if (ln) {
        const gap = p.x - (ln.x + ln.w);
        if (gap > ln.size * 0.15 && !ln.text.endsWith(' ') && !p.str.startsWith(' ')) ln.text += ' ';
        ln.text += p.str; ln.w = p.x + p.w - ln.x;
      } else lines.push({ text: p.str, x: p.x, base: p.base, w: p.w, size: p.size, font: p.font });
    }
    const styles = tc.styles || {};
    for (const ln of lines) {
      ln.text = ln.text.replace(/\s+$/, '');
      Object.assign(ln, fontStyle(info.page, ln.font, styles[ln.font]));
    }
    return lines.filter(l => l.text.trim());
  }

  function fontStyle(page, id, style) {
    let f = null;
    try { if (page.commonObjs.has(id)) f = page.commonObjs.get(id); } catch (e) {}
    const name = String((f && (f.name || f.loadedName)) || '').replace(/^[A-Z]{6}\+/, '');
    const fam = (style && style.fontFamily) || '';
    let family = 'sans';
    if ((f && f.isMonospace) || /courier|mono|consol/i.test(name) || fam === 'monospace') family = 'mono';
    else if ((f && f.isSerifFont) || /times|georgia|garamond|cambria|book|serif|roman|minion|palat/i.test(name.replace(/sans/i, '')) || fam === 'serif') family = 'serif';
    const bold = !!(f && (f.bold || f.black)) || /bold|black|heavy|semibold|demi/i.test(name);
    const italic = !!(f && f.italic) || /italic|oblique/i.test(name);
    const asc = f && f.ascent > 0.5 && f.ascent < 1.3 ? f.ascent : 0.86;
    const desc = f && Math.abs(f.descent) > 0.05 && Math.abs(f.descent) < 0.6 ? Math.abs(f.descent) : 0.24;
    return { family, bold, italic, asc, desc, fontName: name };
  }

  function drawLines(i) {
    const info = pageInfo[i], s = info.scale;
    info.stage.querySelectorAll('.tx-line').forEach(n => n.remove());
    info.lines.forEach((ln, k) => {
      const d = el(`<div class="tx-line" title="Tap to edit"></div>`);
      Object.assign(d.style, { left: ln.x * s + 'px', top: (ln.base - ln.asc * ln.size) * s + 'px', width: Math.max(4, ln.w) * s + 'px', height: (ln.asc + ln.desc) * ln.size * s + 'px' });
      if (els.some(e => e.orig && e.page === i && e.orig.k === k)) d.style.display = 'none';
      d.addEventListener('click', ev => {
        if (armed) return; // let the page handle placement
        ev.stopPropagation();
        editLine(i, k, d);
      });
      info.stage.appendChild(d);
    });
  }

  // Turn an existing line of text into an editable text element that covers the original.
  function editLine(i, k, overlay) {
    const info = pageInfo[i], ln = info.lines[k];
    const top = ln.base - ln.asc * ln.size, h = (ln.asc + ln.desc) * ln.size;
    const { bg, fg } = sampleColors(info, ln.x, top, ln.w, h);
    const fam = FAMILIES[ln.family];
    const e = {
      id: ++seq, type: 'text', page: i, text: ln.text, size: Math.round(ln.size * 10) / 10, color: fg, bold: ln.bold, italic: ln.italic, family: ln.family,
      x: ln.x, y: ln.base - fam.base * ln.size,
      orig: { k, x: ln.x - 0.6, y: top - 0.4, w: ln.w + 1.2, h: h + 0.8, bg },
    };
    e.init = snap(e);
    overlay.style.display = 'none';
    els.push(e); drawEl(e); select(e); startEditing(e);
  }

  const snap = e => JSON.stringify([e.text, e.size, e.color, e.bold, e.italic, e.family, Math.round(e.x * 10), Math.round(e.y * 10)]);

  // Read the background and text colour from the rendered page under a box.
  function sampleColors(info, x, y, w, h) {
    const c = info.canvas, r = info.rs;
    if (!c) return { bg: '#ffffff', fg: '#000000' };
    const X = Math.max(0, Math.floor(x * r) - 2), Y = Math.max(0, Math.floor(y * r) - 2);
    const W = Math.min(c.width - X, Math.ceil(w * r) + 4), H = Math.min(c.height - Y, Math.ceil(h * r) + 4);
    if (W < 2 || H < 2) return { bg: '#ffffff', fg: '#000000' };
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(X, Y, W, H).data;
    // Background: most common colour on the box border.
    const counts = new Map();
    const px = (xx, yy) => { const o = (yy * W + xx) * 4; return [d[o], d[o + 1], d[o + 2]]; };
    const add = p => { const key = (p[0] >> 3) << 10 | (p[1] >> 3) << 5 | (p[2] >> 3); const v = counts.get(key) || { n: 0, p }; v.n++; counts.set(key, v); };
    for (let xx = 0; xx < W; xx++) { add(px(xx, 0)); add(px(xx, H - 1)); }
    for (let yy = 0; yy < H; yy++) { add(px(0, yy)); add(px(W - 1, yy)); }
    const bgp = [...counts.values()].sort((a, b) => b.n - a.n)[0].p;
    // Text: the pixels that differ most from the background.
    let best = 0;
    const dist = o => Math.abs(d[o] - bgp[0]) + Math.abs(d[o + 1] - bgp[1]) + Math.abs(d[o + 2] - bgp[2]);
    for (let o = 0; o < d.length; o += 4) best = Math.max(best, dist(o));
    let sr = 0, sg = 0, sb = 0, n = 0;
    if (best > 40) for (let o = 0; o < d.length; o += 4) if (dist(o) > best * 0.75) { sr += d[o]; sg += d[o + 1]; sb += d[o + 2]; n++; }
    const hex = p => '#' + p.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    return { bg: hex(bgp), fg: n ? hex([sr / n, sg / n, sb / n]) : '#000000' };
  }

  // ---------- adding things ----------
  bar.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', async () => {
    const t = b.dataset.t;
    finishEditing();
    if (t === 'img') { imgInput.click(); return; }
    if (t === 'sig') {
      const sig = await signatureDialog(lastSig);
      if (!sig) return;
      lastSig = sig;
      arm({ type: 'image', src: sig, w: 160, h: 160 * sig.height / sig.width, isSig: true });
      return;
    }
    const txt = (text, size, bold) => ({ type: 'text', text, size, color: '#000000', bold, italic: false, family: 'sans' });
    const presets = {
      text: txt('Type here', 14, false),
      date: txt(new Date().toLocaleDateString('en-GB'), 12, false),
      tick: txt('✓', 18, true),
      cross: txt('✗', 18, true),
      white: { type: 'box', w: 120, h: 24, color: '#ffffff', fill: true, opacity: 1 },
      hl: { type: 'box', w: 140, h: 18, color: '#ffe500', fill: true, opacity: 0.4, hl: true },
      rect: { type: 'box', w: 140, h: 60, color: '#e5484d', fill: false, opacity: 1, border: 2 },
    };
    arm(presets[t]);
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
    pagesWrap.classList.add('armed');
    toast('Now tap on the page where you want it.');
  }
  function disarm() { armed = null; pagesWrap.classList.remove('armed'); }

  function place(proto, page, x, y) {
    const e = { ...proto, id: ++seq, page, x, y };
    if (e.type !== 'text') { e.x -= e.w / 2; e.y -= e.h / 2; }
    else e.y -= e.size * 0.6;
    els.push(e); disarm(); drawEl(e); select(e);
    if (e.type === 'text' && e.text === 'Type here') startEditing(e, true);
  }

  // ---------- element rendering & interaction ----------
  const domOf = e => pageInfo[e.page].stage.querySelector(`.ed-el[data-id="${e.id}"]`);

  function drawEl(e) {
    const info = pageInfo[e.page], s = info.scale;
    if (e.orig) {
      let cv = info.stage.querySelector(`.ed-cover[data-id="${e.id}"]`);
      if (!cv) { cv = el(`<div class="ed-cover" data-id="${e.id}"></div>`); info.stage.appendChild(cv); }
      Object.assign(cv.style, { left: e.orig.x * s + 'px', top: e.orig.y * s + 'px', width: e.orig.w * s + 'px', height: e.orig.h * s + 'px', background: e.orig.bg });
    }
    let d = domOf(e);
    if (!d) {
      d = el(`<div class="ed-el" data-id="${e.id}"><i class="rs" aria-hidden="true"></i></div>`);
      if (e.type === 'image') { const im = document.createElement('img'); im.src = e.src.toDataURL('image/png'); im.alt = ''; d.prepend(im); }
      if (e.type === 'text') { const sp = document.createElement('span'); sp.className = 'tx'; sp.textContent = e.text; d.prepend(sp); }
      info.stage.appendChild(d);
      bindDrag(d, e);
      if (sel === e) d.classList.add('sel');
    }
    d.style.left = e.x * s + 'px'; d.style.top = e.y * s + 'px';
    if (e.type === 'text') {
      const sp = d.querySelector('.tx');
      if (editing !== e && sp.textContent !== e.text) sp.textContent = e.text;
      Object.assign(d.style, { fontSize: e.size * s + 'px', color: e.color, fontWeight: e.bold ? 700 : 400, fontStyle: e.italic ? 'italic' : 'normal', fontFamily: FAMILIES[e.family || 'sans'].css, width: '', height: '' });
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

  function startEditing(e, selectAll) {
    if (editing && editing !== e) finishEditing();
    const d = domOf(e); if (!d) return;
    const sp = d.querySelector('.tx');
    editing = e;
    d.classList.add('editing');
    sp.contentEditable = 'true';
    sp.focus({ preventScroll: true });
    const r = document.createRange(); r.selectNodeContents(sp);
    if (!selectAll) r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    sp.oninput = () => { e.text = sp.innerText.replace(/\n$/, ''); e.w = d.offsetWidth / pageInfo[e.page].scale; e.h = d.offsetHeight / pageInfo[e.page].scale; };
    sp.onblur = () => setTimeout(() => { if (editing === e && document.activeElement !== sp) finishEditing(); }, 0);
    sp.onkeydown = ev => { if (ev.key === 'Escape') { ev.preventDefault(); finishEditing(); } };
  }
  function finishEditing() {
    const e = editing; if (!e) return;
    editing = null;
    const d = domOf(e); if (!d) return;
    const sp = d.querySelector('.tx');
    e.text = sp.innerText.replace(/\n$/, '');
    sp.contentEditable = 'false';
    d.classList.remove('editing');
    if (!e.text.trim() && !e.orig) { removeEl(e); return; }
    drawEl(e);
  }

  function bindDrag(d, e) {
    let start = null;
    d.addEventListener('pointerdown', ev => {
      if (editing === e && !ev.target.classList.contains('rs')) return; // let the caret move
      ev.stopPropagation(); ev.preventDefault();
      const wasSel = sel === e;
      if (editing && editing !== e) finishEditing();
      select(e);
      start = { x: ev.clientX, y: ev.clientY, ex: e.x, ey: e.y, ew: e.w, eh: e.h, size: e.size, resize: ev.target.classList.contains('rs'), moved: false, wasSel };
      d.setPointerCapture(ev.pointerId);
    });
    d.addEventListener('click', ev => ev.stopPropagation());
    d.addEventListener('pointermove', ev => {
      if (!start) return;
      const s = pageInfo[e.page].scale;
      const dx = (ev.clientX - start.x) / s, dy = (ev.clientY - start.y) / s;
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      start.moved = true;
      if (start.resize) {
        if (e.type === 'text') e.size = Math.max(4, start.size * (start.ew + dx) / start.ew);
        else if (e.type === 'image') { e.w = Math.max(10, start.ew + dx); e.h = e.w * start.eh / start.ew; }
        else { e.w = Math.max(6, start.ew + dx); e.h = Math.max(4, start.eh + dy); }
      } else {
        const vp = pageInfo[e.page].vp;
        e.x = Math.min(vp.width - 5, Math.max(-e.w + 5, start.ex + dx));
        e.y = Math.min(vp.height - 5, Math.max(-e.h + 5, start.ey + dy));
      }
      drawEl(e);
    });
    const end = () => {
      if (!start) return;
      const tapToEdit = !start.moved && start.wasSel && e.type === 'text';
      start = null; showProps();
      if (tapToEdit) startEditing(e);
    };
    d.addEventListener('pointerup', end); d.addEventListener('pointercancel', () => { start = null; });
  }

  function select(e) {
    if (editing && editing !== e) finishEditing();
    sel = e;
    pagesWrap.querySelectorAll('.ed-el').forEach(n => n.classList.toggle('sel', !!e && +n.dataset.id === e.id));
    showProps();
  }

  function showProps() {
    if (!sel) { props.style.display = 'none'; return; }
    props.style.display = '';
    const e = sel;
    let h = '<div class="row ed-prow">';
    if (e.type === 'text') {
      h += `<select data-k="family" aria-label="Font"><option value="sans">Sans (Arial)</option><option value="serif">Serif (Times)</option><option value="mono">Mono (Courier)</option></select>
        <input type="number" min="4" max="200" step="0.5" data-k="size" value="${Math.round(e.size * 10) / 10}" aria-label="Font size" style="width:72px">
        <input type="color" data-k="color" value="${e.color}" aria-label="Text colour" style="width:44px;padding:2px">
        <button type="button" class="mini ${e.bold ? 'on' : ''}" data-tg="bold" aria-label="Bold" style="font-weight:800">B</button>
        <button type="button" class="mini ${e.italic ? 'on' : ''}" data-tg="italic" aria-label="Italic" style="font-style:italic;font-family:serif">I</button>
        <button type="button" class="btn small" data-act="edit">${icon('type', 16)}<span class="lbl"> Edit text</span></button>`;
    } else if (e.type === 'box') {
      h += `<input type="color" data-k="color" value="${e.color}" aria-label="Colour" style="width:44px;padding:2px">
        <label class="hint" style="margin:0;display:flex;align-items:center;gap:6px">Opacity <input type="range" min="10" max="100" data-k="opacity" value="${Math.round(e.opacity * 100)}" style="width:110px"></label>`;
    } else h += `<span class="hint" style="margin:0">${e.isSig ? 'Signature' : 'Image'}: drag to move, purple dot to resize.</span>`;
    h += `${e.orig ? '' : `<button class="btn small" type="button" data-act="dup" title="Copy to every page">${icon('copy', 16)}<span class="lbl"> All pages</span></button>`}
      <button class="btn small" type="button" data-act="del" style="color:var(--err)">${icon('trash-2', 16)}<span class="lbl"> ${e.orig ? 'Undo edit' : 'Delete'}</span></button></div>`;
    props.innerHTML = h;
    const fam = props.querySelector('[data-k="family"]'); if (fam) fam.value = e.family || 'sans';
    props.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.k;
      e[k] = k === 'size' ? Math.max(4, +inp.value || 4) : k === 'opacity' ? +inp.value / 100 : inp.value;
      drawEl(e);
    }));
    props.querySelectorAll('[data-tg]').forEach(b => b.addEventListener('click', () => { e[b.dataset.tg] = !e[b.dataset.tg]; b.classList.toggle('on', e[b.dataset.tg]); drawEl(e); }));
    props.querySelector('[data-act="edit"]')?.addEventListener('click', () => startEditing(e));
    props.querySelector('[data-act="del"]').addEventListener('click', () => removeEl(e));
    props.querySelector('[data-act="dup"]')?.addEventListener('click', () => {
      pageInfo.forEach((p, i) => { if (i !== e.page) { const c = { ...e, id: ++seq, page: i }; els.push(c); drawEl(c); } });
      toast(`Copied to ${pageInfo.length - 1} more page${pageInfo.length > 2 ? 's' : ''}.`);
    });
  }

  function removeEl(e) {
    if (editing === e) editing = null;
    els = els.filter(x => x !== e);
    const st = pageInfo[e.page].stage;
    st.querySelector(`.ed-el[data-id="${e.id}"]`)?.remove();
    st.querySelector(`.ed-cover[data-id="${e.id}"]`)?.remove();
    if (e.orig && pageInfo[e.page].lines) drawLines(e.page); // bring the original line back
    select(null);
  }
  const keyH = ev => {
    if (!document.body.contains(work)) { document.removeEventListener('keydown', keyH); return; }
    if (editing) return;
    if (sel && (ev.key === 'Delete' || ev.key === 'Backspace') && !ev.target.matches('input,textarea,select,[contenteditable="true"]')) { ev.preventDefault(); removeEl(sel); }
    if (ev.key === 'Escape') { disarm(); select(null); }
  };
  document.addEventListener('keydown', keyH);

  // ---------- save ----------
  go.addEventListener('click', () => runJob(go, prog, async p => {
    finishEditing();
    const changed = els.filter(e => !e.orig || snap(e) !== e.init);
    if (!changed.length) { toast(signMode ? 'Add your signature first.' : 'Nothing has changed yet. Tap text to edit it, or add something.'); return; }
    const PDFLib = await libs.pdfLib();
    const { degrees, StandardFonts, BlendMode } = PDFLib;
    const d = await loadPdfLib(file);
    const fonts = {};
    const stdFont = async (family, bold, italic) => {
      const key = FAMILIES[family || 'sans'].std[(bold ? 1 : 0) + (italic ? 2 : 0)];
      return fonts[key] || (fonts[key] = await d.embedFont(StandardFonts[key]));
    };
    const imgCache = new Map();
    const geo = e => { const vp = pageInfo[e.page].vp; return { page: d.getPage(e.page), rot: degrees(vp.rotation), pt: (x, y) => vp.convertToPdfPoint(x, y) }; };
    // 1. Remove the original text of edited lines from the page content (true editing).
    //    Anything that can't be removed safely is covered instead.
    const gone = new Set();
    const byPage = new Map();
    changed.filter(e => e.orig).forEach(e => { if (!byPage.has(e.page)) byPage.set(e.page, []); byPage.get(e.page).push(e); });
    for (const [pi, list] of byPage) {
      const vp = pageInfo[pi].vp, lines = pageInfo[pi].lines;
      const targets = list.map(e => {
        const ln = lines[e.orig.k];
        return { id: e.id, inBox: (x, y) => { const [vx, vy] = vp.convertToViewportPoint(x, y); return Math.abs(vy - ln.base) < Math.max(1, ln.size * 0.35) && vx >= ln.x - ln.size * 0.6 && vx <= ln.x + ln.w - ln.size * 0.2; } };
      });
      try { removePageText(PDFLib, d, d.getPage(pi), targets).forEach(id => gone.add(id)); } catch (err) { console.warn('Text removal skipped:', err); }
    }
    for (const e of changed.filter(e => e.orig && !gone.has(e.id))) {
      const { page, rot, pt } = geo(e);
      const [x, y] = pt(e.orig.x, e.orig.y + e.orig.h);
      page.drawRectangle({ x, y, width: e.orig.w, height: e.orig.h, color: hexToRgb(PDFLib, e.orig.bg), borderWidth: 0, rotate: rot });
    }
    // 2. Draw everything in the order it was added.
    for (let k = 0; k < changed.length; k++) {
      const e = changed[k];
      p.set(k / changed.length, 'Applying changes…');
      const { page, rot, pt } = geo(e);
      if (e.type === 'text') {
        if (!e.text.trim()) continue;
        if (isWinAnsi(e.text)) {
          const f = await stdFont(e.family, e.bold, e.italic);
          const [x, y] = pt(e.x, e.y + FAMILIES[e.family || 'sans'].base * e.size);
          page.drawText(e.text, { x, y, size: e.size, font: f, color: hexToRgb(PDFLib, e.color), lineHeight: e.size * 1.15, rotate: rot });
        } else {
          const png = await textToPng(e.text, { size: e.size, color: e.color, bold: e.bold, font: FAMILIES[e.family || 'sans'].css.replace('sans-serif', '"Noto Sans Devanagari", "Nirmala UI", Mangal, sans-serif') });
          const img = await d.embedPng(png.bytes);
          const [x, y] = pt(e.x, e.y + png.height);
          page.drawImage(img, { x, y, width: png.width, height: png.height, rotate: rot });
        }
      } else if (e.type === 'image') {
        if (!imgCache.has(e.src)) imgCache.set(e.src, await d.embedPng(new Uint8Array(await (await canvasToBlob(e.src, 'image/png')).arrayBuffer())));
        const [x, y] = pt(e.x, e.y + e.h);
        page.drawImage(imgCache.get(e.src), { x, y, width: e.w, height: e.h, rotate: rot });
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
