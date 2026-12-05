import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, baseName, tick, imageThumb, onPaste, toast } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, encode, canEncode, MIME_EXT, setDpi } from '../lib/image.js';

export async function render(root, opts) {
  const files = [];
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('Convert to');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const add = list => { files.push(...list); draw(); };
  pick.appendChild(dropzone({
    multiple: true, accept: opts.from === 'HEIC' ? '.heic,.heif,image/heic,image/heif' : 'image/*,.heic,.heif',
    title: opts.from ? `Choose ${opts.from} images` : 'Choose images', hint: 'You can pick many at once.', filter: isImage, onFiles: add,
  }));
  onPaste(pick, fs => add(fs.filter(isImage)));

  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) return;
    listBox.appendChild(fileList(files, { onChange: draw, thumb: f => isHeic(f) ? null : imageThumb(f) }));
    listBox.appendChild(dropzone({ multiple: true, compact: true, accept: 'image/*,.heic,.heif', title: 'Add more', hint: '', filter: isImage, onFiles: add }));
  }

  const formats = [
    { value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WEBP' },
    { value: 'image/avif', label: 'AVIF' }, { value: 'image/bmp', label: 'BMP' }, { value: 'image/x-icon', label: 'ICO (favicon)' },
  ];
  let to = opts.to || 'image/jpeg';
  const fmtSeg = seg(formats, to, v => { to = v; sync(); });
  const qRow = el(`<label class="field" style="margin-top:14px;max-width:340px"><span>Quality: <b id="ciQv">90</b></span><input type="range" id="ciQ" min="40" max="100" value="90"></label>`);
  const bgRow = el(`<label class="field" style="margin-top:14px;max-width:340px"><span>Background for transparent areas</span><input type="color" id="ciBg" value="#ffffff"></label>`);
  const note = el('<p class="hint"></p>');
  qRow.querySelector('input').addEventListener('input', e => qRow.querySelector('#ciQv').textContent = e.target.value);
  async function sync() {
    qRow.style.display = /jpeg|webp|avif/.test(to) ? '' : 'none';
    bgRow.style.display = /jpeg|bmp/.test(to) ? '' : 'none';
    note.textContent = to === 'image/x-icon' ? 'Makes a favicon with 16–256 px sizes inside one .ico file.' : '';
    if (to === 'image/avif' && !(await canEncode('image/avif'))) note.textContent = 'Your browser cannot create AVIF files. Pick another format, or try Chrome on a computer.';
  }
  sync();
  const go = el(`<button class="btn primary" type="button">${icon('repeat', 20)} Convert</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(fmtSeg, qRow, bgRow, note, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    if (/avif|webp/.test(to) && !(await canEncode(to))) { toast(`Your browser can't create ${to.split('/')[1].toUpperCase()} files.`); return; }
    const q = +box.querySelector('#ciQ').value / 100, bg = box.querySelector('#ciBg').value;
    const items = [];
    for (let i = 0; i < files.length; i++) {
      p.set(i / files.length, `Converting ${i + 1} of ${files.length}…`);
      await tick();
      const img = await loadImage(files[i]);
      let c = imageToCanvas(img, /jpeg|bmp/.test(to) ? bg : null);
      let blob = await encode(c, to, q);
      if (to === 'image/jpeg' || to === 'image/png') blob = await setDpi(blob, 96);
      items.push({ blob, name: `${baseName(files[i].name)}.${MIME_EXT[to]}`, before: files[i].size });
    }
    p.set(1, `Converted ${items.length} image${items.length > 1 ? 's' : ''}.`);
    showResults(out, items, { zipName: `converted-${MIME_EXT[to]}.zip` });
  }));

  root.append(pick, listBox, box, out);
}
