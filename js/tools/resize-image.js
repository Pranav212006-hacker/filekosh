import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, baseName, tick, imageThumb, onPaste, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, scaleCanvas, encode, MIME_EXT, keepType, dims, setDpi } from '../lib/image.js';

export async function render(root) {
  const files = [];
  let first = null; // { w, h }
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('New size');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const add = async list => {
    files.push(...list); draw();
    if (!first && files[0]) { try { first = dims(await loadImage(files[0])); fillDefaults(); } catch (e) {} }
  };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose images', filter: isImage, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(isImage)));
  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) { first = null; return; }
    listBox.appendChild(fileList(files, { onChange: draw, thumb: f => isHeic(f) ? null : imageThumb(f) }));
  }

  let mode = 'px';
  const modeSeg = seg([{ value: 'px', label: 'Pixels' }, { value: 'pct', label: 'Percent' }, { value: 'print', label: 'cm / inch' }], mode, v => { mode = v; sync(); });
  const pxBox = el(`<div><div class="opts" style="margin-top:14px">
    <label class="field"><span>Width (px)</span><input type="number" id="rW" min="1"></label>
    <label class="field"><span>Height (px)</span><input type="number" id="rH" min="1"></label></div>
    <label class="check"><input type="checkbox" id="rLock" checked> Keep proportions</label>
    <p class="hint" id="rOrig"></p></div>`);
  const pctBox = el(`<div style="margin-top:14px"><label class="field" style="max-width:340px"><span>Scale: <b id="rPv">50%</b></span><input type="range" id="rP" min="5" max="200" value="50"></label></div>`);
  const printBox = el(`<div><div class="opts" style="margin-top:14px">
    <label class="field"><span>Width</span><input type="number" id="pW" step="0.1" value="3.5"></label>
    <label class="field"><span>Height</span><input type="number" id="pH" step="0.1" value="4.5"></label>
    <label class="field"><span>Unit</span><select id="pU"><option value="2.54">cm</option><option value="25.4">mm</option><option value="1">inch</option></select></label>
    <label class="field"><span>DPI</span><select id="pD"><option>72</option><option>96</option><option>150</option><option selected>200</option><option>300</option><option>600</option></select></label></div>
    <p class="hint" id="pOut"></p><label class="check"><input type="checkbox" id="pFill" checked> Crop to fill the exact size (otherwise the picture is stretched)</label></div>`);
  const body = el('<div></div>');
  const fmtSel = el(`<label class="field" style="margin-top:14px;max-width:260px"><span>Save as</span><select id="rF"><option value="keep">Same format</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WEBP</option></select></label>`);
  const go = el(`<button class="btn primary" type="button">${icon('expand', 20)} Resize</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(modeSeg, body, fmtSel, actions, prog.el);

  const q = s => box.querySelector(s);
  function sync() { body.innerHTML = ''; body.appendChild({ px: pxBox, pct: pctBox, print: printBox }[mode]); printInfo(); }
  sync();
  function fillDefaults() {
    if (!first) return;
    q('#rW').value = first.w; q('#rH').value = first.h;
    q('#rOrig').textContent = `First image is ${first.w} × ${first.h} px.${files.length > 1 ? ' With “Keep proportions”, every image gets the same width.' : ''}`;
  }
  pxBox.querySelector('#rW').addEventListener('input', () => { if (first && q('#rLock').checked) q('#rH').value = Math.round(q('#rW').value * first.h / first.w) || ''; });
  pxBox.querySelector('#rH').addEventListener('input', () => { if (first && q('#rLock').checked) q('#rW').value = Math.round(q('#rH').value * first.w / first.h) || ''; });
  pctBox.querySelector('#rP').addEventListener('input', e => q('#rPv').textContent = e.target.value + '%');
  printBox.addEventListener('input', printInfo);
  function printSize() {
    const u = +printBox.querySelector('#pU').value, d = +printBox.querySelector('#pD').value;
    return { w: Math.round(printBox.querySelector('#pW').value / u * d), h: Math.round(printBox.querySelector('#pH').value / u * d), dpi: d };
  }
  function printInfo() { const s = printSize(); printBox.querySelector('#pOut').textContent = `= ${s.w} × ${s.h} pixels at ${s.dpi} DPI`; }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const items = [];
    for (let i = 0; i < files.length; i++) {
      p.set(i / files.length, `Resizing ${i + 1} of ${files.length}…`); await tick();
      const img = await loadImage(files[i]);
      const { w, h } = dims(img);
      let c = imageToCanvas(img), W, H, dpi = null;
      if (mode === 'px') {
        W = +q('#rW').value; H = +q('#rH').value;
        if (q('#rLock').checked && W) H = Math.round(W * h / w);
        if (!W || !H) { toast('Enter a width and height.'); return; }
        c = W < w ? scaleCanvas(c, W, H) : scaleUp(c, W, H);
      } else if (mode === 'pct') {
        const s = +q('#rP').value / 100; W = Math.max(1, Math.round(w * s)); H = Math.max(1, Math.round(h * s));
        c = s < 1 ? scaleCanvas(c, W, H) : scaleUp(c, W, H);
      } else {
        const s = printSize(); W = s.w; H = s.h; dpi = s.dpi;
        if (q('#pFill').checked) {
          const r = Math.max(W / w, H / h), sw = W / r, sh = H / r;
          const crop = document.createElement('canvas'); crop.width = Math.round(sw); crop.height = Math.round(sh);
          crop.getContext('2d').drawImage(c, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, crop.width, crop.height);
          c = crop;
        }
        c = c.width > W ? scaleCanvas(c, W, H) : scaleUp(c, W, H);
      }
      const type = q('#rF').value === 'keep' ? keepType(files[i]) : q('#rF').value;
      let blob = await encode(c, type, 0.92);
      if (dpi) blob = await setDpi(blob, dpi);
      items.push({ blob, name: `${baseName(files[i].name)}-${W}x${H}.${MIME_EXT[type]}`, before: files[i].size, note: `${w}×${h} → ${W}×${H}` });
    }
    p.set(1, 'Done.');
    showResults(out, items, { zipName: 'resized-images.zip' });
  }));

  root.append(pick, listBox, box, out);
}

function scaleUp(src, w, h) {
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
