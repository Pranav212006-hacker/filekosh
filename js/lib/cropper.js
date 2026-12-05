// Interactive crop box over an image canvas. Works with mouse and touch.
import { el } from './ui.js';

export function cropper(src, { aspect = null, maxH = 460 } = {}) {
  const stage = el('<div class="stage" style="margin:0 auto;overflow:hidden"></div>');
  const view = document.createElement('canvas');
  const box = el('<div class="cropbox"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i></div>');
  stage.append(view, box);
  const wrap = el('<div style="text-align:center;background:var(--surface-2);border-radius:12px;padding:10px;border:1px solid var(--border)"></div>');
  wrap.appendChild(stage);

  let s = 1; // display px per source px
  let r = { x: 0, y: 0, w: src.width, h: src.height }; // in source px
  let ratio = aspect;

  function layout() {
    const availW = Math.max(200, (wrap.clientWidth || 600) - 22);
    s = Math.min(availW / src.width, maxH / src.height, 1.5);
    view.width = Math.round(src.width * s); view.height = Math.round(src.height * s);
    view.style.width = view.width + 'px'; view.style.height = view.height + 'px';
    view.getContext('2d').drawImage(src, 0, 0, view.width, view.height);
    paint();
  }
  function paint() {
    box.style.left = r.x * s + 'px'; box.style.top = r.y * s + 'px';
    box.style.width = r.w * s + 'px'; box.style.height = r.h * s + 'px';
  }
  function reset() {
    if (!ratio) r = { x: src.width * 0.05, y: src.height * 0.05, w: src.width * 0.9, h: src.height * 0.9 };
    else {
      let w = src.width * 0.9, h = w / ratio;
      if (h > src.height * 0.9) { h = src.height * 0.9; w = h * ratio; }
      r = { x: (src.width - w) / 2, y: (src.height - h) / 2, w, h };
    }
    paint();
  }
  const clamp = () => {
    r.w = Math.min(r.w, src.width); r.h = Math.min(r.h, src.height);
    r.x = Math.max(0, Math.min(src.width - r.w, r.x)); r.y = Math.max(0, Math.min(src.height - r.h, r.y));
  };

  let drag = null;
  box.addEventListener('pointerdown', e => {
    e.preventDefault(); box.setPointerCapture(e.pointerId);
    drag = { h: e.target.tagName === 'I' ? e.target.className : 'move', x: e.clientX, y: e.clientY, r: { ...r } };
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) / s, dy = (e.clientY - drag.y) / s, o = drag.r, min = 12 / s;
    if (drag.h === 'move') { r.x = o.x + dx; r.y = o.y + dy; clamp(); paint(); return; }
    let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
    if (drag.h.includes('l')) x1 = Math.min(x2 - min, Math.max(0, o.x + dx));
    if (drag.h.includes('r')) x2 = Math.max(x1 + min, Math.min(src.width, x2 + dx));
    if (drag.h.includes('t')) y1 = Math.min(y2 - min, Math.max(0, o.y + dy));
    if (drag.h.includes('b')) y2 = Math.max(y1 + min, Math.min(src.height, y2 + dy));
    let w = x2 - x1, h = y2 - y1;
    if (ratio) {
      // Follow the larger change, keep the opposite corner fixed.
      if (w / h > ratio) w = h * ratio; else h = w / ratio;
      if (drag.h.includes('l')) x1 = x2 - w; if (drag.h.includes('t')) y1 = y2 - h;
      if (x1 < 0 || y1 < 0 || x1 + w > src.width || y1 + h > src.height) return;
    }
    r = { x: x1, y: y1, w, h }; paint();
  });
  ['pointerup', 'pointercancel'].forEach(t => box.addEventListener(t, () => drag = null));

  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  requestAnimationFrame(() => { layout(); reset(); });

  return {
    el: wrap,
    setAspect(a) { ratio = a; reset(); },
    rect: () => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) }),
    crop() {
      const q = this.rect();
      const c = document.createElement('canvas'); c.width = q.w; c.height = q.h;
      c.getContext('2d').drawImage(src, q.x, q.y, q.w, q.h, 0, 0, q.w, q.h);
      return c;
    },
    destroy() { ro.disconnect(); },
  };
}
