import { dropzone, fileList, panel, progress, runJob, showResults, el, baseName, tick, imageThumb, onPaste } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, encode, MIME_EXT, keepType, rotateCanvas } from '../lib/image.js';

export async function render(root) {
  const files = [];
  let rot = 0, fh = false, fv = false, firstCanvas = null;
  const pick = panel();
  const listBox = el('<div></div>');
  const box = panel('Rotate & flip');
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  const add = async list => {
    files.push(...list); draw();
    if (!firstCanvas && files[0]) { firstCanvas = imageToCanvas(await loadImage(files[0])); preview(); }
  };
  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose images', hint: 'The same rotation is applied to every image.', filter: isImage, onFiles: add }));
  onPaste(pick, fs => add(fs.filter(isImage)));
  function draw() {
    listBox.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    if (!files.length) { firstCanvas = null; return; }
    listBox.appendChild(fileList(files, { onChange: draw, thumb: f => isHeic(f) ? null : imageThumb(f) }));
  }

  const bar = el(`<div class="toolbar">
    <button class="btn small" type="button" data-a="l">${icon('undo-2', 16)} Rotate left</button>
    <button class="btn small" type="button" data-a="r">${icon('rotate-cw', 16)} Rotate right</button>
    <button class="btn small" type="button" data-a="h">${icon('flip-horizontal-2', 16)} Mirror</button>
    <button class="btn small" type="button" data-a="v">${icon('flip-horizontal-2', 16, '')} Flip upside down</button>
    <button class="btn small" type="button" data-a="x">Reset</button></div>`);
  const pv = el('<div class="preview" style="min-height:200px"></div>');
  const go = el(`<button class="btn primary" type="button">${icon('check', 20)} Save images</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(bar, pv, actions, prog.el);
  bar.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.a;
    if (a === 'l') rot = (rot + 270) % 360; if (a === 'r') rot = (rot + 90) % 360;
    if (a === 'h') fh = !fh; if (a === 'v') fv = !fv; if (a === 'x') { rot = 0; fh = fv = false; }
    preview();
  }));
  function preview() {
    if (!firstCanvas) return;
    const s = Math.min(1, 900 / Math.max(firstCanvas.width, firstCanvas.height));
    const small = document.createElement('canvas'); small.width = firstCanvas.width * s; small.height = firstCanvas.height * s;
    small.getContext('2d').drawImage(firstCanvas, 0, 0, small.width, small.height);
    pv.innerHTML = ''; pv.appendChild(rotateCanvas(small, rot, fh, fv));
  }

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const items = [];
    for (let i = 0; i < files.length; i++) {
      p.set(i / files.length, `Saving ${i + 1} of ${files.length}…`); await tick();
      const c = rotateCanvas(imageToCanvas(await loadImage(files[i])), rot, fh, fv);
      const type = keepType(files[i]);
      items.push({ blob: await encode(c, type, 0.95), name: `${baseName(files[i].name)}-rotated.${MIME_EXT[type]}` });
    }
    p.set(1, 'Done.');
    showResults(out, items, { zipName: 'rotated-images.zip' });
  }));

  root.append(pick, listBox, box, out);
}
