// Shared UI building blocks for every tool.
import { icon } from './icons.js';

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export const baseName = name => name.replace(/\.[^.]+$/, '');
export const extOf = name => (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();

// Keep file names safe on every OS.
export function safeName(name) {
  return name.replace(/[\\/:*?"<>|#&']+/g, '_').replace(/\s+/g, ' ').trim() || 'file';
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

export const inApp = !!window.FileKoshAndroid;

export function download(blob, name) {
  if (inApp) { saveInApp(blob, safeName(name)); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = safeName(name);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Android app: stream the file to the phone's Downloads folder through the native bridge.
async function saveInApp(blob, name) {
  const A = window.FileKoshAndroid;
  const id = A.begin(name, blob.type || 'application/octet-stream');
  if (!id) { toast('Could not save the file. Check that the phone has free space.', 4000); return; }
  const CHUNK = 768 * 1024;
  try {
    for (let o = 0; o < blob.size; o += CHUNK) {
      const u = new Uint8Array(await blob.slice(o, o + CHUNK).arrayBuffer());
      let bin = '';
      for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      if (!A.write(id, btoa(bin))) throw new Error('write failed');
    }
    if (!A.finish(id)) throw new Error('finish failed');
  } catch (e) {
    A.finish(id);
    toast('Saving failed. Please try again.', 4000);
  }
}

// Lazy-load a classic <script> library once.
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  return loaded[src];
}

export const libs = {
  pdfLib: () => loadScript('vendor/pdf-lib.min.js').then(() => window.PDFLib),
  jszip: () => loadScript('vendor/jszip.min.js').then(() => window.JSZip),
  heic: () => loadScript('vendor/heic2any.min.js').then(() => window.heic2any),
  mammoth: () => loadScript('vendor/mammoth.browser.min.js').then(() => window.mammoth),
  html2canvas: () => loadScript('vendor/html2canvas.min.js').then(() => window.html2canvas),
  docx: () => loadScript('vendor/docx.iife.js').then(() => window.docx),
  tesseract: () => loadScript('vendor/tesseract/tesseract.min.js').then(() => window.Tesseract),
};

// ---------- drop zone ----------
// opts: { accept, multiple, title, hint, compact, onFiles(files) }
export function dropzone(opts) {
  const z = el(`<label class="drop ${opts.compact ? 'compact' : ''}">
    <span class="up">${icon(opts.compact ? 'plus' : 'upload', opts.compact ? 20 : 26)}</span>
    <span><strong>${esc(opts.title || (opts.multiple ? 'Choose files' : 'Choose a file'))}</strong>${opts.compact ? '' : '<br>'}
    <small>${esc(opts.hint || 'or drag and drop here')}</small></span>
    <input type="file" ${opts.multiple ? 'multiple' : ''} ${opts.accept ? `accept="${opts.accept}"` : ''}>
  </label>`);
  const input = z.querySelector('input');
  const take = list => {
    let files = [...list];
    if (opts.filter) files = files.filter(opts.filter);
    if (!files.length) { toast(opts.wrongType || 'That file type is not supported here.'); return; }
    opts.onFiles(opts.multiple ? files : [files[0]]);
  };
  input.addEventListener('change', () => { if (input.files.length) take(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.remove('over'); }));
  z.addEventListener('drop', e => { if (e.dataTransfer.files.length) take(e.dataTransfer.files); });
  return z;
}

// Paste images from the clipboard into a tool (desktop convenience).
export function onPaste(container, cb) {
  const h = e => {
    if (!document.body.contains(container)) { window.removeEventListener('paste', h); return; }
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); cb(files); }
  };
  window.addEventListener('paste', h);
}

// ---------- file list with reorder / remove ----------
// opts: { reorder, onChange(files), thumb(file) => Promise<url|null> }
export function fileList(files, opts = {}) {
  const ul = el('<ul class="files"></ul>');
  const draw = () => {
    ul.innerHTML = '';
    files.forEach((f, i) => {
      const li = el(`<li class="file">
        <span class="thumb">${icon('file-text', 20)}</span>
        <span class="meta"><div class="name">${esc(f.name)}</div><div class="size">${fmtBytes(f.size)}</div></span>
        ${opts.reorder ? `<button class="mini" type="button" data-a="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('chevron-up', 18)}</button>
        <button class="mini" type="button" data-a="down" aria-label="Move down" ${i === files.length - 1 ? 'disabled' : ''}>${icon('chevron-down', 18)}</button>` : ''}
        <button class="mini danger" type="button" data-a="rm" aria-label="Remove ${esc(f.name)}">${icon('x', 18)}</button>
      </li>`);
      li.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        const a = b.dataset.a;
        if (a === 'rm') files.splice(i, 1);
        if (a === 'up') [files[i - 1], files[i]] = [files[i], files[i - 1]];
        if (a === 'down') [files[i + 1], files[i]] = [files[i], files[i + 1]];
        draw(); opts.onChange && opts.onChange(files);
      }));
      if (opts.thumb) {
        Promise.resolve(opts.thumb(f)).then(url => {
          if (url) li.querySelector('.thumb').innerHTML = `<img src="${url}" alt="" style="width:100%;height:100%;object-fit:cover">`;
        }).catch(() => {});
      }
      ul.appendChild(li);
    });
  };
  draw();
  ul.redraw = draw;
  return ul;
}

