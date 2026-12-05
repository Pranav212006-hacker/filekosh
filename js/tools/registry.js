// Every tool in FileKosh. `module` is the file in js/tools/ that renders it;
// `opts` lets one module power several entries (e.g. "Sign PDF" opens the editor in sign mode).
export const CATEGORIES = [
  { id: 'all', name: 'All tools' },
  { id: 'pdf', name: 'PDF', color: 'var(--c-pdf)' },
  { id: 'image', name: 'Image', color: 'var(--c-image)' },
  { id: 'convert', name: 'Convert', color: 'var(--c-convert)' },
  { id: 'other', name: 'Text & more', color: 'var(--c-text)' },
];

export const TOOLS = [
  // ---------- PDF ----------
  { id: 'merge-pdf', cat: 'pdf', icon: 'file-stack', module: 'merge-pdf', name: 'Merge PDF',
    desc: 'Combine several PDFs into one file, in the order you choose.', keys: 'join combine append' },
  { id: 'split-pdf', cat: 'pdf', icon: 'scissors', module: 'split-pdf', name: 'Split PDF',
    desc: 'Break a PDF into single pages, page ranges, or pull out the pages you pick.', keys: 'extract pages separate cut' },
  { id: 'organize-pdf', cat: 'pdf', icon: 'layout-grid', module: 'organize-pdf', name: 'Organize pages',
    desc: 'Reorder, rotate, delete or add blank pages, with live thumbnails.', keys: 'reorder delete pages remove sort arrange' },
  { id: 'rotate-pdf', cat: 'pdf', icon: 'rotate-cw', module: 'organize-pdf', opts: { mode: 'rotate' }, name: 'Rotate PDF',
    desc: 'Turn every page, or just some pages, the right way up.', keys: 'turn orientation landscape' },
  { id: 'compress-pdf', cat: 'pdf', icon: 'minimize-2', module: 'compress-pdf', name: 'Compress PDF',
    desc: 'Shrink a PDF to email or upload it. Choose how small you need it.', keys: 'reduce size smaller shrink kb mb optimize' },
  { id: 'edit-pdf', cat: 'pdf', icon: 'pen-line', module: 'edit-pdf', name: 'Edit PDF',
    desc: 'Change the existing text like in Word, or add text, images, highlights and shapes.', keys: 'annotate write add text fill form whiteout change replace modify sejda', badge: 'Popular' },
  { id: 'sign-pdf', cat: 'pdf', icon: 'signature', module: 'edit-pdf', opts: { mode: 'sign' }, name: 'Sign PDF',
    desc: 'Draw, type or upload your signature and place it on the document.', keys: 'signature esign autograph' },
  { id: 'page-numbers', cat: 'pdf', icon: 'hash', module: 'page-numbers', name: 'Add page numbers',
    desc: 'Number pages in the corner or centre, in the style you like.', keys: 'numbering footer header' },
  { id: 'watermark-pdf', cat: 'pdf', icon: 'stamp', module: 'watermark-pdf', name: 'Watermark PDF',
    desc: 'Stamp text or a logo across pages, with opacity and angle control.', keys: 'stamp confidential logo draft' },

  // ---------- Convert ----------
  { id: 'pdf-to-word', cat: 'convert', icon: 'file-type', module: 'pdf-to-word', name: 'PDF to Word',
    desc: 'Turn a PDF into an editable .docx document.', keys: 'docx doc convert editable' },
  { id: 'word-to-pdf', cat: 'convert', icon: 'file-output', module: 'word-to-pdf', name: 'Word to PDF',
    desc: 'Convert a .docx file into a PDF, including Hindi and Marathi text.', keys: 'docx doc convert' },
  { id: 'pdf-to-image', cat: 'convert', icon: 'file-image', module: 'pdf-to-image', name: 'PDF to JPG / PNG',
    desc: 'Save every page, or chosen pages, as sharp images.', keys: 'jpg jpeg png picture export pages' },
  { id: 'image-to-pdf', cat: 'convert', icon: 'images', module: 'image-to-pdf', name: 'JPG / PNG to PDF',
    desc: 'Make one PDF from photos and scans, with page size and margins.', keys: 'jpg jpeg png heic photo scan picture convert' },
  { id: 'convert-image', cat: 'convert', icon: 'repeat', module: 'convert-image', name: 'Image converter',
    desc: 'Convert between JPG, PNG, WEBP, HEIC, GIF, BMP, AVIF and ICO.', keys: 'format change jpg png webp heic bmp gif avif ico favicon' },
  { id: 'heic-to-jpg', cat: 'convert', icon: 'repeat', module: 'convert-image', opts: { to: 'image/jpeg', from: 'HEIC' }, name: 'HEIC to JPG',
    desc: 'Open iPhone photos anywhere by turning them into JPG.', keys: 'iphone heif apple photo' },
  { id: 'jpg-to-png', cat: 'convert', icon: 'repeat', module: 'convert-image', opts: { to: 'image/png', from: 'JPG' }, name: 'JPG to PNG',
    desc: 'Convert JPG photos to lossless PNG images.', keys: 'jpeg' },
  { id: 'png-to-jpg', cat: 'convert', icon: 'repeat', module: 'convert-image', opts: { to: 'image/jpeg', from: 'PNG' }, name: 'PNG to JPG',
    desc: 'Convert PNG images to smaller JPG files.', keys: 'jpeg' },
  { id: 'webp-to-jpg', cat: 'convert', icon: 'repeat', module: 'convert-image', opts: { to: 'image/jpeg', from: 'WEBP' }, name: 'WEBP to JPG',
    desc: 'Convert WEBP images from websites into JPG.', keys: 'jpeg' },

  // ---------- Image ----------
  { id: 'compress-image', cat: 'image', icon: 'shrink', module: 'compress-image', name: 'Compress image',
    desc: 'Make photos smaller with a quality slider and a live before/after.', keys: 'reduce size smaller kb optimize jpg png' },
  { id: 'image-kb', cat: 'image', icon: 'scaling', module: 'image-kb', name: 'Resize to exact KB',
    desc: 'Hit a target file size, smaller or bigger: 20 KB, 50 KB, 100 KB, 2 MB.', keys: 'kb mb size increase reduce target exact upload form', badge: 'Exam forms' },
  { id: 'resize-image', cat: 'image', icon: 'expand', module: 'resize-image', name: 'Resize image',
    desc: 'Change width and height in pixels, percent, or cm/inch with DPI.', keys: 'dimensions pixels width height dpi cm scale' },
  { id: 'crop-image', cat: 'image', icon: 'crop', module: 'crop-image', name: 'Crop image',
    desc: 'Crop freely or to a ratio like 1:1, 4:3, 16:9 or passport size.', keys: 'cut trim aspect ratio' },
  { id: 'rotate-image', cat: 'image', icon: 'flip-horizontal-2', module: 'rotate-image', name: 'Rotate & flip',
    desc: 'Rotate or mirror one image or a whole batch.', keys: 'turn mirror flip' },
  { id: 'exam-photo', cat: 'image', icon: 'id-card', module: 'exam-photo', name: 'Exam photo & signature',
    desc: 'Make photos and signatures that match form rules for size, pixels and KB.', keys: 'passport photo signature form ssc upsc mpsc railway bank exam government', badge: 'New' },
  { id: 'strip-metadata', cat: 'image', icon: 'eye-off', module: 'strip-metadata', name: 'Remove photo metadata',
    desc: 'See and erase hidden GPS location, camera and date data before sharing.', keys: 'exif gps location privacy clean' },

  // ---------- Text & more ----------
  { id: 'ocr', cat: 'other', icon: 'scan-text', module: 'ocr', name: 'Image to text (OCR)',
    desc: 'Pull text out of photos, scans and PDFs: English, Hindi and Marathi.', keys: 'ocr scan recognize extract text hindi marathi copy' },
  { id: 'pdf-to-text', cat: 'other', icon: 'file-text', module: 'pdf-to-text', name: 'PDF to text',
    desc: 'Copy all text out of a PDF, or save it as a .txt file.', keys: 'extract text txt copy' },
  { id: 'zip', cat: 'other', icon: 'file-archive', module: 'zip', name: 'ZIP & unzip',
    desc: 'Pack files into a .zip, or open a .zip and save what is inside.', keys: 'archive compress extract unzip rar' },
];

export function findTool(id) { return TOOLS.find(t => t.id === id); }
export function catColor(cat) { return (CATEGORIES.find(c => c.id === cat) || {}).color || 'var(--brand)'; }
