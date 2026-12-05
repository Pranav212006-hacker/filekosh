// Image helpers: decoding (incl. HEIC), encoding, exact-KB targeting, DPI and metadata.
import { libs } from './ui.js';
import { canvasToBlob } from './pdf.js';

export const isHeic = f => /image\/hei[cf]/.test(f.type) || /\.(heic|heif)$/i.test(f.name);
export const isImage = f => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name);

// Decode any supported file to an ImageBitmap-like drawable with width/height.
export async function loadImage(file) {
  let blob = file;
  if (isHeic(file)) {
    const heic2any = await libs.heic();
    const out = await heic2any({ blob: file, toType: 'image/png' });
    blob = Array.isArray(out) ? out[0] : out;
  }
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (e) {
    // Fallback through <img> (handles SVG and some odd files).
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async'; img.src = url;
      await img.decode();
      return img;
    } catch (e2) {
      throw Object.assign(new Error('decode'), { userMessage: `Couldn't open “${file.name}”. The file may be damaged or in a format this browser can't read.` });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
}

export const dims = img => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

// Draw an image (optionally a source crop) into a new canvas of w×h.
export function drawToCanvas(img, w, h, { bg = null, sx = 0, sy = 0, sw, sh } = {}) {
  const d = dims(img);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw ?? d.w, sh ?? d.h, 0, 0, c.width, c.height);
  return c;
}

// High-quality downscale (step-halving avoids aliasing on big reductions).
export function scaleCanvas(src, w, h, bg) {
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 > w && ch / 2 > h) {
    cw = Math.round(cw / 2); ch = Math.round(ch / 2);
    const t = document.createElement('canvas'); t.width = cw; t.height = ch;
    const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, cw, ch);
    cur = t;
  }
  return drawToCanvas(cur, w, h, { bg });
}

export function imageToCanvas(img, bg) { const d = dims(img); return drawToCanvas(img, d.w, d.h, { bg }); }

export const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/avif': 'avif', 'image/x-icon': 'ico' };

// Can this browser encode the type with canvas?
const encCache = {};
export async function canEncode(type) {
  if (type in encCache) return encCache[type];
  const c = document.createElement('canvas'); c.width = c.height = 2;
  const b = await new Promise(r => c.toBlob(r, type));
  return (encCache[type] = !!b && b.type === type);
}

export async function encode(canvas, type, quality = 0.92) {
  if (type === 'image/bmp') return encodeBmp(canvas);
  if (type === 'image/x-icon') return encodeIco(canvas);
  if (type === 'image/jpeg') {
    // JPEG has no transparency: flatten onto white.
    canvas = flatten(canvas, '#ffffff');
  }
  return canvasToBlob(canvas, type, quality);
}

export function flatten(canvas, bg = '#ffffff') {
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, 0);
  return c;
}

// 24-bit BMP encoder.
function encodeBmp(canvas) {
  const { width: w, height: h } = canvas;
  const data = flatten(canvas).getContext('2d').getImageData(0, 0, w, h).data;
  const row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h;
  const buf = new ArrayBuffer(size), v = new DataView(buf);
  v.setUint16(0, 0x424D); v.setUint32(2, size, true); v.setUint32(10, 54, true);
  v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true); v.setUint32(38, 2835, true); v.setUint32(42, 2835, true);
  const u = new Uint8Array(buf);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; u[o++] = data[i + 2]; u[o++] = data[i + 1]; u[o++] = data[i]; }
  }
  return new Blob([buf], { type: 'image/bmp' });
}

// ICO with PNG images at common favicon sizes.
async function encodeIco(canvas) {
  const sizes = [16, 32, 48, 64, 128, 256].filter(s => s <= Math.max(canvas.width, canvas.height) || s <= 32);
  const pngs = [];
  for (const s of sizes) {
    const c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    const r = Math.min(s / canvas.width, s / canvas.height), dw = canvas.width * r, dh = canvas.height * r;
    x.drawImage(canvas, (s - dw) / 2, (s - dh) / 2, dw, dh);
    pngs.push(new Uint8Array(await (await canvasToBlob(c, 'image/png')).arrayBuffer()));
  }
  const head = new DataView(new ArrayBuffer(6 + 16 * sizes.length));
  head.setUint16(2, 1, true); head.setUint16(4, sizes.length, true);
  let off = 6 + 16 * sizes.length;
  sizes.forEach((s, i) => {
    const o = 6 + i * 16;
    head.setUint8(o, s >= 256 ? 0 : s); head.setUint8(o + 1, s >= 256 ? 0 : s);
    head.setUint16(o + 4, 1, true); head.setUint16(o + 6, 32, true);
    head.setUint32(o + 8, pngs[i].length, true); head.setUint32(o + 12, off, true);
    off += pngs[i].length;
  });
  return new Blob([head.buffer, ...pngs], { type: 'image/x-icon' });
}

