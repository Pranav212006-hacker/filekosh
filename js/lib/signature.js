// Signature dialog: draw, type or upload. Resolves to a trimmed transparent canvas, or null.
import { el, seg, esc, toast } from './ui.js';
import { icon } from './icons.js';
import { loadImage, imageToCanvas } from './image.js';

const FONTS = [
  ['"Segoe Script","Brush Script MT","Lucida Handwriting",cursive', 'Script'],
  ['"Bradley Hand","Comic Sans MS","Segoe Print",cursive', 'Handwritten'],
  ['Georgia,"Times New Roman",serif', 'Classic (italic)'],
];

export function signatureDialog(previous) {
  return new Promise(resolve => {
    const dlg = el(`<dialog aria-label="Your signature">
      <h2 style="margin:0 0 12px;font-size:19px">Your signature</h2>
      <div id="sgTabs"></div>
      <div id="sgBody" style="margin-top:14px"></div>
      <div class="row" style="margin-top:12px" id="sgColors">
        <span class="hint" style="margin:0">Ink:</span>
        ${['#111111', '#1d3fbf', '#0b6b3a'].map((c, i) => `<button type="button" class="mini" data-c="${c}" aria-label="Ink ${c}" style="background:${c};border:3px solid ${i ? 'transparent' : 'var(--brand)'}"></button>`).join('')}
      </div>
      <div class="actions">
        ${previous ? `<button class="btn" type="button" data-a="prev">Use previous</button>` : ''}
        <button class="btn" type="button" data-a="cancel">Cancel</button>
        <button class="btn primary" type="button" data-a="ok">${icon('check', 18)} Use signature</button>
      </div></dialog>`);
    document.body.appendChild(dlg);
    let ink = '#111111', mode = 'draw';
    const body = dlg.querySelector('#sgBody');

    // --- draw ---
    const drawBox = el(`<div><canvas class="pad"></canvas><div class="row" style="justify-content:space-between;margin-top:6px"><span class="hint" style="margin:0">Sign with your finger, mouse or stylus.</span><button class="btn small" type="button">Clear</button></div></div>`);
    const pad = drawBox.querySelector('canvas');
    let strokes = [], cur = null;
    const fit = () => { const r = pad.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; pad.width = r.width * dpr; pad.height = r.height * dpr; redraw(); };
    function redraw() {
      const x = pad.getContext('2d'); const dpr = pad.width / (pad.getBoundingClientRect().width || 1);
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, pad.width, pad.height); x.scale(dpr, dpr);
      x.lineCap = x.lineJoin = 'round'; x.strokeStyle = ink;
      for (const s of strokes) {
        for (let i = 1; i < s.length; i++) {
          const a = s[i - 1], b = s[i];
          x.lineWidth = Math.max(1.2, 3.2 - Math.min(2, Math.hypot(b.x - a.x, b.y - a.y) / 12));
          x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
        }
        if (s.length === 1) { x.beginPath(); x.arc(s[0].x, s[0].y, 1.6, 0, 7); x.fillStyle = ink; x.fill(); }
      }
    }
    const pos = e => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); cur = [pos(e)]; strokes.push(cur); redraw(); });
    pad.addEventListener('pointermove', e => { if (cur) { cur.push(pos(e)); redraw(); } });
    ['pointerup', 'pointercancel'].forEach(t => pad.addEventListener(t, () => cur = null));
    drawBox.querySelector('button').addEventListener('click', () => { strokes = []; redraw(); });

    // --- type ---
    const typeBox = el(`<div><label class="field"><span>Your name</span><input type="text" id="sgName" placeholder="Type your name" autocomplete="name"></label>
      <div id="sgFonts" style="display:grid;gap:8px;margin-top:10px"></div></div>`);
    let fontIdx = 0;
    const drawFonts = () => {
      const name = typeBox.querySelector('#sgName').value || 'Your Name';
      typeBox.querySelector('#sgFonts').innerHTML = FONTS.map(([f, l], i) => `<button type="button" data-i="${i}" class="btn" style="justify-content:flex-start;font-family:${esc(f)};font-size:26px;font-weight:400;${i === 2 ? 'font-style:italic;' : ''}color:${ink};border-color:${i === fontIdx ? 'var(--brand)' : 'var(--border)'}">${esc(name)}</button>`).join('');
      typeBox.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { fontIdx = +b.dataset.i; drawFonts(); }));
    };
    typeBox.querySelector('#sgName').addEventListener('input', drawFonts);

    // --- upload ---
    let upCanvas = null;
    const upBox = el(`<div><label class="btn small">${icon('upload', 16)} Choose a photo of your signature<input type="file" accept="image/*,.heic" hidden></label>
      <label class="check"><input type="checkbox" checked id="sgClean"> Remove the paper background</label>
      <div class="preview" style="min-height:120px;margin-top:8px"><span class="hint">Sign on white paper and take a clear photo.</span></div></div>`);
    upBox.querySelector('input[type=file]').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { upCanvas = imageToCanvas(await loadImage(f)); showUp(); } catch (err) { toast(err.userMessage || 'Could not open that image.'); }
    });
    upBox.querySelector('#sgClean').addEventListener('change', () => showUp());
    function showUp() {
      if (!upCanvas) return;
      const c = processUpload();
      const pv = upBox.querySelector('.preview'); pv.innerHTML = ''; c.style.maxHeight = '160px'; pv.appendChild(c);
    }
    function processUpload() {
      const max = 1200, r = Math.min(1, max / Math.max(upCanvas.width, upCanvas.height));
      const c = document.createElement('canvas'); c.width = upCanvas.width * r; c.height = upCanvas.height * r;
      const x = c.getContext('2d'); x.drawImage(upCanvas, 0, 0, c.width, c.height);
      if (upBox.querySelector('#sgClean').checked) {
        const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
        let sum = 0, n = 0; for (let i = 0; i < d.length; i += 40) { sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; n++; }
        const paper = sum / n, cut = paper * 0.78;
        const [ir, ig, ib] = [1, 3, 5].map(o => parseInt(ink.slice(o, o + 2), 16));
        for (let i = 0; i < d.length; i += 4) {
          const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
          if (l >= cut) d[i + 3] = 0;
          else { const a = Math.min(1, (cut - l) / (cut * 0.45)); d[i] = ir; d[i + 1] = ig; d[i + 2] = ib; d[i + 3] = 255 * a; }
        }
        x.putImageData(id, 0, 0);
      }
      return c;
    }

    const tabs = seg([{ value: 'draw', label: 'Draw' }, { value: 'type', label: 'Type' }, { value: 'upload', label: 'Upload' }], mode, v => { mode = v; show(); });
    dlg.querySelector('#sgTabs').appendChild(tabs);
    function show() {
      body.innerHTML = '';
      body.appendChild({ draw: drawBox, type: typeBox, upload: upBox }[mode]);
      if (mode === 'draw') requestAnimationFrame(fit);
      if (mode === 'type') { drawFonts(); typeBox.querySelector('#sgName').focus(); }
    }
    dlg.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => {
      ink = b.dataset.c;
      dlg.querySelectorAll('[data-c]').forEach(x => x.style.borderColor = x === b ? 'var(--brand)' : 'transparent');
      redraw(); if (mode === 'type') drawFonts(); if (mode === 'upload') showUp();
    }));

    function result() {
      let c;
      if (mode === 'draw') {
        if (!strokes.length) { toast('Draw your signature first.'); return null; }
        c = pad;
      } else if (mode === 'type') {
        const name = typeBox.querySelector('#sgName').value.trim();
        if (!name) { toast('Type your name first.'); return null; }
        c = document.createElement('canvas'); const x = c.getContext('2d');
        const f = `${fontIdx === 2 ? 'italic ' : ''}400 120px ${FONTS[fontIdx][0]}`;
        x.font = f; c.width = x.measureText(name).width + 60; c.height = 200;
        x.font = f; x.fillStyle = ink; x.textBaseline = 'middle'; x.fillText(name, 30, 100);
      } else {
        if (!upCanvas) { toast('Choose a photo first.'); return null; }
        c = processUpload();
      }
      return trim(c);
    }
    const close = v => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.querySelector('[data-a="ok"]').addEventListener('click', () => { const r = result(); if (r) close(r); });
    dlg.querySelector('[data-a="cancel"]').addEventListener('click', () => close(null));
    dlg.querySelector('[data-a="prev"]')?.addEventListener('click', () => close(previous));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    dlg.showModal();
    show();
  });
}

// Crop transparent edges.
export function trim(src) {
  const x = src.getContext('2d');
  const { width: w, height: h } = src;
  const d = x.getImageData(0, 0, w, h).data;
  let t = h, l = w, r = -1, b = -1;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    if (d[(y * w + xx) * 4 + 3] > 8) { if (y < t) t = y; if (y > b) b = y; if (xx < l) l = xx; if (xx > r) r = xx; }
  }
  if (r < 0) return src;
  const pad = 6;
  l = Math.max(0, l - pad); t = Math.max(0, t - pad); r = Math.min(w - 1, r + pad); b = Math.min(h - 1, b + pad);
  const c = document.createElement('canvas'); c.width = r - l + 1; c.height = b - t + 1;
  c.getContext('2d').drawImage(src, l, t, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}
