import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, baseName, tick, imageThumb, onPaste, fmtBytes, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, encode, encodeUnder, padTo, MIME_EXT, keepType, canEncode } from '../lib/image.js';

export async function render(root) {
  const files = [];
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('Target size');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const add = list => { files.push(...list); draw(); };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose images', hint: 'Photos, scans or signatures', filter: isImage, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(isImage)));

  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) return;
    listBox.appendChild(fileList(files, { onChange: draw, thumb: f => isHeic(f) ? null : imageThumb(f) }));
  }

  let mode = 'under', fmt = 'image/jpeg';
  const modeSeg = seg([{ value: 'under', label: 'Reduce to under' }, { value: 'atleast', label: 'Increase to at least' }, { value: 'between', label: 'Between' }], mode, v => { mode = v; sync(); });
  const fields = el(`<div class="opts" style="margin-top:14px">
    <label class="field" id="kMinF"><span>Minimum</span><div class="row" style="flex-wrap:nowrap"><input type="number" id="kMin" min="1" value="20" style="flex:1"><select id="kMinU" style="width:84px"><option value="1">KB</option><option value="1024">MB</option></select></div></label>
    <label class="field" id="kMaxF"><span>Maximum</span><div class="row" style="flex-wrap:nowrap"><input type="number" id="kMax" min="1" value="50" style="flex:1"><select id="kMaxU" style="width:84px"><option value="1">KB</option><option value="1024">MB</option></select></div></label>
  </div>`);
  const chips = el(`<div class="row" style="margin-top:10px">${[[10, 'KB'], [20, 'KB'], [50, 'KB'], [100, 'KB'], [200, 'KB'], [500, 'KB'], [1, 'MB'], [2, 'MB']].map(([n, u]) => `<button type="button" class="chip" data-n="${n}" data-u="${u}">${n} ${u}</button>`).join('')}</div>`);
  const shrinkRow = el(`<label class="check"><input type="checkbox" id="kShrink" checked> If needed, also reduce the pixel size to reach the target</label>`);
  const fmtLabel = el('<div class="field" style="margin-top:10px"><span>Save as</span></div>');
  const fmtSeg = seg([{ value: 'image/jpeg', label: 'JPG (most forms)' }, { value: 'keep', label: 'Same format' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WEBP' }], fmt, v => fmt = v);
  const help = el(`<div class="note">${icon('sparkles', 18)}<span>Results are made safe for both ways websites count KB (1000 or 1024 bytes). To make a file bigger, FileKosh re-saves it at top quality and then adds invisible padding. The picture is not changed.</span></div>`);
  const go = el(`<button class="btn primary" type="button">${icon('scaling', 20)} Resize to target</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(modeSeg, fields, chips, shrinkRow, fmtLabel, fmtSeg, help, actions, prog.el);

  const q = s => box.querySelector(s);
  function sync() {
    q('#kMinF').style.display = mode === 'under' ? 'none' : '';
    q('#kMaxF').style.display = mode === 'atleast' ? 'none' : '';
    shrinkRow.style.display = mode === 'atleast' ? 'none' : '';
  }
  sync();
  chips.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
    const target = mode === 'atleast' ? 'Min' : 'Max';
    q(`#k${target}`).value = c.dataset.n; q(`#k${target}U`).value = c.dataset.u === 'MB' ? '1024' : '1';
    chips.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x === c)));
  }));

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const minKB = mode === 'under' ? 0 : (+q('#kMin').value || 0) * +q('#kMinU').value;
    const maxKB = mode === 'atleast' ? Infinity : (+q('#kMax').value || 0) * +q('#kMaxU').value;
    if (mode !== 'atleast' && !maxKB) { toast('Enter the maximum size.'); return; }
    if (mode !== 'under' && !minKB) { toast('Enter the minimum size.'); return; }
    if (minKB && maxKB !== Infinity && minKB > maxKB) { toast('Minimum must be smaller than maximum.'); return; }
    // Safe byte bounds: under max for 1000-byte KB, over min for 1024-byte KB.
    let lo = Math.ceil(minKB * 1024), hi = maxKB === Infinity ? Infinity : Math.floor(maxKB * 1000);
    if (lo > hi) { const mid = Math.round((minKB * 1000 + maxKB * 1024) / 2); lo = hi = mid; }
    const items = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      p.set(i / files.length, `Working on ${f.name} (${i + 1} of ${files.length})…`);
      await tick();
      let type = fmt === 'keep' ? keepType(f) : fmt;
      if (type === 'image/webp' && !(await canEncode(type))) type = 'image/jpeg';
      const c = imageToCanvas(await loadImage(f), type === 'image/jpeg' ? '#ffffff' : null);
      let r;
      if (hi === Infinity) r = { blob: await encode(c, type, 0.95), width: c.width, height: c.height };
      else {
        // Aim a little below the ceiling; leave room for the 'at least' padding to land in range.
        const aim = lo ? Math.max(lo, hi - Math.min(2048, (hi - lo) * 0.25)) : hi - 64;
        r = await encodeUnder(c, type, aim, { allowScale: q('#kShrink').checked });
      }
      let blob = r.blob, note = `${r.width}×${r.height}`;
      if (lo && blob.size < lo) {
        const target = hi === Infinity ? lo + 512 : Math.round((lo + hi) / 2);
        blob = await padTo(blob, Math.max(lo + 16, Math.min(target, hi)));
        note += ' · padded up';
      }
      if (r.over || (hi !== Infinity && blob.size > hi)) note += ` · couldn't get under ${fmtBytes(hi)}`;
      else if (r.scaled) note += ' · pixel size reduced';
      items.push({ blob, name: `${baseName(f.name)}-${Math.round(blob.size / 1024)}kb.${MIME_EXT[type]}`, before: f.size, note });
    }
    p.set(1, 'Done. Check the sizes below.');
    showResults(out, items, { zipName: 'resized-kb.zip' });
  }));

  root.append(pick, listBox, box, out);
}
