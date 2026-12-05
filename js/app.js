import { TOOLS, CATEGORIES, findTool, catColor } from './tools/registry.js';
import { icon } from './lib/icons.js';
import { esc, inApp } from './lib/ui.js';

const APK_URL = 'https://github.com/Pranav212006-hacker/filekosh/releases/latest/download/FileKosh.apk';
if (inApp) document.documentElement.classList.add('in-app');

const view = document.getElementById('view');
const search = document.getElementById('search');
const themeBtn = document.getElementById('themeBtn');
document.getElementById('searchIc').innerHTML = icon('search', 18);

// ---------- theme ----------
function currentTheme() {
  const t = document.documentElement.dataset.theme;
  if (t) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function paintThemeBtn() { themeBtn.innerHTML = icon(currentTheme() === 'dark' ? 'sun' : 'moon', 20); }
themeBtn.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('fk-theme', next); } catch (e) {}
  paintThemeBtn();
});
function paintThemeBtnAndBars() { paintThemeBtn(); if (inApp) try { window.FileKoshAndroid.setDark(currentTheme() === 'dark'); } catch (e) {} }
themeBtn.addEventListener('click', paintThemeBtnAndBars);
paintThemeBtnAndBars();

// ---------- home ----------
let activeCat = 'all';

function card(t) {
  return `<a class="card" href="${t.id}/" style="--cc:${catColor(t.cat)}">
    ${t.badge ? `<span class="new">${esc(t.badge)}</span>` : ''}
    <span class="tile">${icon(t.icon, 24)}</span>
    <span class="txt"><h3>${esc(t.name)}</h3>
    <p>${esc(t.desc)}</p></span>
  </a>`;
}

