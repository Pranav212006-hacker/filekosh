// Single-file picker: shows a drop zone, then the chosen file with a "Change" button.
import { dropzone, el, esc, fmtBytes, panel, toast } from './ui.js';
import { icon } from './icons.js';

export function singlePicker({ accept, title, hint, filter, wrongType, onFile }) {
  const box = panel();
  const show = () => {
    box.innerHTML = '';
    box.appendChild(dropzone({ accept, title, hint, filter, wrongType, onFiles: async ([f]) => {
      box.innerHTML = '';
      const row = el(`<div class="file"><span class="thumb">${icon('file-text', 20)}</span>
        <span class="meta"><div class="name">${esc(f.name)}</div><div class="size">${fmtBytes(f.size)} <span class="pinfo"></span></div></span>
        <button class="btn small" type="button">Change file</button></div>`);
      row.querySelector('button').addEventListener('click', () => { show(); onFile(null); });
      box.appendChild(row);
      box.info = t => { row.querySelector('.pinfo').textContent = t ? '· ' + t : ''; };
      try { await onFile(f, row); } catch (e) {
        console.error(e);
        toast(e.name === 'PasswordException' || /password/i.test(e.message || '') ? 'This PDF is password-protected. Remove the password first, then try again.'
          : (e.userMessage || `Couldn't open “${f.name}”. The file may be damaged.`), 5000);
        show(); onFile(null);
      }
    } }));
  };
  show();
  return box;
}

export const PDF_ACCEPT = 'application/pdf,.pdf';
