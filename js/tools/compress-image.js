import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, baseName, tick, imageThumb, onPaste, fmtBytes, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, scaleCanvas, encode, canEncode, MIME_EXT, keepType, dims } from '../lib/image.js';

export async function render(root) {
  const files = [];
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('Compression');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const add = list => { files.push(...list); draw(); livePreview(); };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose images', hint: 'JPG, PNG, WEBP, HEIC. You can pick many.', filter: isImage, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(isImage)));

  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) return;
    listBox.appendChild(fileList(files, { onChange: () => { draw(); livePreview(); }, thumb: f => isHeic(f) ? null : imageThumb(f) }));
    listBox.appendChild(dropzone({ multiple: true, compact: true, accept: 'image/*,.heic,.heif', title: 'Add more', hint: '', filter: isImage, onFiles: add }));
  }

  let fmt = 'keep';
  box.insertAdjacentHTML('beforeend', `<div class="opts">
    <label class="field"><span>Quality: <b id="cqV">70</b> <small style="font-weight:400">(lower = smaller file)</small></span><input type="range" id="cq" min="10" max="95" value="70"></label>
    <label class="field"><span>Maximum width or height</span><select id="cmax">
      <option value="0">Keep original size</option><option value="3840">3840 px (4K)</option><option value="2560">2560 px</option>
      <option value="1920" selected>1920 px (Full HD)</option><option value="1280">1280 px</option><option value="800">800 px</option></select></label>
  </div><div class="field" style="margin-top:14px"><span>Save as</span></div>`);
  box.appendChild(seg([{ value: 'keep', label: 'Same format' }, { value: 'image/jpeg', label: 'JPG' }, { value: 'image/webp', label: 'WEBP (smallest)' }], fmt, v => { fmt = v; livePreview(); }));
  const prev = el(`<div style="margin-top:16px;display:none"><div class="compare">
    <figure><div class="preview"><img id="cpA" alt="Original"></div><figcaption id="cpAc">Original</figcaption></figure>
    <figure><div class="preview"><img id="cpB" alt="Compressed preview"></div><figcaption id="cpBc">Compressed</figcaption></figure></div>
    <p class="hint">Preview of the first image. Zoom in on your phone to compare detail.</p></div>`);
  const go = el(`<button class="btn primary" type="button">${icon('shrink', 20)} Compress images</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(prev, actions, prog.el);
  box.querySelector('#cq').addEventListener('input', e => { box.querySelector('#cqV').textContent = e.target.value; livePreview(); });
  box.querySelector('#cmax').addEventListener('change', livePreview);

  const typeFor = f => {
    if (fmt !== 'keep') return fmt;
    const t = keepType(f);
    return t;
  };

  async function compressOne(f) {
    const img = await loadImage(f);
    let c = imageToCanvas(img);
    const max = +box.querySelector('#cmax').value;
    const { w, h } = dims(img);
    if (max && Math.max(w, h) > max) { const r = max / Math.max(w, h); c = scaleCanvas(c, w * r, h * r); }
    let type = typeFor(f);
    if (type === 'image/webp' && !(await canEncode('image/webp'))) type = 'image/jpeg';
    let q = +box.querySelector('#cq').value / 100;
    let blob = await encode(c, type, q);
    // PNG has no quality knob: if it didn't shrink, try lossy WEBP/JPG only when the user picked a lossy format.
    return { blob, type, w: c.width, h: c.height };
  }

  let previewTimer, previewUrl = [];
  function livePreview() {
    clearTimeout(previewTimer);
    if (!files.length) { prev.style.display = 'none'; return; }
    previewTimer = setTimeout(async () => {
      const f = files[0];
      try {
        const r = await compressOne(f);
        previewUrl.forEach(u => URL.revokeObjectURL(u));
        const a = isHeic(f) ? null : URL.createObjectURL(f), b = URL.createObjectURL(r.blob);
        previewUrl = [a, b].filter(Boolean);
        prev.style.display = '';
        prev.querySelector('#cpA').src = a || b;
        prev.querySelector('#cpB').src = b;
        prev.querySelector('#cpAc').textContent = `Original · ${fmtBytes(f.size)}`;
        const d = 1 - r.blob.size / f.size;
        prev.querySelector('#cpBc').innerHTML = `Compressed · ${fmtBytes(r.blob.size)} · ${d > 0 ? `<span class="saving">${Math.round(d * 100)}% smaller</span>` : `<span class="grow">not smaller</span>`}`;
      } catch (e) { /* preview is optional */ }
    }, 250);
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const items = [];
    let notSmaller = 0;
    for (let i = 0; i < files.length; i++) {
      p.set(i / files.length, `Compressing ${i + 1} of ${files.length}…`);
      await tick();
      const r = await compressOne(files[i]);
      if (r.blob.size >= files[i].size && !isHeic(files[i]) && typeFor(files[i]) === files[i].type) {
        notSmaller++;
        items.push({ blob: files[i], name: files[i].name, before: files[i].size, note: 'already optimal, kept original' });
      } else items.push({ blob: r.blob, name: `${baseName(files[i].name)}-compressed.${MIME_EXT[r.type]}`, before: files[i].size, note: `${r.w}×${r.h}` });
    }
    const saved = items.reduce((s, it) => s + it.before - it.blob.size, 0);
    p.set(1, `Saved ${fmtBytes(Math.max(0, saved))} in total.${notSmaller ? ` ${notSmaller} file(s) were already small. For PNG screenshots, try “WEBP” or “JPG”.` : ''}`);
    if (notSmaller) toast('Some images were already as small as they can be at this quality.');
    showResults(out, items, { zipName: 'compressed-images.zip' });
  }));

  root.append(pick, listBox, box, out);
}