function matches(t, q) {
  if (!q) return true;
  const hay = `${t.name} ${t.desc} ${t.keys || ''} ${t.cat}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

function renderGrid() {
  const q = search.value.trim();
  const box = document.getElementById('toolGrid');
  if (!box) return;
  const list = TOOLS.filter(t => (activeCat === 'all' || t.cat === activeCat) && matches(t, q));
  if (!list.length) { box.innerHTML = `<p class="empty">No tool matches “${esc(q)}”. Try “pdf”, “jpg” or “compress”.</p>`; return; }
  if (activeCat === 'all' && !q) {
    box.innerHTML = CATEGORIES.filter(c => c.id !== 'all').map(c => {
      const ts = list.filter(t => t.cat === c.id);
      return `<div class="section-h"><h2>${c.name} tools</h2><span>${ts.length}</span></div><div class="grid">${ts.map(card).join('')}</div>`;
    }).join('');
  } else {
    box.innerHTML = `<div class="section-h"><h2>${q ? 'Results' : CATEGORIES.find(c => c.id === activeCat).name + ' tools'}</h2><span>${list.length}</span></div><div class="grid">${list.map(card).join('')}</div>`;
  }
}

function renderHome() {
  document.title = 'FileKosh – Free PDF & Image Tools That Never Upload Your Files';
  view.innerHTML = `
    <section class="hero">
      <h1>Every file tool you need, <span class="grad">without uploading a thing.</span></h1>
      <p>Convert, compress, edit and sign PDFs and images right on your phone or computer. Your files never leave your device.</p>
      <div class="badges">
        <span class="badge">${icon('lock', 16)} No uploads</span>
        <span class="badge">${icon('wifi-off', 16)} Works offline</span>
        <span class="badge">${icon('zap', 16)} Free, no sign-up</span>
        <span class="badge">${icon('shield-check', 16)} No watermarks</span>
      </div>
    </section>
    <nav class="cats" aria-label="Tool categories">
      ${CATEGORIES.map(c => `<button class="chip" type="button" data-cat="${c.id}" aria-pressed="${c.id === activeCat}">${c.name}</button>`).join('')}
    </nav>
    <div id="toolGrid"></div>
    <section class="how" aria-label="Why FileKosh">
      <div>${icon('lock', 26)}<h3>Private by design</h3><p>Most online converters upload your files to their servers. FileKosh does all the work inside your browser, so nothing is sent anywhere.</p></div>
      <div class="web-only">${icon('smartphone', 26)}<h3>Get the app</h3><p>On Android, <a href="${APK_URL}">download the FileKosh app (APK)</a>. It works fully offline. Or use your browser's “Install app” / “Add to Home screen” option on any phone or computer.</p></div>
      <div class="app-only">${icon('wifi-off', 26)}<h3>Fully offline app</h3><p>This app has no internet permission at all. Everything it needs is inside the app, and saved files go to Downloads/FileKosh.</p></div>
      <div>${icon('sparkles', 26)}<h3>Made for real tasks</h3><p>Exam-form photos to exact KB, Aadhaar and mark-sheet scans to PDF, signing documents, iPhone HEIC photos and more.</p></div>
    </section>`;
  view.querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => {
    activeCat = b.dataset.cat;
    view.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderGrid();
  }));
  renderGrid();
}

function renderAbout() {
  document.title = 'How FileKosh works';
  view.innerHTML = `<div class="tool prose">
    <a class="back" href="./">${icon('arrow-left', 18)} All tools</a>
    <h1>How FileKosh keeps your files private</h1>
    <p>FileKosh is a static website: plain HTML, CSS and JavaScript. When you open a tool, your browser downloads the tool's code once. After that, every file you choose is read and processed by that code <b>on your own device</b>.</p>
    <h2>What never happens</h2>
    <ul>
      <li>Your files are never uploaded to any server. There is no server to upload them to.</li>
      <li>No account, no cookies, no ads.</li>
      <li>No watermarks and no daily limits.</li>
    </ul>
    <h2>Visit counting</h2>
    <p>FileKosh counts page visits anonymously with <a href="https://www.goatcounter.com" target="_blank" rel="noopener">GoatCounter</a>, so I know how many people use it and which tools help most. It uses no cookies and collects no personal data, and it never sees your files or anything about them. The Android app doesn't count anything at all.</p>
    <h2>Everything else is built in</h2>
    <p>Every library, font and even the OCR language models (English, Hindi, Marathi) are part of FileKosh itself, so the tools work without contacting other servers.</p>
    <h2>Check it yourself</h2>
    <p>Open FileKosh once, turn on airplane mode, and use any tool. It keeps working.</p>
    <h2>Built with open-source libraries</h2>
    <p>pdf-lib, PDF.js (Mozilla), docx, mammoth, heic2any, JSZip, html2canvas, Tesseract.js with tessdata models, Lucide icons and the Inter font. Their licenses are in the <code>vendor/licenses</code> folder.</p>
  </div>`;
}

// ---------- tool pages ----------
let navToken = 0;
async function renderTool(t) {
  const token = ++navToken;
  if (window.FK_TOOL !== t.id) document.title = `${t.name} — FileKosh`;
  view.innerHTML = `<div class="tool" style="--cc:${catColor(t.cat)}">
    <a class="back" href="./">${icon('arrow-left', 18)} All tools</a>
    <div class="tool-h"><span class="tile">${icon(t.icon, 28)}</span><h1>${esc(t.name)}</h1></div>
    <p class="tool-desc">${esc(t.desc)}</p>
    <div class="private">${icon('lock', 14)} Runs on your device. Files are not uploaded.</div>
    <div id="toolBody"><div class="panel"><p class="hint">Loading tool…</p></div></div>
  </div>`;
  try {
    const mod = await import(`./tools/${t.module}.js`);
    if (token !== navToken) return;
    const body = document.getElementById('toolBody');
    body.innerHTML = '';
    await mod.render(body, t.opts || {}, t);
  } catch (err) {
    console.error(err);
    if (token !== navToken) return;
    document.getElementById('toolBody').innerHTML = `<div class="panel"><p>This tool couldn't load. Check your connection and refresh the page.</p><p class="hint">${esc(err.message || String(err))}</p></div>`;
  }
}

// Each tool has its own page (e.g. merge-pdf/) that sets window.FK_TOOL, so Google can
// index every tool. Old #/tool links still work.
const pageTool = window.FK_TOOL || document.documentElement.dataset.tool || '';
document.getElementById('skipLink')?.addEventListener('click', e => { e.preventDefault(); view.focus(); });
function currentId() { return location.hash.replace(/^#\/?/, '').split('?')[0] || pageTool; }

function route() {
  const id = currentId();
  if (!id) renderHome();
  else if (id === 'about') renderAbout();
  else {
    const t = findTool(id);
    if (t) renderTool(t); else { location.href = './'; return; }
  }
  window.scrollTo(0, 0);
}

search.addEventListener('input', () => {
  if (currentId()) { location.href = './?q=' + encodeURIComponent(search.value); return; }
  renderGrid();
});
search.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const first = document.querySelector('#toolGrid .card');
    if (first) first.click();
  }
});
window.addEventListener('hashchange', route);
const q0 = new URLSearchParams(location.search).get('q');
route();
if (q0 && !currentId()) { search.value = q0; renderGrid(); search.focus(); }

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !inApp) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
