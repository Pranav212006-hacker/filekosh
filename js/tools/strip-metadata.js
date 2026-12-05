import { dropzone, panel, progress, runJob, showResults, el, esc, baseName, tick, fmtBytes, imageThumb } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { isImage, isHeic, loadImage, imageToCanvas, encode, readExif, stripJpeg, stripPng } from '../lib/image.js';

export async function render(root) {
  let files = [];
  const pick = panel();
  const report = el('<div></div>');
  const box = panel();
  const out = el('<div></div>');
  const prog = progress();
  box.style.display = 'none';

  pick.appendChild(dropzone({ multiple: true, accept: 'image/*,.heic,.heif', title: 'Choose photos', hint: 'See what hidden data your photos carry, then remove it.', filter: isImage, onFiles: async list => { files.push(...list); await analyse(); } }));

  async function analyse() {
    report.innerHTML = ''; out.innerHTML = '';
    box.style.display = files.length ? '' : 'none';
    let gpsCount = 0;
    for (const f of files) {
      const isJpg = /jpe?g/.test(f.type) || /\.jpe?g$/i.test(f.name);
      const ex = isJpg ? readExif(await f.arrayBuffer()) : null;
      const rows = [];
      if (ex) {
        if (ex.gps) { gpsCount++; rows.push(['Location', `<b style="color:var(--err)">GPS ${ex.gps.lat.toFixed(5)}, ${ex.gps.lon.toFixed(5)}</b> · <a href="https://www.openstreetmap.org/?mlat=${ex.gps.lat}&mlon=${ex.gps.lon}#map=16/${ex.gps.lat}/${ex.gps.lon}" target="_blank" rel="noopener">see on map</a>`]); }
        if (ex.make || ex.model) rows.push(['Camera', esc([ex.make, ex.model].filter(Boolean).join(' '))]);
        if (ex.date) rows.push(['Taken', esc(ex.date)]);
        if (ex.software) rows.push(['Software', esc(ex.software)]);
        if (ex.lens) rows.push(['Lens', esc(ex.lens)]);
        if (ex.serial) rows.push(['Serial no.', esc(ex.serial)]);
        if (ex.artist) rows.push(['Owner', esc(ex.artist)]);
      }
      const thumb = isHeic(f) ? null : imageThumb(f);
      const card = el(`<div class="panel" style="padding:14px">
        <div class="row" style="flex-wrap:nowrap;align-items:flex-start">
          <span class="thumb" style="width:64px;height:64px;border-radius:10px;overflow:hidden;flex:none;background:var(--surface-2);display:grid;place-items:center">${thumb ? `<img src="${thumb}" alt="" style="width:100%;height:100%;object-fit:cover">` : icon('image-plus', 22)}</span>
          <div style="flex:1;min-width:0"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</div><div class="hint" style="margin:0 0 8px">${fmtBytes(f.size)}</div>
          ${rows.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : `<span class="hint" style="margin:0">${isJpg ? 'No camera or location data found.' : 'Format may hold hidden data; it will be re-saved clean.'}</span>`}
          </div></div></div>`);
      report.appendChild(card);
    }
    if (gpsCount) report.prepend(el(`<div class="alert">${icon('shield-off', 18)}<span><b>${gpsCount} photo${gpsCount > 1 ? 's reveal' : ' reveals'} the exact place ${gpsCount > 1 ? 'they were' : 'it was'} taken.</b> Anyone you send ${gpsCount > 1 ? 'them' : 'it'} to could find that location. Remove it before sharing.</span></div>`));
  }

  const go = el(`<button class="btn primary" type="button">${icon('eye-off', 20)} Remove metadata from all</button>`);
  const actions = el('<div class="actions" style="margin-top:0"></div>'); actions.appendChild(go);
  box.append(el('<p class="hint" style="margin:0 0 4px">JPG and PNG are cleaned without re-compressing, so quality stays identical. Other formats are re-saved.</p>'), actions, prog.el);

  go.addEventListener('click', () => runJob(go, prog, async p => {
    const items = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      p.set(i / files.length, `Cleaning ${i + 1} of ${files.length}…`); await tick();
      const buf = await f.arrayBuffer();
      let blob, name = f.name, note = 'lossless';
      if (/jpe?g/.test(f.type) || /\.jpe?g$/i.test(f.name)) {
        const ex = readExif(buf);
        if (ex && ex.orientation && ex.orientation !== 1) {
          // Removing EXIF would lose the rotation flag, so bake the rotation in.
          blob = await encode(imageToCanvas(await loadImage(f)), 'image/jpeg', 0.95); note = 'rotation applied, re-saved at 95%';
        } else blob = stripJpeg(buf);
      } else if (/png/.test(f.type)) blob = stripPng(buf);
      else {
        const png = /gif|webp/.test(f.type);
        blob = await encode(imageToCanvas(await loadImage(f)), png ? 'image/png' : 'image/jpeg', 0.95);
        name = `${baseName(f.name)}.${png ? 'png' : 'jpg'}`; note = 're-saved';
      }
      items.push({ blob, name: name.replace(/(\.[^.]+)$/, '-clean$1'), before: f.size, note });
    }
    p.set(1, 'All hidden data removed.');
    showResults(out, items, { zipName: 'clean-photos.zip' });
  }));

  root.append(pick, box, report, out);
}
