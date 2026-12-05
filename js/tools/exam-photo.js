import { panel, progress, runJob, showResults, el, seg, baseName, fmtBytes, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, loadImage, imageToCanvas, scaleCanvas, encodeUnder, padTo, setDpi, cleanSignature, encode } from '../lib/image.js';
import { singlePicker } from '../lib/pick.js';
import { cropper } from '../lib/cropper.js';

// Common sizes seen on Indian application forms. Every notification differs, so all fields stay editable.
const PRESETS = [
  { id: 'photo', label: 'Photo 200×230 px', w: 200, h: 230, min: 20, max: 50, dpi: 200, kind: 'photo' },
  { id: 'passport', label: 'Passport 3.5×4.5 cm', w: 276, h: 354, min: 20, max: 50, dpi: 200, kind: 'photo' },
  { id: 'sig', label: 'Signature 140×60 px', w: 140, h: 60, min: 10, max: 20, dpi: 200, kind: 'sig' },
  { id: 'sig2', label: 'Signature 350×150 px', w: 350, h: 150, min: 10, max: 30, dpi: 200, kind: 'sig' },
  { id: 'thumb', label: 'Thumb impression 240×240 px', w: 240, h: 240, min: 20, max: 50, dpi: 200, kind: 'sig' },
  { id: 'custom', label: 'Custom', w: 300, h: 400, min: 10, max: 100, dpi: 200, kind: 'photo' },
];