// ---------- exact size targeting ----------
// Encode to be as close to (but not over) maxBytes. For JPEG/WEBP searches quality, then
// shrinks dimensions if even the lowest sensible quality is too big.
// Returns { blob, quality, width, height, scaled }.
export async function encodeUnder(canvas, type, maxBytes, { minQuality = 0.3, allowScale = true } = {}) {
  let cur = canvas, scaled = false;
  for (let round = 0; round < 25; round++) {
    if (type === 'image/png') {
      const b = await encode(cur, type);
      if (b.size <= maxBytes || !allowScale) return { blob: b, quality: 1, width: cur.width, height: cur.height, scaled };
    } else {
      const hi = await encode(cur, type, 0.95);
      if (hi.size <= maxBytes) return { blob: hi, quality: 0.95, width: cur.width, height: cur.height, scaled };
      let lo = minQuality, up = 0.95, best = null, bestQ = 0;
      const loBlob = await encode(cur, type, lo);
      if (loBlob.size <= maxBytes) {
        best = loBlob; bestQ = lo;
        for (let i = 0; i < 7; i++) {
          const q = (lo + up) / 2;
          const b = await encode(cur, type, q);
          if (b.size <= maxBytes) { best = b; bestQ = q; lo = q; } else up = q;
        }
        return { blob: best, quality: bestQ, width: cur.width, height: cur.height, scaled };
      }
      if (!allowScale) return { blob: loBlob, quality: lo, width: cur.width, height: cur.height, scaled, over: true };
    }
    if (cur.width < 24 || cur.height < 24) break;
    cur = scaleCanvas(cur, Math.round(cur.width * 0.85), Math.round(cur.height * 0.85));
    scaled = true;
  }
  const b = await encode(cur, type, minQuality);
  return { blob: b, quality: minQuality, width: cur.width, height: cur.height, scaled, over: b.size > maxBytes };
}

// Grow a JPEG/PNG/WEBP to exactly `target` bytes by adding invisible padding.
// The picture itself is unchanged; metadata comment segments carry the filler.
export async function padTo(blob, target) {
  const u = new Uint8Array(await blob.arrayBuffer());
  let need = target - u.length;
  if (need < 4 || (blob.type === 'image/png' && need < 21)) return blob; // already as close as a segment allows
  if (blob.type === 'image/jpeg') {
    // COM segments: FF FE + 2-byte length (includes itself) + payload; max payload 65533.
    const segs = [];
    while (need > 0) {
      let seg = Math.min(need, 65535 + 2);
      if (seg < 4) { // too small for a segment: enlarge the previous one or make a 4-byte one
        if (segs.length) { segs[segs.length - 1] -= (4 - seg); need += (4 - seg); seg = 4; } else seg = 4;
      }
      segs.push(seg); need -= seg;
    }
    const parts = [u.subarray(0, 2)];
    for (const s of segs) {
      const p = new Uint8Array(s); p[0] = 0xFF; p[1] = 0xFE; p[2] = ((s - 2) >> 8) & 255; p[3] = (s - 2) & 255; p.fill(0x20, 4);
      parts.push(p);
    }
    parts.push(u.subarray(2));
    return new Blob(parts, { type: 'image/jpeg' });
  }
  if (blob.type === 'image/png') {
    // Insert ancillary "tEXt" chunks before IEND (12 bytes overhead each).
    const iend = u.length - 12;
    const chunks = [];
    while (need > 0) {
      let len = Math.min(need - 12, 1 << 20);
      if (len < 9) len = 9; // keyword "Comment" + NUL + at least 1 byte
      chunks.push(pngChunk('tEXt', textPayload(len)));
      need -= len + 12;
    }
    return new Blob([u.subarray(0, iend), ...chunks, u.subarray(iend)], { type: 'image/png' });
  }
  if (blob.type === 'image/webp') {
    // Append a RIFF "JUNK"-style unknown chunk and fix the RIFF size.
    let len = need - 8; if (len < 0) len = 0; if (len % 2) len -= 1;
    const out = new Uint8Array(u.length + 8 + len);
    out.set(u); const v = new DataView(out.buffer);
    out.set([0x4A, 0x55, 0x4E, 0x4B], u.length); v.setUint32(u.length + 4, len, true);
    v.setUint32(4, out.length - 8, true);
    return new Blob([out], { type: 'image/webp' });
  }
  return blob;
}

