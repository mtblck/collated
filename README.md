# Collated

**A free, private PDF toolkit that runs entirely in your browser.**

Turn a stack of scans or phone photos into one tidy PDF, or merge, split, sign, black out, OCR and shrink the PDFs you have. Drop the files in, drag them into order, straighten and crop any page, pick a paper size, and export. Nothing is uploaded: there's no server, no account and no cookies.

[**Open Collated → collatedpdf.com**](https://collatedpdf.com/) · [User guide](https://collatedpdf.com/docs/) · [Changelog](CHANGELOG.md)

[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Works offline](https://img.shields.io/badge/PWA-works%20offline-5a0fc8.svg)](https://collatedpdf.com/)
[![No uploads](https://img.shields.io/badge/files-never%20leave%20your%20device-2ea44f.svg)](https://collatedpdf.com/privacy/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workspace-dark.jpg">
  <img alt="Collated with six photographed pages laid out in a grid and the first page's settings open beside them" src="docs/images/workspace-light.jpg">
</picture>

## Private by design

<img src=".github/readme/private.gif" alt="Three photos inside a browser window on your device become one PDF, saved on the device; the dashed line to servers and cloud storage is blocked, and a note says nothing is uploaded" width="800">

Your files never leave your device. Images are decoded, edited and assembled into a PDF locally, in a Web Worker. Collated counts anonymous daily totals of visits and a few things done in it, such as saving a PDF, through [peepless](https://github.com/mtblck/peepless), and page views through Vercel Web Analytics, without cookies. See the [privacy notice](https://collatedpdf.com/privacy/).

## Features

### The basics

<img src=".github/readme/photos-to-pdf.gif" alt="Three phone photos of a lease come in out of order; Auto-crop all pages trims each to its paper, the first page of the lease is dragged to the front, and Export PDF saves them as one PDF" width="800">

- **Add pages** from JPG, PNG, HEIC, WebP, AVIF, GIF, BMP, TIFF and PDF files. Drag them in, pick files or paste, or take a photo on a phone.
- **Arrange** by dragging, touch or keyboard. Select several pages at once to duplicate or remove them, insert a blank page, reverse the order, or sort by name or date.
- **Fix a page:** rotate, straighten (automatically or by hand), scale, Fit or Fill, crop to the paper, and clean it up with Greyscale, Enhance or B&W filters.
- **Page setup:** Letter, A4 and other sizes, a custom size or Match image, orientation and margins. Defaults follow your locale.
- **Export** a PDF at High, Balanced or Small quality with a size estimate, a filename and title, and page numbers. Or save the pages as JPG or PNG.
- **Everyday comforts:** undo and redo, work kept across a reload, a print-resolution check, and light and dark themes.

<img src=".github/readme/straighten-crop.gif" alt="A lease photographed at an angle on a wooden table: Crop to the page finds the paper's corners, and Apply crop flattens it into a straight, clean page" width="800">

### Advanced

- **Scanning:** a live camera scan that finds the page and shoots on its own, auto-crop for every photo, interleaved fronts and backs for two-sided scans, blank-page removal, and auto-rotate by reading the text.
- **Fill and sign:** draw, type or photograph a signature, and keep it on the device if you like. Add text, dates, ticks and crosses, rubber stamps and pictures to any page.
- **Forms:** fill in a PDF's own form fields, keep them fillable, or draw new fields for others to fill in.
- **Digital signatures:** check the signatures and timestamps a PDF carries, and sign with your own digital ID (.p12/.pfx), all on the device.
- **Comments:** highlight, add notes and draw with a pen, as real PDF comments, and keep the comments a PDF already has.
- **Compare two PDFs:** every word changed between two versions, marked on both, or a picture comparison for scans, and a marked-up copy to save.
- **Convert:** PDF to Word, Excel or plain text, with headings, lists and tables worked out on the device.
- **Privacy and security:** real redaction that removes what's under the box, a check for words a black-out left readable, a report of the hidden data your files carry, a watermark that can be burned in, AES-256 passwords, opening password-protected PDFs, and a report of everything the page has sent.
- **Searchable text (OCR):** 31 languages, including Arabic, Hebrew, Chinese, Japanese and Korean, recognised on the device.
- **Layout:** 2 or 4 pages per sheet, ID card front and back at real size, and booklet and poster printing with cut marks.
- **Document structure:** headers, footers, page numbers and Bates numbers, bookmarks by section or one per imported file, splitting into several PDFs by range or every N pages, exporting only selected pages, a file size limit, and shrinking existing PDFs.
- **Archiving:** PDF/A-2b output, checked with veraPDF.
- **Install as an app:** works offline, appears in the share sheet, and opens PDFs and images from the desktop.

<p>
  <img src=".github/readme/sign.gif" alt="Sign this page opens the last page of a lease; the name Jordan Ellis is typed as a signature, made larger, dragged onto the tenant's signature line and applied" width="49%">
  <img src=".github/readme/black-out.gif" alt="Black out opens the first page of a lease, zooms in, and a box is dragged over the bank account number and sized to it; Apply removes the number from the page" width="49%">
</p>

Jumping straight to one job? There are task pages for [JPG to PDF](https://collatedpdf.com/jpg-to-pdf/), [Merge PDF](https://collatedpdf.com/merge-pdf/), [Scan to PDF](https://collatedpdf.com/scan-to-pdf/), [Sign a PDF](https://collatedpdf.com/sign-pdf/), [Compress a PDF](https://collatedpdf.com/compress-pdf/) and [HEIC to PDF](https://collatedpdf.com/heic-to-pdf/).

## Limits

- Images up to 100 megapixels, and PDFs and TIFFs up to 500 pages each. Larger files are refused with a message.
- PDF pages come in as they look: form fields, stamps and comments are drawn onto the page unless you tick Keep the form fillable or Keep comments in Export, and attachments and scripts are always left out. Collated doesn't edit the text already on a page; Fill and sign adds text on top.
- Searchable text covers the 31 languages listed in the app, and reads each page as an image, so its accuracy depends on the scan.

## Development

Requires Node 22+.

```sh
npm install
npm run dev            # http://localhost:5173/
npm run check          # prettier --check, eslint, changelog check, tsc, vitest
npm run build          # hosting:check, tsc, vite build → dist
npm run verify         # real-browser E2E against the build (needs Playwright's Chromium)
```

`npm run verify` serves the build with the production headers from `vercel.json` and drives the app in Chromium: it imports a mixed batch, reorders by keyboard, rotates, undoes and exports. It fails on any console error, CSP violation or axe WCAG 2.2 AA violation, and saves screenshots to `shots/`. Install a browser once with `npx playwright install chromium`, or point `CHROME_PATH` at an existing Chromium.

Some PDF tests render the output with poppler's `pdftoppm`, and are skipped if it isn't installed (`apt install poppler-utils` or `brew install poppler`). CI installs it.

### Layout

```
src/core/      pure, framework-free: model, page sizes, geometry, reducer + undo, image headers, PDF build
src/import/    browser decoding, thumbnails, the out-of-state byte store
src/export/    the export worker and its client
src/state/     React hooks and settings persistence
src/components UI
scripts/       hosting:check, verify
tests/         fixtures (with the script that generates them) and helpers
```

### How it works

[design_notes.md](design_notes.md) explains how Collated is built: one layout function shared by the preview and the PDF, keeping scans and PDF pages untouched, the image filters and paper detection, OCR, and the strict CSP. Each decision has a short record in [`docs/adr/`](docs/adr/).

## Hosting

Collated is a static site on Vercel, served from the root of its own origin, [collatedpdf.com](https://collatedpdf.com/). It owns its security headers in `vercel.json`. The old address, `mattblack.space/tools/collated/…`, redirects permanently to the same path here.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Licence

[MIT](LICENSE) © Matt Black. Bundled libraries and their licences, including libheif (LGPL-3.0, loaded as a separate replaceable file), are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). The built site carries it and the licence texts under `licenses/`.

The code is MIT. The Collated name and logos, and everything in [`brand/`](brand/) (and its copies in `public/`: `favicon.svg` and `icons/`), are not; see [`brand/LICENSE`](brand/LICENSE) and [`brand/TRADEMARKS.md`](brand/TRADEMARKS.md).
