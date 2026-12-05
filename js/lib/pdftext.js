// Remove original text from a page's content stream, so edited text is truly replaced
// (not just hidden under a white box). Works on the page's own content; text inside
// form XObjects is left alone (the caller then falls back to covering it).
//
// targets: [{ id, inBox(x, y) }] where inBox tests a text start point in PDF user space.
// Returns the set of target ids whose text was removed with no possible leftovers.

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

const mul = (m, n) => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];

// Tokenize content bytes into operations: { op, args, start, end }.
function* operations(u) {
  let i = 0, args = [], start = -1;
  const n = u.length;
  const stack = []; // for arrays
  const push = (v, s) => { if (start < 0) start = s; if (stack.length) stack[stack.length - 1].push(v); else args.push(v); };
  while (i < n) {
    const c = u[i];
    if (WS.has(c)) { i++; continue; }
    if (c === 37) { while (i < n && u[i] !== 10 && u[i] !== 13) i++; continue; } // comment
    const s = i;
    if (c === 40) { // literal string
      let depth = 1; i++;
      while (i < n && depth) { if (u[i] === 92) i += 2; else { if (u[i] === 40) depth++; else if (u[i] === 41) depth--; i++; } }
      push({ str: true }, s); continue;
    }
    if (c === 60 && u[i + 1] === 60) { // dictionary: skip to matching >>
      let depth = 0;
      while (i < n) {
        if (u[i] === 60 && u[i + 1] === 60) { depth++; i += 2; }
        else if (u[i] === 62 && u[i + 1] === 62) { depth--; i += 2; if (!depth) break; }
        else if (u[i] === 40) { let d = 1; i++; while (i < n && d) { if (u[i] === 92) i += 2; else { if (u[i] === 40) d++; else if (u[i] === 41) d--; i++; } } }
        else i++;
      }
      push({ dict: true }, s); continue;
    }
    if (c === 60) { while (i < n && u[i] !== 62) i++; i++; push({ str: true }, s); continue; } // hex string
    if (c === 91) { if (start < 0) start = s; const arr = []; stack.push(arr); i++; continue; }
    if (c === 93) { i++; const arr = stack.pop() || []; push(arr, s); continue; }
    if (c === 47) { i++; while (i < n && !WS.has(u[i]) && !DELIM.has(u[i])) i++; push({ name: String.fromCharCode(...u.subarray(s + 1, i)) }, s); continue; }
    if (c === 123 || c === 125 || c === 62 || c === 41) { i++; continue; }
    // number or operator
    while (i < n && !WS.has(u[i]) && !DELIM.has(u[i])) i++;
    const tok = String.fromCharCode(...u.subarray(s, i));
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) { push(parseFloat(tok), s); continue; }
    if (stack.length) { push(tok, s); continue; } // e.g. 'true' inside an array
    if (tok === 'ID') {
      // Inline image data: skip to EI surrounded by whitespace.
      let j = i + 1;
      while (j < n - 2 && !(WS.has(u[j - 1]) && u[j] === 69 && u[j + 1] === 73 && (j + 2 >= n || WS.has(u[j + 2])))) j++;
      i = j + 2; args = []; start = -1; continue;
    }
    yield { op: tok, args, start: start < 0 ? s : start, end: i };
    args = []; start = -1;
  }
}

export function findTextToRemove(bytes, targets) {
  const removals = []; // [start, end]
  const removed = new Set(), partial = new Set();
  let ctm = [1, 0, 0, 1, 0, 0]; const gs = [];
  let tm = [1, 0, 0, 1, 0, 0], tlm = tm, leading = 0, known = true, lastHit = null, lastY = null;
  const move = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; known = true; };
  for (const { op, args, start, end } of operations(bytes)) {
    switch (op) {
      case 'q': gs.push(ctm); break;
      case 'Q': ctm = gs.pop() || [1, 0, 0, 1, 0, 0]; break;
      case 'cm': if (args.length === 6) ctm = mul(args, ctm); break;
      case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; known = true; lastHit = null; break;
      case 'Td': move(args[0] || 0, args[1] || 0); break;
      case 'TD': leading = -(args[1] || 0); move(args[0] || 0, args[1] || 0); break;
      case 'Tm': if (args.length === 6) { tm = tlm = args.slice(); known = true; } break;
      case 'TL': leading = args[0] || 0; break;
      case 'T*': move(0, -leading); break;
      case "'": case '"': move(0, -leading); // falls through to show
      case 'Tj': case 'TJ': {
        const m = mul(tm, ctm);
        const x = m[4], y = m[5];
        if (known) {
          const hit = targets.find(t => t.inBox(x, y));
          if (hit) { removals.push([start, end, op]); removed.add(hit.id); lastHit = hit.id; lastY = y; }
          else lastHit = null;
        } else if (lastHit != null && Math.abs(y - lastY) < 0.5) {
          partial.add(lastHit); // text continues after an edited piece: position unknown, keep the cover too
        }
        known = false;
        break;
      }
      default: break;
    }
  }
  for (const id of partial) removed.delete(id);
  return { removals, removed, partial };
}

// Rewrite the page's content without the matched text-showing operators.
export function removePageText(PDFLib, pdfDoc, page, targets) {
  const { PDFArray, PDFName, PDFRawStream, decodePDFRawStream } = PDFLib;
  const contents = page.node.Contents();
  if (!contents) return new Set();
  const streams = contents instanceof PDFArray ? contents.asArray().map(r => pdfDoc.context.lookup(r)) : [contents];
  const parts = [];
  for (const s of streams) {
    if (!(s instanceof PDFRawStream)) return new Set();
    parts.push(decodePDFRawStream(s).decode());
  }
  const total = parts.reduce((a, p) => a + p.length + 1, 0);
  const bytes = new Uint8Array(total);
  let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; bytes[o++] = 10; }
  const { removals, removed } = findTextToRemove(bytes, targets);
  if (!removals.length) return new Set();
  for (const [s, e, op] of removals) {
    bytes.fill(32, s, e);
    // ' and " also move to the next line: keep that movement.
    if (op === "'" || op === '"') { bytes[s] = 84; bytes[s + 1] = 42; } // "T*"
  }
  const ref = pdfDoc.context.register(pdfDoc.context.flateStream(bytes));
  page.node.set(PDFName.of('Contents'), ref);
  return removed;
}
