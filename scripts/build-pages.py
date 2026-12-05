#!/usr/bin/env python3
"""Build index.html and one page per tool (merge-pdf/index.html, ...) from
scripts/page-template.html, plus sitemap.xml. Each page has its own title, description
and help text so search engines can index every tool.

Run after changing tools or text:   python3 scripts/build-pages.py
To use a custom domain:             python3 scripts/build-pages.py https://filekosh.in/
"""
import html, json, os, re, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://pranav212006-hacker.github.io/filekosh/').rstrip('/') + '/'
TODAY = datetime.date.today().isoformat()
E = html.escape

# Read the tool list from the app's registry so the two never drift apart.
reg = open(os.path.join(ROOT, 'js/tools/registry.js'), encoding='utf-8').read()
TOOLS = [dict(id=m[0], cat=m[1], name=m[2], desc=m[3]) for m in
         re.findall(r"\{ id: '([^']+)', cat: '([^']+)',.*?name: '([^']+)',\s*desc: '([^']+)'", reg, re.S)]

PRIVACY = ('Are my files uploaded?', 'No. FileKosh works inside your browser, so your files are processed on your own phone or computer and are never sent to any server. You can even use it in airplane mode.')
FREE = ('Is it free?', 'Yes. Every tool is free, with no sign-up, no watermark and no daily limit.')

