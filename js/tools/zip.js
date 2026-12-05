import { dropzone, fileList, panel, progress, runJob, showResults, el, seg, libs, toast, fmtBytes } from '../lib/ui.js';
import { icon } from '../lib/icons.js';

export async function render(root) {
  let mode = 'make';
  const modeBox = panel();
  const body = el('<div></div>');
  const out = el('<div></div>');
  modeBox.appendChild(seg([{ value: 'make', label: 'Make a ZIP' }, { value: 'open', label: 'Open a ZIP' }], mode, v => { mode = v; out.innerHTML = ''; show(); }));

  function show() { body.innerHTML = ''; (mode === 'make' ? makeUI : openUI)(); }

  function makeUI() {
    const files = [];
    const pick = panel(), listBox = el('<div></div>'), box = panel(), prog = progress();
    box.style.display = 'none';
    const add = l => { files.push(...l); draw(); };
    pick.appendChild(dropzone({ multiple: true, title: 'Choose files to pack', hint: 'Any type of file', onFiles: add }));
    function draw() {
      listBox.innerHTML = ''; box.style.display = files.length ? '' : 'none';
      if (!files.length) return;
      listBox.appendChild(fileList(files, { onChange: draw }));
      listBox.appendChild(dropzone({ multiple: true, compact: true, title: 'Add more', hint: '', onFiles: add }));
    }
    box.insertAdjacentHTML('beforeend', `<div class="opts"><label class="field"><span>ZIP name</span><input type="text" id="zN" value="files.zip"></label>
      <label class="field"><span>Compression</span><select id="zL"><option value="6">Normal</option><option value="9">Maximum (slower)</option><option value="0">None (fastest)</option></select></label></div>`);
    const go = el(`<button class="btn primary" type="button">${icon('file-archive', 20)} Create ZIP</button>`);
    const a = el('<div class="actions"></div>'); a.appendChild(go); box.append(a, prog.el);
    go.addEventListener('click', () => runJob(go, prog, async p => {
      const JSZip = await libs.jszip(); const zip = new JSZip();
      const used = new Set();
      for (const f of files) { let n = f.name, k = 1; while (used.has(n)) n = f.name.replace(/(\.[^.]+)?$/, ` (${++k})$1`); used.add(n); zip.file(n, f); }
      const lvl = +box.querySelector('#zL').value;
      const blob = await zip.generateAsync({ type: 'blob', compression: lvl ? 'DEFLATE' : 'STORE', compressionOptions: { level: lvl || 1 } }, m => p.set(m.percent / 100, `Packing… ${Math.round(m.percent)}%`));
      let name = box.querySelector('#zN').value.trim() || 'files.zip'; if (!/\.zip$/i.test(name)) name += '.zip';
      p.set(1, 'Done.');
      showResults(out, [{ blob, name, before: files.reduce((s, f) => s + f.size, 0), note: `${files.length} files` }]);
    }));
    body.append(pick, listBox, box);
  }

  function openUI() {
    const pick = panel();
    pick.appendChild(dropzone({ accept: '.zip,application/zip', title: 'Choose a .zip file', filter: f => /\.zip$/i.test(f.name) || /zip/.test(f.type), wrongType: 'Please choose a .zip file. (RAR and 7z are not supported.)', onFiles: async ([f]) => {
      try {
        const JSZip = await libs.jszip();
        const zip = await JSZip.loadAsync(f);
        const entries = Object.values(zip.files).filter(e => !e.dir && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.name));
        if (!entries.length) { toast('This ZIP is empty.'); return; }
        if (entries.length > 300) toast(`Showing the first 300 of ${entries.length} files.`);
        const items = [];
        for (const e of entries.slice(0, 300)) {
          const blob = await e.async('blob');
          items.push({ blob: new Blob([blob], { type: mimeFor(e.name) }), name: e.name.split('/').pop(), note: e.name.includes('/') ? e.name.replace(/\/[^/]+$/, '/') : '' });
        }
        showResults(out, items, { title: `${entries.length} file${entries.length > 1 ? 's' : ''} inside (${fmtBytes(f.size)} ZIP)`, zipName: f.name });
      } catch (err) { console.error(err); toast(/encrypt|password/i.test(err.message) ? 'This ZIP is password-protected, which is not supported.' : 'Could not open this ZIP. It may be damaged.', 5000); }
    } }));
    body.append(pick);
  }

  show();
  root.append(modeBox, body, out);
}

function mimeFor(n) {
  const e = (n.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain' }[e] || 'application/octet-stream';
}
