---
public: false
---

# 0047: Text is read from the exported PDF

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #214's PR

## Context

People want a PDF's words on their own (#214): to paste into an email, a
form or a translation tool. A document mixes PDF pages with their own text,
PDF pages that are only pictures, and photos or scans, and some of it may be
blacked out. The text could be gathered page by page from each source (the
PDF's text, OCR words), but then black-outs, combined pages, rotation and
Fill and sign text would each need handling a second time, and a mistake
there would leak words a black-out was meant to remove.

## Decision

A text export builds the PDF as usual from the chosen pages, with OCR on
for every page that has no text of its own (the same `readPages` reading as
a searchable export) and without the watermark, page numbers, header, footer
or Bates numbers, then reads that PDF's text back with pdf.js
(`export/exportText.ts`, pure joining in `core/pdfText.ts`). It is one
`.txt` file from all or the selected pages, never split; pages with no words
are left out, and no words at all saves nothing.

## Consequences

- What the text holds is what the PDF holds: black-outs are removed by the
  build before any reading (ADR 0009), and our OCR layer is already written
  so pdf.js reads it a line apiece in reading order (ADR 0030).
- Hidden text a PDF page still carries is carried into the text too, as it
  is into the PDF; Check for hidden text (ADR 0042) is how to find it.
- Building a PDF only to read it costs a little time, but text is small and
  the build is already the slowest part only when pictures are recompressed,
  which Original quality avoids.
- Saving text isn't counted: the counter's ten actions are all in use.