# Search-friendly text for each tool: (title, meta description, intro, steps, extra FAQs)
SEO = {
  'merge-pdf': ('Merge PDF Online Free – Combine PDF Files Without Uploading',
    'Combine multiple PDF files into one PDF in seconds. Reorder files, add images as pages. Free, private, works on phone. Files never leave your device.',
    'Join PDFs such as mark sheets, certificates and ID proofs into one document for an application form. You can also add JPG or PNG photos, and each one becomes a page.',
    ['Choose two or more PDF files (or images).', 'Use the arrows to put them in the right order.', 'Tap “Merge PDFs” and download your single PDF.'],
    [('Can I merge PDFs on my phone?', 'Yes. FileKosh works in Chrome or Safari on Android and iPhone, and you can install it as an app.'),
     ('Will the quality change?', 'No. Pages are copied exactly; nothing is re-compressed.')]),
  'split-pdf': ('Split PDF Online Free – Extract Pages From a PDF',
    'Split a PDF into single pages, page ranges or every N pages, or pick the pages you need. Free and private: your PDF is never uploaded.',
    'Pull out just the pages you need, for example one page of a long bank statement, or break a scanned book into chapters.',
    ['Choose your PDF.', 'Pick a mode: every page, page ranges (like 1-3, 5), pick pages, or every N pages.', 'Tap “Split PDF” and save the files, one by one or as a ZIP.'],
    [('How do I extract only some pages?', 'Choose “Pick pages”, tap the pages you want, and they are saved together in one new PDF.')]),
  'organize-pdf': ('Organize PDF Pages – Reorder, Delete and Rotate Pages Online',
    'Rearrange PDF pages, delete pages, rotate them or insert blank pages with live thumbnails. Free, private, no upload.',
    'Fix a scanned document that came out in the wrong order, remove extra pages, or add pages from another PDF.',
    ['Choose your PDF to see all its pages.', 'Move, rotate or delete pages, or add a blank page.', 'Tap “Save PDF”.'],
    [('Can I delete a page from a PDF?', 'Yes. Tap the bin icon under the page, then save.')]),
  'rotate-pdf': ('Rotate PDF Online – Turn PDF Pages Permanently',
    'Rotate all pages or single pages of a PDF by 90 or 180 degrees and save it. Free, fast and private.',
    'Scanned pages sideways or upside down? Rotate them once and save, so they open the right way everywhere.',
    ['Choose your PDF.', 'Rotate all pages at once, or use the button under any page.', 'Tap “Save rotated PDF”.'],
    [('Is the rotation permanent?', 'Yes. The saved PDF opens rotated in every PDF reader.')]),
  'compress-pdf': ('Compress PDF Online – Reduce PDF Size to 100 KB, 200 KB, 500 KB',
    'Shrink PDF file size for email or form uploads. Choose light, medium or strong compression, or a target size like 200 KB. Free, no upload.',
    'Government and college portals often limit uploads to 100 KB, 200 KB or 1 MB. Compress scanned PDFs to fit, without sending them to any website.',
    ['Choose your PDF.', 'Pick a level, or “Target size” and type the limit (for example 200 KB).', 'Tap “Compress PDF” and download the smaller file.'],
    [('How do I compress a PDF to under 200 KB?', 'Choose “Target size”, enter 200 KB, and FileKosh tries stronger settings until the file fits.'),
     ('Why is text not selectable after compressing?', 'Strong compression turns pages into images. Use “Lossless” to keep text selectable (smaller savings).')]),
  'edit-pdf': ('Edit PDF Online Free – Change Text in a PDF Like Word',
    'Edit existing text in a PDF, add text, images, signatures, highlights and white-out. Free PDF editor that works on phone. Your PDF is never uploaded.',
    'Tap any line of text in the PDF to change it right where it is, the way you would in Word. You can also add new text, ticks, dates, images and shapes, or highlight important parts.',
    ['Choose your PDF.', 'Tap text to edit it, or pick a tool (Add text, Image, Highlight…) and tap where it should go.', 'Tap “Save edited PDF”.'],
    [('Can I change the existing text in a PDF?', 'Yes. Tap the text, type your changes, and the old text is replaced in the saved PDF.'),
     ('Can I edit a scanned PDF?', 'Scanned PDFs are pictures, so their text can’t be edited directly. Use “Image to text (OCR)” to get the text, or add new text on top.')]),
  'sign-pdf': ('Sign PDF Online Free – Add Your Signature to a PDF',
    'Draw, type or upload your signature and place it on any PDF page. Free e-sign that works on phone, with no account and no upload.',
    'Sign agreements, forms and letters without printing them. Draw with your finger, type your name, or upload a photo of your signature; the paper background is removed automatically.',
    ['Choose the PDF to sign.', 'Draw, type or upload your signature.', 'Tap where it should go, resize it, then save.'],
    [('Is this a legal digital signature?', 'It adds a picture of your signature, like signing on paper. It is not a certificate-based (DSC) digital signature.')]),
  'page-numbers': ('Add Page Numbers to PDF Online Free',
    'Number PDF pages at the top or bottom, left, centre or right, with styles like “Page 1 of 10”. Free and private.',
    'Add page numbers to project reports, assignments and theses in the position and style you want.',
    ['Choose your PDF.', 'Pick the position, format and starting number.', 'Tap “Add page numbers”.'],
    [('Can I skip the cover page?', 'Yes. Tick “Don’t number the first page”, or enter a page range.')]),
  'watermark-pdf': ('Watermark PDF Online – Add Text or Logo Watermark',
    'Stamp a text or logo watermark on PDF pages with opacity and angle control. Supports Hindi and Marathi text. Free, no upload.',
    'Mark documents as CONFIDENTIAL or COPY, or add your logo, before sharing them.',
    ['Choose your PDF.', 'Type your text or choose a logo, then set opacity, angle and layout.', 'Tap “Add watermark”.'],
    [('Can I watermark ID copies?', 'Yes. Adding “Only for … purpose” across an Aadhaar or PAN copy is a common safety tip.')]),
  'pdf-to-word': ('PDF to Word Converter Free – Convert PDF to Editable DOCX',
    'Convert PDF to an editable Word (.docx) document. Keeps paragraphs and headings. Free, private, works on phone.',
    'Turn a PDF into a Word document you can edit, with paragraphs, headings and alignment rebuilt.',
    ['Choose your PDF.', 'Pick “Editable text” or “Exact look”.', 'Tap “Convert to Word” and download the .docx.'],
    [('Will the formatting be identical?', 'Text and paragraphs are kept; exact fonts and tables may differ. Use “Exact look” for an identical-looking copy.')]),
  'word-to-pdf': ('Word to PDF Converter Free – DOCX to PDF (Hindi & Marathi Supported)',
    'Convert Word .docx files to PDF in your browser, including Hindi and Marathi text, tables and images. Free and private.',
    'Make a PDF from your Word file for printing or uploading, right on your phone.',
    ['Choose your .docx file.', 'Pick A4 or Letter.', 'Tap “Convert to PDF”.'],
    [('Does it support .doc files?', 'Only .docx. Open an old .doc in Word or Google Docs and save it as .docx first.')]),
  'pdf-to-image': ('PDF to JPG Converter Free – Save PDF Pages as Images',
    'Convert PDF pages to JPG, PNG or WEBP at 72, 150 or 300 DPI. Download one page or all pages as ZIP. Free, no upload.',
    'Turn PDF pages into images to share on WhatsApp, post online or upload where only JPG is accepted.',
    ['Choose your PDF.', 'Pick the format and quality.', 'Tap “Convert to images”.'],
    [('Which DPI should I choose?', '150 DPI is good for screens and sharing; 300 DPI for printing.')]),
  'image-to-pdf': ('JPG to PDF Converter Free – Convert Photos to PDF',
    'Combine JPG, PNG and iPhone HEIC photos into one PDF with A4 page size and margins. Free, private, works on phone.',
    'Make one PDF from photos of documents, like mark sheets, certificates or an Aadhaar card, ready to upload.',
    ['Choose your photos.', 'Put them in order and pick page size and margins.', 'Tap “Create PDF”.'],
    [('Can I convert multiple photos into one PDF?', 'Yes. Pick as many as you like; each photo becomes a page.')]),
  'convert-image': ('Image Converter Online – JPG, PNG, WEBP, HEIC, AVIF, BMP, ICO',
    'Convert images between JPG, PNG, WEBP, HEIC, AVIF, BMP and ICO in bulk. Free, fast and private.',
    'Change image formats in bulk, for example WEBP images from websites to JPG, or make a favicon (.ico) for your website.',
    ['Choose your images.', 'Pick the format you want.', 'Tap “Convert”.'],
    [('Can I convert many images at once?', 'Yes, and you can save them all as one ZIP.')]),
  'heic-to-jpg': ('HEIC to JPG Converter Free – Convert iPhone Photos',
    'Convert iPhone HEIC photos to JPG so they open on any phone, PC or website. Free, bulk, and your photos are never uploaded.',
    'iPhones save photos as HEIC, which many Android phones, Windows PCs and websites can’t open. Convert them to JPG in one step.',
    ['Choose your HEIC photos.', 'JPG is already selected.', 'Tap “Convert” and save.'],
    [('Is HEIC to JPG conversion lossless?', 'JPG is slightly compressed; set quality to 100 for the best result.')]),
  'jpg-to-png': ('JPG to PNG Converter Free Online',
    'Convert JPG images to PNG in bulk, right in your browser. Free and private.',
    'Convert JPG photos to PNG, the format many design tools and websites prefer.',
    ['Choose your JPG images.', 'PNG is already selected.', 'Tap “Convert”.'],
    [('Does PNG make the image better?', 'PNG is lossless from here on, but it can’t restore detail already lost in the JPG.')]),
  'png-to-jpg': ('PNG to JPG Converter Free Online',
    'Convert PNG images to smaller JPG files in bulk. Choose a background colour for transparent areas. Free, no upload.',
    'PNG screenshots are often large. Convert them to JPG to make them much smaller for sharing and uploading.',
    ['Choose your PNG images.', 'JPG is already selected; pick a background colour if needed.', 'Tap “Convert”.'],
    [('What happens to transparent areas?', 'JPG has no transparency, so they are filled with the colour you pick (white by default).')]),
  'webp-to-jpg': ('WEBP to JPG Converter Free Online',
    'Convert WEBP images saved from websites into JPG that opens everywhere. Free, bulk and private.',
    'Images saved from websites are often WEBP. Convert them to JPG to use them anywhere.',
    ['Choose your WEBP images.', 'JPG is already selected.', 'Tap “Convert”.'], []),
  'compress-image': ('Compress Image Online – Reduce JPG and PNG Size',
    'Compress JPG, PNG and WEBP images with a quality slider and live before/after preview. Bulk, free and private.',
    'Make photos smaller for WhatsApp, email or websites while keeping them sharp.',
    ['Choose your images.', 'Move the quality slider and check the preview.', 'Tap “Compress images”.'],
    [('How much smaller will my photo be?', 'Phone photos often shrink by 70–90% at quality 70 and Full HD size, with little visible difference.')]),
  'image-kb': ('Resize Image to 20 KB, 50 KB, 100 KB – Reduce or Increase Photo Size in KB',
    'Resize a photo to an exact file size in KB: reduce to under 20 KB, 50 KB or 100 KB, or increase it to a minimum size for exam forms. Free, private.',
    'Online forms for SSC, banking, railway, MPSC and other exams ask for photos and signatures within a KB range. Set the size you need and FileKosh hits it, smaller or bigger.',
    ['Choose your photo.', 'Pick “Reduce to under”, “Increase to at least” or “Between”, and enter the KB.', 'Tap “Resize to target” and download.'],
    [('How do I reduce a photo to 20 KB?', 'Choose “Reduce to under”, enter 20 KB, keep JPG selected, and tap “Resize to target”.'),
     ('How do I increase a photo size to 50 KB?', 'Choose “Increase to at least”, enter 50 KB. The picture stays the same; invisible padding makes the file bigger.')]),
  'resize-image': ('Resize Image Online – Change Pixels, Percent or cm with DPI',
    'Resize images by pixels, percentage, or cm/inch at a chosen DPI, with or without keeping proportions. Free and private.',
    'Set exact dimensions like 200×230 pixels or 3.5×4.5 cm at 200 DPI, as many application forms require.',
    ['Choose your images.', 'Enter pixels, a percentage, or a print size in cm/inch.', 'Tap “Resize”.'],
    [('How do I resize a photo to 3.5 × 4.5 cm?', 'Choose “cm / inch”, enter 3.5 and 4.5, pick the DPI your form asks for, and tap “Resize”.')]),
  'crop-image': ('Crop Image Online – Free, Passport Size, 1:1, 4:3, 16:9',
    'Crop photos freely or to ratios like 1:1, 4:3, 16:9 and passport size. Works with touch on phone. Free, no upload.',
    'Cut out the part of the photo you need, or crop to an exact shape for profiles and forms.',
    ['Choose your image.', 'Pick a ratio and drag the box.', 'Tap “Crop image”.'], []),
  'rotate-image': ('Rotate and Flip Image Online Free',
    'Rotate images left or right, mirror them or flip upside down, one at a time or in bulk. Free and private.',
    'Fix sideways photos and scans, or mirror selfies, in a few taps.',
    ['Choose your images.', 'Rotate or flip using the buttons.', 'Tap “Save images”.'], []),
  'exam-photo': ('Exam Photo and Signature Resizer – Pixels, KB and DPI for Online Forms',
    'Make passport photos and signatures for SSC, banking, railway, UPSC and MPSC forms: exact pixels, KB range and DPI, with name and date. Free, private.',
    'Application forms reject photos that are the wrong size. Pick a preset or type your form’s rules (width, height, min and max KB, DPI), crop, and download a file that fits. It can also clean up a photographed signature and add your name and date below the photo.',
    ['Pick a preset or enter your form’s size rules.', 'Choose your photo or signature and crop it.', 'Tap “Make file” and upload it to your form.'],
    [('What size should my exam photo be?', 'It depends on the exam. Check the official notification and enter its exact numbers; the presets are only common examples.'),
     ('Can it make my signature background white?', 'Yes. Signature presets clean the paper to white and make the ink darker.')]),
  'strip-metadata': ('Remove EXIF Data and GPS Location From Photos',
    'See and remove hidden EXIF data from photos: GPS location, camera model, date and time. Lossless for JPG and PNG. Free, private.',
    'Photos from phones often contain the exact place they were taken. Check and remove that data before posting or sending photos to strangers.',
    ['Choose your photos.', 'See what hidden data each one contains.', 'Tap “Remove metadata from all”.'],
    [('Does removing EXIF reduce quality?', 'No. JPG and PNG files are cleaned without re-compressing.')]),
  'ocr': ('Image to Text Converter (OCR) – English, Hindi and Marathi',
    'Extract text from photos, screenshots and scanned PDFs in English, Hindi and Marathi. Free OCR that runs on your device, with no upload.',
    'Copy text out of photos of notices, notes, books and scanned PDFs, including Devanagari (Hindi and Marathi).',
    ['Choose images or a scanned PDF.', 'Tick the languages in the picture.', 'Tap “Extract text”, then copy or save it.'],
    [('Does it support Marathi and Hindi?', 'Yes. Tick Hindi or Marathi (or both, with English).'),
     ('How can I get better results?', 'Use a sharp, straight photo in good light, with the text filling most of the picture.')]),
  'pdf-to-text': ('PDF to Text Converter – Copy All Text From a PDF',
    'Extract all text from a PDF and copy it or save it as a .txt file. Free and private.',
    'Get the text out of a PDF to paste into notes, chats or documents.',
    ['Choose your PDF.', 'The text appears automatically.', 'Copy it or save it as .txt.'],
    [('Why is no text found?', 'The PDF is probably scanned (pictures of pages). Use the OCR tool instead.')]),
  'zip': ('Create ZIP and Unzip Files Online',
    'Pack files into a .zip or open a .zip file and save what is inside, right in your browser. Free and private.',
    'Bundle many files into one ZIP to send, or open a ZIP you received, even on a phone.',
    ['Choose “Make a ZIP” or “Open a ZIP”.', 'Pick your files.', 'Save the ZIP, or the files inside.'],
    [('Can it open RAR files?', 'No, only .zip files.')]),
}

