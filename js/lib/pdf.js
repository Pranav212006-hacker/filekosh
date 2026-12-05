// PDF helpers: PDF.js for reading/rendering, pdf-lib for writing.
import { libs } from './ui.js';

let pdfjsP;
export function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = import('../../vendor/pdfjs/pdf.min.mjs').then(m => {
      m.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return m;
    });
  }
  return pdfjsP;
}

const base = new URL('../../vendor/pdfjs/', import.meta.url).href;

// Open a PDF for reading/rendering. Accepts File/Blob/ArrayBuffer/Uint8Array.
export async function openPdf(src, password) {
  const lib = await pdfjs();
  const data = src instanceof Blob ? new Uint8Array(await src.arrayBuffer()) : new Uint8Array(src instanceof ArrayBuffer ? src.slice(0) : src.slice());
  const task = lib.getDocument({
    data, password,
    cMapUrl: base + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/',
    isEvalSupported: false, enableXfa: false, fontExtraProperties: true,
  });
  const doc = await task.promise;
  // PDF.js 6 closes documents through the loading task.
  if (typeof doc.destroy !== 'function') doc.destroy = () => task.destroy();
  return doc;
}

// Render one page (1-based) to a canvas at the given scale (1 = 72 DPI).
export async function renderPage(doc, num, scale = 1, opts = {}) {
  const page = await doc.getPage(num);
  const viewport = page.getViewport({ scale, rotation: ((page.rotate + (opts.rotate || 0)) % 360 + 360) % 360 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport, background: 'rgb(255,255,255)' }).promise;
  page.cleanup();
  return { canvas, viewport, page };
}

// Render a thumbnail no wider than `width` CSS pixels.
export async function thumb(doc, num, width = 160, extraRotate = 0) {
  const page = await doc.getPage(num);
  const vp = page.getViewport({ scale: 1, rotation: (page.rotate + extraRotate) % 360 });
  const scale = (width * Math.min(2, window.devicePixelRatio || 1)) / vp.width;
  return (await renderPage(doc, num, scale, { rotate: extraRotate })).canvas;
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.9) {
  return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Could not encode image (it may be too large for this device).')), type, quality));
}

// Load a PDF for editing with pdf-lib.
export async function loadPdfLib(src) {
  const PDFLib = await libs.pdfLib();
  const bytes = src instanceof Blob ? await src.arrayBuffer() : src;
  try {
    return await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (/encrypt/i.test(e.message)) {
      // Owner-password PDFs (printable but "protected") can usually still be edited.
      return PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    }
    throw e;
  }
}

export async function savePdf(doc) {
  const bytes = await doc.save({ useObjectStreams: true });
  return new Blob([bytes], { type: 'application/pdf' });
}

export const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

// Does every character fit the built-in Helvetica (WinAnsi) font?
export function isWinAnsi(text) {
  return /^[\x20-\x7E\xA0-\xFF\n\r\t–—‘’“”•…€]*$/.test(text);
}

// Render any text (Hindi, Marathi, emoji…) to a transparent PNG, for embedding in PDFs.
export async function textToPng(text, { size = 32, color = '#000', bold = false, font = 'Inter, "Noto Sans Devanagari", "Nirmala UI", "Mangal", system-ui, sans-serif', scale = 3 } = {}) {
  const lines = String(text).split('\n');
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const f = `${bold ? '700' : '400'} ${size * scale}px ${font}`;
  ctx.font = f;
  const lh = size * scale * 1.25;
  const w = Math.ceil(Math.max(1, ...lines.map(l => ctx.measureText(l).width))) + 4 * scale;
  c.width = w; c.height = Math.ceil(lh * lines.length + size * scale * 0.3);
  ctx.font = f; ctx.fillStyle = color; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, 2 * scale, i * lh + size * scale * 0.1));
  const blob = await canvasToBlob(c, 'image/png');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width / scale, height: c.height / scale };
}

export function hexToRgb(PDFLib, hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