// Cache of object URLs for image thumbnails.
const thumbCache = new WeakMap();
export function imageThumb(file) {
  if (!/^image\/(jpeg|png|webp|gif|bmp|avif|svg\+xml)$/.test(file.type)) return null;
  if (!thumbCache.has(file)) thumbCache.set(file, URL.createObjectURL(file));
  return thumbCache.get(file);
}

// ---------- progress ----------
export function progress() {
  const p = el(`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div class="bar"><i></i></div><p></p></div>`);
  const bar = p.querySelector('i'), txt = p.querySelector('p');
  return {
    el: p,
    set(frac, text) {
      p.classList.add('on');
      const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
      bar.style.width = pct + '%'; p.setAttribute('aria-valuenow', pct);
      if (text != null) txt.textContent = text;
    },
    hide() { p.classList.remove('on'); },
  };
}

// ---------- results ----------
// items: [{ blob, name, before?: number, note?: string }]
export function showResults(container, items, opts = {}) {
  container.innerHTML = '';
  if (!items.length) return;
  const panel = el(`<div class="panel"><h2>${esc(opts.title || (items.length > 1 ? `Done: ${items.length} files ready` : 'Done: your file is ready'))}</h2><div class="results"></div><div class="actions"></div></div>`);
  const list = panel.querySelector('.results');
  items.forEach(it => {
    let delta = '';
    if (it.before) {
      const d = 1 - it.blob.size / it.before;
      delta = d >= 0.005 ? ` · <span class="saving">${Math.round(d * 100)}% smaller</span>`
        : d <= -0.005 ? ` · <span class="grow">${Math.round(-d * 100)}% bigger</span>` : ' · same size';
      delta = `${fmtBytes(it.before)} → ${fmtBytes(it.blob.size)}${delta}`;
    } else delta = fmtBytes(it.blob.size);
    const r = el(`<div class="result">
      <span class="thumb" style="width:42px;height:42px;border-radius:8px;overflow:hidden;display:grid;place-items:center;background:var(--surface);flex:none;color:var(--ok)">${icon('check', 20)}</span>
      <span class="meta"></span>
      <button class="btn small" type="button">${icon('download', 18)} Save</button>
    </div>`);
    const meta = r.querySelector('.meta');
    meta.append(renameField(it), el(`<div class="size">${delta}${it.note ? ` · ${esc(it.note)}` : ''}</div>`));
    if (it.blob.type.startsWith('image/') && !it.blob.type.includes('heic')) {
      const u = URL.createObjectURL(it.blob);
      r.querySelector('.thumb').innerHTML = `<img src="${u}" alt="" style="width:100%;height:100%;object-fit:cover">`;
    }
    r.querySelector('button').addEventListener('click', () => download(it.blob, it.name));
    list.appendChild(r);
  });
  const actions = panel.querySelector('.actions');
  if (items.length > 1) {
    const zipItem = { name: opts.zipName || 'filekosh.zip' };
    const zipRow = el('<div class="field" style="flex:1 1 100%"><span>ZIP file name</span></div>');
    zipRow.appendChild(renameField(zipItem));
    actions.appendChild(zipRow);
    const zipBtn = el(`<button class="btn primary" type="button">${icon('file-archive', 20)} Save all as ZIP</button>`);
    zipBtn.addEventListener('click', async () => {
      zipBtn.disabled = true;
      try {
        const JSZip = await libs.jszip();
        const zip = new JSZip();
        const used = new Set();
        for (const it of items) {
          let n = safeName(it.name), k = 1;
          while (used.has(n)) n = safeName(it.name).replace(/(\.[^.]+)?$/, ` (${++k})$1`);
          used.add(n); zip.file(n, it.blob);
        }
        download(await zip.generateAsync({ type: 'blob' }), zipItem.name);
      } finally { zipBtn.disabled = false; }
    });
    actions.appendChild(zipBtn);
  } else {
    const b = el(`<button class="btn primary" type="button">${icon('download', 20)} Download</button>`);
    b.addEventListener('click', () => download(items[0].blob, items[0].name));
    actions.appendChild(b);
  }
  list.insertAdjacentHTML('afterend', `<p class="hint" style="margin:8px 0 0">${icon('pen-line', 14)} Tap a file name to rename it before saving.</p>`);
  if (opts.extra) opts.extra(panel);
  container.appendChild(panel);
  if (opts.autoDownload !== false && items.length === 1 && opts.autoDownload) download(items[0].blob, items[0].name);
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Editable file name; keeps the extension fixed so the file still opens.
export function renameField(it) {
  const m = it.name.match(/^(.*?)(\.[^.]+)?$/);
  const ext = m[2] || '';
  const f = el(`<label class="rename"><input type="text" value="${esc(m[1])}" aria-label="File name" spellcheck="false" autocomplete="off"><span>${esc(ext)}</span></label>`);
  const inp = f.querySelector('input');
  inp.addEventListener('input', () => { it.name = (inp.value.trim() || m[1]) + ext; });
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  return f;
}

// ---------- small form helpers ----------
export function seg(options, value, onChange) {
  const s = el(`<div class="seg" role="group">${options.map(o => `<button type="button" data-v="${esc(o.value)}" aria-pressed="${o.value === value}">${esc(o.label)}</button>`).join('')}</div>`);
  s.value = value;
  s.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    s.value = b.dataset.v; onChange && onChange(s.value);
  }));
  return s;
}