missing = [t['id'] for t in TOOLS if t['id'] not in SEO]
if missing:
    sys.exit(f'Add SEO text for: {missing}')

tpl = open(os.path.join(ROOT, 'scripts/page-template.html'), encoding='utf-8').read()
OG_IMG = SITE + 'icons/og-image.png'


def head(title, desc, url, extra_ld):
    ld = json.dumps(extra_ld, ensure_ascii=False)
    return f'''<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="FileKosh">
<meta property="og:title" content="{E(title)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{OG_IMG}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{ld}</script>
'''


def tools_nav(current=None):
    groups = [('pdf', 'PDF tools'), ('convert', 'Convert'), ('image', 'Image tools'), ('other', 'Text & more')]
    cols = []
    for cat, label in groups:
        links = ''.join(f'<li><a href="{t["id"]}/"{" aria-current=\"page\"" if t["id"] == current else ""}>{E(t["name"])}</a></li>'
                        for t in TOOLS if t['cat'] == cat)
        cols.append(f'<div><h3>{label}</h3><ul>{links}</ul></div>')
    return '<nav class="all-tools" aria-label="All tools">' + ''.join(cols) + '</nav>'


def build(path, title, desc, url, ld, body, script=''):
    out = tpl.replace('<!--SEO-HEAD-->\n', head(title, desc, url, ld))
    out = out.replace('<!--SEO-BODY-->', body).replace('<!--SEO-SCRIPT-->', script)
    if path != 'index.html':
        out = out.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../">', 1)
        out = out.replace('<html lang="en">', f'<html lang="en" data-tool="{os.path.dirname(path)}">', 1)
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    open(full, 'w', encoding='utf-8').write(out)


