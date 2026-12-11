---
public: false
---

# 0058: PDF to Word with our own layout rules and Word writer

- **Status:** Accepted
- **Date:** 2026-12-11
- **PR:** (this PR)

## Context

People want to edit a PDF's words in Word, and its tables in Excel (#221).
Collated does everything on the device, so the conversion has to run in the
browser. Options looked at:

- **LibreOffice compiled to WebAssembly** (the ZetaOffice and allotropia
  builds): the best fidelity, both directions, but a download of roughly
  150 MB to over 1 GB, and it needs cross-origin isolation (COOP/COEP
  headers), which our pages, share target and service worker don't have.
  Far too heavy for a phone.
- **A JavaScript PDF-to-Word library:** none mature exists. The `docx` and
  `exceljs` packages only write files (about 20 MB unpacked each, most of it
  never shipped, but still more than we need), and the work of deciding what
  is a heading or a table is left to us anyway.
- **Our own:** pdf.js already reads every page's words with their position,
  size and font (we use it for text export, OCR and compare), fflate is
  already a dependency for ZIPs, and a Word file is a ZIP of a few small XML
  parts.

## Decision

Build it ourselves, with no new dependency. As text export does (ADR 0047),
the PDF is built as usual with OCR for pages without text and without the
watermark or margin text, so black-outs are already removed. Then:

- `export/pdfDocument.ts` reads each page with pdf.js: text runs (baseline,
  width, size, bold and italic from the font's name, which
  `fontExtraProperties` exposes) and where each picture is drawn (by
  following the drawing's transforms).
- `core/pdfLayout.ts` (pure, tested) works out the blocks: lines by
  baseline, tables from lines split into the same columns, two-column prose
  read left column first, headings from sizes larger than the body's (or a
  short line all in bold), list items from bullets and numbers, paragraphs
  from lines close together, words broken by a hyphen joined, and running
  headers and page numbers repeated on most pages dropped. Pictures go
  before the text below them.
- `export/exportWord.ts` crops each picture from the drawn page (so what
  you get is what the PDF shows, masks and all), and `core/docx.ts` writes
  the `.docx`: real Heading styles, numbered and bulleted lists, tables,
  inline pictures, one page break per PDF page, the PDF's paper size and
  margins.

Excel comes next from the same layout's tables. Office files to PDF stays
out for now: it needs a real word processor's layout engine, which is
exactly the LibreOffice download ruled out above.

## Consequences

- No new download for anyone who doesn't use it; the code is a few KB.
- The layout is a best guess from where words sit, as every converter's is.
  The copy says so ("Check the layout before you send it on"). Text in
  boxes, footnotes and complex multi-column magazines may come out as plain
  paragraphs, but never with words missing or out of page order within a
  block.
- Fonts aren't carried over: the document uses Calibri at the PDF's sizes.
- Saving a Word document isn't counted: the counter's ten actions are all in
  use.
