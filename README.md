# FileKosh

**🔗 Live: [pranav212006-hacker.github.io/filekosh](https://pranav212006-hacker.github.io/filekosh/)**

**Private file tools that never upload your files.** Convert, compress, edit and sign PDFs and images right in the browser, on a phone or a computer.

Most online converters upload your documents to their servers. FileKosh does every step on your own device, using JavaScript and WebAssembly. There is no backend, no account, no tracking and no watermark.

## Tools (28)

| PDF | Image | Convert | Text & more |
|---|---|---|---|
| Merge PDF | Compress image (live before/after) | PDF → Word (.docx) | Image to text (OCR: English, Hindi, Marathi) |
| Split PDF (every page, ranges, pick pages, every N) | Resize to exact KB (reduce or increase) | Word → PDF (Devanagari supported) | PDF → text |
| Organize pages (reorder, rotate, delete, blank pages) | Resize (px, %, cm/inch + DPI) | PDF → JPG / PNG / WEBP | ZIP & unzip |
| Rotate PDF | Crop (free, 1:1, 4:3, 16:9, passport) | JPG / PNG / HEIC → PDF | |
| Compress PDF (levels or target size) | Rotate & flip | Image converter (JPG, PNG, WEBP, HEIC, AVIF, BMP, ICO) | |
| Edit PDF (text, images, white-out, highlight, boxes, tick, date) | Exam photo & signature maker | HEIC→JPG, JPG→PNG, PNG→JPG, WEBP→JPG | |
| Sign PDF (draw, type or upload) | Remove photo metadata (shows GPS location first) | | |
| Page numbers | | | |
| Watermark (text or logo) | | | |

## Privacy

- Every file is processed in the browser tab. Nothing is sent to any server.
- All libraries, fonts and the OCR language models are bundled in this repository.
- Visits are counted anonymously with a GoatCounter image request (no third-party script, no cookies, no personal data). The Android app counts nothing.
- A strict Content-Security-Policy blocks inline scripts and any connection to other servers, so even a bug can't send your files anywhere. Documents rendered from Word files are sanitized first.
- After the first visit it works offline, and it can be installed as an app (PWA).

## Android app

Download **[FileKosh.apk](https://github.com/Pranav212006-hacker/filekosh/releases/latest/download/FileKosh.apk)** and open it on your phone to install (allow "Install unknown apps" for your browser or file manager when asked).

The app bundles the whole site inside the APK and has **no internet permission**. Saved files go to `Downloads/FileKosh`. It's built automatically by GitHub Actions (`.github/workflows/android.yml`) on every push; the Android source is in [`android/`](android).

## Run it locally

It's a static site with no build step. Serve the folder with any web server:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly from disk won't work, because browsers block ES modules on `file://`.)

## Deploy

Any static host works: GitHub Pages, Netlify, Cloudflare Pages, Vercel. Because all processing happens on each visitor's device, hosting stays free however many people use it.

**GitHub Pages:** Settings → Pages → Source: *Deploy from a branch* → Branch: `main` / `(root)` → Save.

## Project structure

```
index.html            App shell
css/style.css         Design system (light + dark)
js/app.js             Home page, search, router (#/tool-id)
js/tools/registry.js  List of tools (add a tool here)
js/tools/*.js         One module per tool, each exports render(container, opts)
js/lib/               Shared helpers: ui, pdf, image, cropper, signature, icons
vendor/               Bundled open-source libraries (see vendor/licenses)
android/              Android app (WebView wrapper, no internet permission)
sw.js                 Offline support
scripts/update-sw.py  Regenerates the offline file list; run after changing files
```

### Adding a tool

1. Create `js/tools/my-tool.js` exporting `async function render(root, opts)`.
2. Add an entry to `TOOLS` in `js/tools/registry.js`, and its search text to `SEO` in `scripts/build-pages.py`.
3. Run `python3 scripts/build-pages.py` (makes the tool's own page, e.g. `my-tool/index.html`, and `sitemap.xml`), then `python3 scripts/update-sw.py`.

Edit `scripts/page-template.html`, not the generated `index.html`.

## Built with

[pdf-lib](https://pdf-lib.js.org/) · [PDF.js](https://mozilla.github.io/pdf.js/) · [docx](https://docx.js.org/) · [mammoth](https://github.com/mwilliamson/mammoth.js) · [heic2any](https://github.com/alexcorvi/heic2any) · [JSZip](https://stuk.github.io/jszip/) · [html2canvas](https://html2canvas.hertzen.com/) · [Tesseract.js](https://tesseract.projectnaptha.com/) · [Lucide](https://lucide.dev/) · [Inter](https://rsms.me/inter/)

Their licenses are in [`vendor/licenses`](vendor/licenses).

## License

MIT © Pranav Shimpi