# Home
home_title = 'FileKosh – Free PDF & Image Tools That Never Upload Your Files'
home_desc = 'Merge, compress, edit and sign PDFs, convert PDF to Word, resize photos to KB for exam forms, HEIC to JPG, OCR in Hindi & Marathi. Free, private, works offline.'
home_ld = {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': 'FileKosh', 'url': SITE,
           'applicationCategory': 'UtilitiesApplication', 'operatingSystem': 'Any (web browser), Android',
           'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'INR'}, 'description': home_desc,
           'author': {'@type': 'Person', 'name': 'Pranav Shimpi'}}
home_body = f'''<section class="seo wrap">
  <h2>Free online file tools, without the upload</h2>
  <p>FileKosh is a free toolkit for PDFs and images. Unlike most online converters, it never uploads your documents: everything happens inside your browser, on your own device. That makes it safe for Aadhaar cards, mark sheets, bank statements and other private files.</p>
  {tools_nav()}
</section>'''
build('index.html', home_title, home_desc, SITE, home_ld, home_body)

# Tool pages
for t in TOOLS:
    title, desc, intro, steps, faqs = SEO[t['id']]
    url = f'{SITE}{t["id"]}/'
    all_faq = faqs + [PRIVACY, FREE]
    ld = [
        {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': f'{t["name"]} – FileKosh', 'url': url,
         'applicationCategory': 'UtilitiesApplication', 'operatingSystem': 'Any', 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'INR'}},
        {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in all_faq]},
    ]
    body = f'''<section class="seo wrap">
  <h2>{E(t["name"])}: free, private and easy</h2>
  <p>{E(intro)}</p>
  <h3>How to use it</h3>
  <ol>{''.join(f'<li>{E(s)}</li>' for s in steps)}</ol>
  <h3>Questions</h3>
  {''.join(f'<details><summary>{E(q)}</summary><p>{E(a)}</p></details>' for q, a in all_faq)}
  <h3>More free tools</h3>
  {tools_nav(t["id"])}
</section>'''
    build(f'{t["id"]}/index.html', f'{title} | FileKosh', desc, url, ld, body)

# Sitemap
urls = [SITE] + [f'{SITE}{t["id"]}/' for t in TOOLS]
sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + \
     ''.join(f'  <url><loc>{u}</loc><lastmod>{TODAY}</lastmod></url>\n' for u in urls) + '</urlset>\n'
open(os.path.join(ROOT, 'sitemap.xml'), 'w').write(sm)
print(f'Built home + {len(TOOLS)} tool pages for {SITE}')