export async function render(root) {
  let file = null, src = null, cr = null, preset = PRESETS[0];
  const out = el('<div></div>');
  const prog = progress();

  const presetBox = panel('1. What do you need?');
  const presetSeg = seg(PRESETS.map(p => ({ value: p.id, label: p.label })), preset.id, v => { preset = PRESETS.find(p => p.id === v); fill(); });
  const fields = el(`<div class="opts" style="margin-top:14px">
    <label class="field"><span>Width (px)</span><input type="number" id="eW" min="10"></label>
    <label class="field"><span>Height (px)</span><input type="number" id="eH" min="10"></label>
    <label class="field"><span>Min size (KB)</span><input type="number" id="eMin" min="0"></label>
    <label class="field"><span>Max size (KB)</span><input type="number" id="eMax" min="1"></label>
    <label class="field"><span>DPI</span><input type="number" id="eDpi" min="72" max="1200"></label>
  </div>`);
  presetBox.append(presetSeg, fields, el(`<div class="note">${icon('sparkles', 18)}<span>Always check your exam notification for the exact rules, then edit the numbers above to match.</span></div>`));

  const picker = singlePicker({
    accept: 'image/*,.heic,.heif', title: 'Choose the photo or signature', hint: 'Take it in good light, against a plain background.', filter: isImage,
    onFile: async f => {
      file = f; out.innerHTML = ''; cr?.destroy(); cropArea.innerHTML = '';
      if (!f) { work.style.display = 'none'; return; }
      src = imageToCanvas(await loadImage(f));
      picker.info(`${src.width} × ${src.height} px`);
      work.style.display = '';
      cr = cropper(src, { aspect: aspect() });
      cropArea.appendChild(cr.el);
      livePreview();
      cr.el.addEventListener('pointerup', livePreview);
    },
  });
  const pickWrap = el('<div></div>');
  pickWrap.append(el('<h2 style="font-size:16px;margin:4px 0 10px 4px">2. Choose your picture</h2>'), picker);
  picker.style.marginTop = '0';

  const work = panel('3. Crop and finish');
  work.style.display = 'none';
  const cropArea = el('<div></div>');
  const sigOpts = el(`<div style="margin-top:12px"><label class="check"><input type="checkbox" id="eClean" checked> Clean up signature (white paper, darker ink)</label>
    <label class="field" style="max-width:300px"><span>Clean-up strength</span><input type="range" id="eStr" min="0" max="100" value="50"></label></div>`);
  const nameOpts = el(`<div style="margin-top:12px"><label class="check"><input type="checkbox" id="eStrip"> Add name and date below the photo</label>
    <div class="opts" id="eStripF" style="display:none"><label class="field"><span>Name</span><input type="text" id="eName" placeholder="YOUR NAME"></label>
    <label class="field"><span>Date</span><input type="text" id="eDate"></label></div></div>`);
  const prevBox = el(`<div style="margin-top:14px;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div class="preview" style="padding:14px"><canvas id="ePrev" style="image-rendering:auto"></canvas></div><dl class="kv" id="eInfo"></dl></div>`);
  const go = el(`<button class="btn primary" type="button">${icon('id-card', 20)} Make file</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  work.append(cropArea, sigOpts, nameOpts, prevBox, actions, prog.el);

  const q = s => root.querySelector(s);
  nameOpts.querySelector('#eDate').value = new Date().toLocaleDateString('en-GB');
  nameOpts.querySelector('#eStrip').addEventListener('change', e => { nameOpts.querySelector('#eStripF').style.display = e.target.checked ? '' : 'none'; if (cr) cr.setAspect(aspect()); livePreview(); });
  [sigOpts, nameOpts].forEach(n => n.addEventListener('input', livePreview));

  function fill() {
    const f = fields;
    f.querySelector('#eW').value = preset.w; f.querySelector('#eH').value = preset.h;
    f.querySelector('#eMin').value = preset.min; f.querySelector('#eMax').value = preset.max; f.querySelector('#eDpi').value = preset.dpi;
    sigOpts.style.display = preset.kind === 'sig' ? '' : 'none';
    nameOpts.style.display = preset.kind === 'photo' ? '' : 'none';
    if (cr) cr.setAspect(aspect());
    livePreview();
  }
  fields.addEventListener('input', () => { if (cr) cr.setAspect(aspect()); livePreview(); });
  function aspect() {
    const w = +fields.querySelector('#eW').value || preset.w, h = +fields.querySelector('#eH').value || preset.h;
    const strip = preset.kind === 'photo' && nameOpts.querySelector('#eStrip').checked ? 0.82 : 1;
    return w / (h * strip);
  }

  function build() {
    const W = Math.max(10, +fields.querySelector('#eW').value || preset.w), H = Math.max(10, +fields.querySelector('#eH').value || preset.h);
    const strip = preset.kind === 'photo' && nameOpts.querySelector('#eStrip').checked;
    const photoH = strip ? Math.round(H * 0.82) : H;
    let c = cr.crop();
    c = c.width > W ? scaleCanvas(c, W, photoH, '#fff') : (() => { const t = document.createElement('canvas'); t.width = W; t.height = photoH; const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, photoH); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, W, photoH); return t; })();
    if (preset.kind === 'sig' && sigOpts.querySelector('#eClean').checked) cleanSignature(c, +sigOpts.querySelector('#eStr').value / 100);
    if (strip) {
      const t = document.createElement('canvas'); t.width = W; t.height = H;
      const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(c, 0, 0);
      const name = (nameOpts.querySelector('#eName').value || '').toUpperCase(), date = nameOpts.querySelector('#eDate').value;
      const band = H - photoH, fs = Math.max(7, Math.floor(band * 0.36));
      x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const fit = (txt, y) => { let s = fs; do { x.font = `600 ${s}px Arial, sans-serif`; s--; } while (x.measureText(txt).width > W - 6 && s > 5); x.fillText(txt, W / 2, y); };
      fit(name || 'YOUR NAME', photoH + band * 0.3); fit(date, photoH + band * 0.74);
      c = t;
    }
    return c;
  }

  let pvTimer;
  function livePreview() {
    clearTimeout(pvTimer);
    if (!cr) return;
    pvTimer = setTimeout(() => {
      const c = build();
      const pv = prevBox.querySelector('#ePrev');
      pv.width = c.width; pv.height = c.height; pv.getContext('2d').drawImage(c, 0, 0);
      const z = Math.min(2, 220 / c.height);
      pv.style.width = c.width * z + 'px'; pv.style.height = c.height * z + 'px';
      prevBox.querySelector('#eInfo').innerHTML = `<dt>Pixels</dt><dd>${c.width} × ${c.height}</dd><dt>Size target</dt><dd>${fields.querySelector('#eMin').value || 0}–${fields.querySelector('#eMax').value} KB</dd><dt>Format</dt><dd>JPG, ${fields.querySelector('#eDpi').value} DPI</dd>`;
    }, 120);
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const c = build();
    const minKB = +fields.querySelector('#eMin').value || 0, maxKB = +fields.querySelector('#eMax').value;
    if (!maxKB) { toast('Enter the maximum size in KB.'); return; }
    let lo = Math.ceil(minKB * 1024), hi = Math.floor(maxKB * 1000);
    if (lo > hi) { lo = hi = Math.round((minKB * 1000 + maxKB * 1024) / 2); }
    p.set(0.4, 'Fitting the file size…');
    // Pixel size is fixed by the form, so never shrink dimensions.
    const r = await encodeUnder(c, 'image/jpeg', lo ? Math.max(lo, hi - Math.min(2048, (hi - lo) * 0.25)) : hi - 64, { allowScale: false, minQuality: 0.08 });
    let blob = r.blob;
    if (lo && blob.size < lo) blob = await padTo(blob, Math.round((lo + hi) / 2));
    blob = await setDpi(blob, +fields.querySelector('#eDpi').value || 200);
    const over = blob.size > hi;
    p.set(1, over ? `Couldn't get under ${maxKB} KB at this pixel size (got ${fmtBytes(blob.size)}). Make the pixel size smaller.` : `Ready: ${c.width}×${c.height} px, ${fmtBytes(blob.size)}.`);
    showResults(out, [{ blob, name: `${baseName(file.name)}-${preset.kind === 'sig' ? 'signature' : 'photo'}-${c.width}x${c.height}.jpg`, note: `${c.width}×${c.height} px` }]);
  }));

  fill();
  root.append(presetBox, pickWrap, work, out);
}