function textPayload(len) {
  const p = new Uint8Array(len); const kw = 'Comment';
  for (let i = 0; i < kw.length; i++) p[i] = kw.charCodeAt(i);
  p[kw.length] = 0; p.fill(0x20, kw.length + 1);
  return p;
}

let crcTable;
function crc32(bytes) {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

// ---------- DPI ----------
// Write DPI into JPEG (JFIF APP0) or PNG (pHYs). Some government portals check this.
export async function setDpi(blob, dpi) {
  const u = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/jpeg' && u[0] === 0xFF && u[1] === 0xD8) {
    if (u[2] === 0xFF && u[3] === 0xE0 && String.fromCharCode(...u.subarray(6, 10)) === 'JFIF') {
      u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255;
      return new Blob([u], { type: blob.type });
    }
    const app0 = new Uint8Array([0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
    return new Blob([u.subarray(0, 2), app0, u.subarray(2)], { type: blob.type });
  }
  if (blob.type === 'image/png') {
    const ppm = Math.round(dpi / 0.0254);
    const d = new Uint8Array(9), v = new DataView(d.buffer); v.setUint32(0, ppm); v.setUint32(4, ppm); d[8] = 1;
    // Drop any existing pHYs, insert after IHDR (8 sig + 25 IHDR).
    const parts = [u.subarray(0, 33), pngChunk('pHYs', d)];
    let o = 33;
    while (o < u.length) {
      const len = new DataView(u.buffer, u.byteOffset + o).getUint32(0);
      const type = String.fromCharCode(...u.subarray(o + 4, o + 8));
      if (type !== 'pHYs') parts.push(u.subarray(o, o + 12 + len));
      o += 12 + len;
    }
    return new Blob(parts, { type: blob.type });
  }
  return blob;
}

// ---------- EXIF ----------
// Read a few privacy-relevant EXIF fields from a JPEG. Returns null if none.
export function readExif(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0xFF || u[1] !== 0xD8) return null;
  let o = 2;
  while (o < u.length - 4) {
    if (u[o] !== 0xFF) return null;
    const m = u[o + 1], len = (u[o + 2] << 8) | u[o + 3];
    if (m === 0xDA || m === 0xD9) break;
    if (m === 0xE1 && String.fromCharCode(...u.subarray(o + 4, o + 8)) === 'Exif') return parseTiff(new DataView(buf, o + 10, len - 8));
    o += 2 + len;
  }
  return null;
}

function parseTiff(v) {
  try {
    const le = v.getUint16(0) === 0x4949;
    const g16 = p => v.getUint16(p, le), g32 = p => v.getUint32(p, le);
    const out = {};
    const str = (p, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = v.getUint8(p + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); };
    const rat = p => g32(p) / (g32(p + 4) || 1);
    const ifd = (start, tags) => {
      const n = g16(start);
      for (let i = 0; i < n; i++) {
        const e = start + 2 + i * 12, tag = g16(e), type = g16(e + 2), count = g32(e + 4), valOff = e + 8;
        const ptr = (type === 2 && count > 4) || type === 5 || type === 10 ? g32(valOff) : valOff;
        tags(tag, type, count, ptr, valOff);
      }
    };
    let exifPtr = 0, gpsPtr = 0;
    ifd(g32(4), (tag, type, count, ptr, valOff) => {
      if (tag === 0x010F) out.make = str(ptr, count);
      if (tag === 0x0110) out.model = str(ptr, count);
      if (tag === 0x0131) out.software = str(ptr, count);
      if (tag === 0x0132) out.date = str(ptr, count);
      if (tag === 0x0112) out.orientation = g16(valOff);
      if (tag === 0x013B) out.artist = str(ptr, count);
      if (tag === 0x8769) exifPtr = g32(valOff);
      if (tag === 0x8825) gpsPtr = g32(valOff);
    });
    if (exifPtr) ifd(exifPtr, (tag, type, count, ptr) => {
      if (tag === 0x9003) out.date = str(ptr, count);
      if (tag === 0xA434) out.lens = str(ptr, count);
      if (tag === 0xA431) out.serial = str(ptr, count);
    });
    if (gpsPtr) {
      const g = {};
      ifd(gpsPtr, (tag, type, count, ptr, valOff) => {
        if (tag === 1) g.latRef = String.fromCharCode(v.getUint8(valOff));
        if (tag === 3) g.lonRef = String.fromCharCode(v.getUint8(valOff));
        if (tag === 2 && type === 5) g.lat = rat(ptr) + rat(ptr + 8) / 60 + rat(ptr + 16) / 3600;
        if (tag === 4 && type === 5) g.lon = rat(ptr) + rat(ptr + 8) / 60 + rat(ptr + 16) / 3600;
      });
      if (g.lat != null && g.lon != null && (g.lat || g.lon)) {
        out.gps = { lat: g.lat * (g.latRef === 'S' ? -1 : 1), lon: g.lon * (g.lonRef === 'W' ? -1 : 1) };
      } else if (Object.keys(g).length) out.gpsTag = true;
    }
    return out;
  } catch (e) { return {}; }
}

// Remove metadata segments from a JPEG without re-encoding (APP1–APP15, COM).
// Keeps JFIF (APP0) and the ICC colour profile (APP2 "ICC_PROFILE") so colours stay right.
export function stripJpeg(buf) {
  const u = new Uint8Array(buf);
  const parts = [u.subarray(0, 2)];
  let o = 2;
  while (o < u.length - 4) {
    if (u[o] !== 0xFF) break;
    const m = u[o + 1];
    if (m === 0xDA) break; // start of scan: the rest is image data
    const len = (u[o + 2] << 8) | u[o + 3];
    const seg = u.subarray(o, o + 2 + len);
    const isIcc = m === 0xE2 && String.fromCharCode(...u.subarray(o + 4, o + 15)) === 'ICC_PROFILE';
    const drop = (m >= 0xE1 && m <= 0xEF && !isIcc) || m === 0xFE;
    if (!drop) parts.push(seg);
    o += 2 + len;
  }
  parts.push(u.subarray(o));
  return new Blob(parts, { type: 'image/jpeg' });
}

// Remove text/time/exif chunks from a PNG.
export function stripPng(buf) {
  const u = new Uint8Array(buf);
  const parts = [u.subarray(0, 8)];
  let o = 8;
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf']);
  while (o < u.length) {
    const len = new DataView(buf, o).getUint32(0);
    const type = String.fromCharCode(...u.subarray(o + 4, o + 8));
    if (!drop.has(type)) parts.push(u.subarray(o, o + 12 + len));
    o += 12 + len;
  }
  return new Blob(parts, { type: 'image/png' });
}

// Make a photographed signature clean: white paper, dark ink.
export function cleanSignature(canvas, strength = 0.5, ink = null) {
  const ctx = canvas.getContext('2d');
  const id = ctx.getImageData(0, 0, canvas.width, canvas.height), d = id.data;
  // Estimate paper brightness from the 90th percentile.
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++;
  let acc = 0, total = d.length / 4, paper = 255;
  for (let b = 255; b >= 0; b--) { acc += hist[b]; if (acc > total * 0.1) { paper = b; break; } }
  const cut = paper * (0.55 + strength * 0.35);
  const inkRgb = ink ? [parseInt(ink.slice(1, 3), 16), parseInt(ink.slice(3, 5), 16), parseInt(ink.slice(5, 7), 16)] : null;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    if (l >= cut) { d[i] = d[i + 1] = d[i + 2] = 255; }
    else {
      const t = Math.min(1, l / cut); // 0 = darkest ink
      const k = t * t * 0.6; // push ink darker
      if (inkRgb) { d[i] = inkRgb[0] + (255 - inkRgb[0]) * k; d[i + 1] = inkRgb[1] + (255 - inkRgb[1]) * k; d[i + 2] = inkRgb[2] + (255 - inkRgb[2]) * k; }
      else { d[i] = d[i] * (1 - k * 0.3) * 0.7; d[i + 1] = d[i + 1] * (1 - k * 0.3) * 0.7; d[i + 2] = d[i + 2] * (1 - k * 0.3) * 0.7; }
    }
    d[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return canvas;
}

// Transform helpers.
export function rotateCanvas(src, deg, flipH = false, flipV = false) {
  const r = ((deg % 360) + 360) % 360;
  const swap = r === 90 || r === 270;
  const c = document.createElement('canvas');
  c.width = swap ? src.height : src.width; c.height = swap ? src.width : src.height;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  x.rotate(r * Math.PI / 180);
  x.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  x.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

// Pick an output type for "keep original format".
export function keepType(file) {
  if (/png/.test(file.type)) return 'image/png';
  if (/webp/.test(file.type)) return 'image/webp';
  return 'image/jpeg';
}