export function panel(title) {
  return el(`<div class="panel">${title ? `<h2>${esc(title)}</h2>` : ''}</div>`);
}

// Run a job with progress + error handling. job(progressObj) returns result.
export async function runJob(btn, prog, job) {
  btn.disabled = true;
  const label = btn.innerHTML;
  btn.innerHTML = `${icon('zap', 20)} Working…`;
  try {
    const result = await job(prog);
    try {
      const id = (location.hash.replace(/^#\/?/, '') || window.FK_TOOL || '').split('?')[0];
      if (id && window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: 'used-' + id, title: 'Used: ' + id, event: true });
    } catch (e) {}
    return result;
  } catch (err) {
    console.error(err);
    const msg = /password|encrypt/i.test(err.message || '') ? 'This PDF is password-protected. Remove the password first, then try again.' : (err.userMessage || err.message || 'Something went wrong.');
    toast(msg, 5000);
    prog && prog.set(0, 'Failed: ' + msg);
    return null;
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

// Parse "1-3, 5, 8-" style page ranges into arrays of 0-based indexes.
export function parseRanges(str, total) {
  const groups = [];
  for (const part of str.split(/[,;]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d*)\s*[-–to]+\s*(\d*)$/i);
    let a, b;
    if (m) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : total; }
    else if (/^\d+$/.test(p)) { a = b = +p; }
    else throw Object.assign(new Error(`“${p}” is not a page range`), { userMessage: `“${p}” is not a page range. Use something like 1-3, 5, 8-10.` });
    if (a < 1 || b > total || a > b) throw Object.assign(new Error('range'), { userMessage: `Pages must be between 1 and ${total}. Check “${p}”.` });
    const g = []; for (let i = a; i <= b; i++) g.push(i - 1);
    groups.push(g);
  }
  if (!groups.length) throw Object.assign(new Error('empty'), { userMessage: 'Type the pages you want, like 1-3, 5.' });
  return groups;
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
// Yield to the browser so the progress bar can repaint during long loops.
export const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
