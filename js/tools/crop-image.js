import { panel, progress, runJob, showResults, el, seg, baseName } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, loadImage, imageToCanvas, encode, MIME_EXT, keepType } from '../lib/image.js';
import { singlePicker } from '../lib/pick.js';
import { cropper } from '../lib/cropper.js';

const RATIOS = [['free', 'Free', null], ['1', '1:1', 1], ['4:3', '4:3', 4 / 3], ['3:4', '3:4', 3 / 4], ['16:9', '16:9', 16 / 9], ['9:16', '9:16', 9 / 16], ['passport', 'Passport 3.5×4.5', 3.5 / 4.5]];

export async function render(root) {
  let file = null, src = null, cr = null;
  const out = el('<div></div>');
  const prog = progress();
  const box = panel('Crop');
  box.style.display = 'none';
  const area = el('<div style="margin-top:14px"></div>');
  const info = el('<p class="hint"></p>');

  const picker = singlePicker({
    accept: 'image/*,.heic,.heif', title: 'Choose an image', filter: isImage,
    onFile: async f => {
      file = f; out.innerHTML = ''; cr?.destroy(); area.innerHTML = '';
      if (!f) { box.style.display = 'none'; return; }
      src = imageToCanvas(await loadImage(f));
      picker.info(`${src.width} × ${src.height} px`);
      box.style.display = '';
      cr = cropper(src, { aspect: ratioSeg.value === 'free' ? null : RATIOS.find(r => r[0] === ratioSeg.value)[2] });
      area.appendChild(cr.el);
      const upd = () => { const r = cr.rect(); info.textContent = `Selection: ${r.w} × ${r.h} px`; };
      cr.el.addEventListener('pointermove', upd); cr.el.addEventListener('pointerup', upd); setTimeout(upd, 100);
    },
  });

  const ratioSeg = seg(RATIOS.map(([v, l]) => ({ value: v, label: l })), 'free', v => cr && cr.setAspect(RATIOS.find(r => r[0] === v)[2]));
  const fmtSel = el(`<label class="field" style="margin-top:14px;max-width:260px"><span>Save as</span><select><option value="keep">Same format</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WEBP</option></select></label>`);
  const go = el(`<button class="btn primary" type="button">${icon('crop', 20)} Crop image</button>`);
  const actions = el('<div class="actions"></div>'); actions.appendChild(go);
  box.append(ratioSeg, area, info, fmtSel, actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const c = cr.crop();
    const v = fmtSel.querySelector('select').value;
    const type = v === 'keep' ? keepType(file) : v;
    const blob = await encode(c, type, 0.92);
    p.set(1, 'Done.');
    showResults(out, [{ blob, name: `${baseName(file.name)}-cropped.${MIME_EXT[type]}`, note: `${c.width}×${c.height}` }]);
  }));

  root.append(picker, box, out);
}
