---
public: true
---

# 0040: OCR reads PDF pages that are only pictures, and copies them as they are

- **Status:** Accepted
- **Date:** 2026-12-10
- **Issue:** [#194](https://github.com/mtblck/collated/issues/194)

## Context

OCR (#16) skipped every PDF page that goes into the file as vectors, on
the grounds that its text is real; only drawn pages (a hidden layer, a
black-out, PDF/A; #52) were read. But many PDFs are a scanner's or a phone
app's output with no text layer: a picture on each page and nothing else.
Those came out unsearchable, and the ocr-pdf task page had to say so.

## Decision

With OCR on, a PDF page that isn't drawn is checked for text of its own:
any character pdf.js can extract (`pagesWithText`, `getTextContent`, one pass
per file), visible or not, so a scanner's invisible OCR layer counts. A page with none is
drawn by pdf.js (`layeredPage` with `force`, upright and uncropped like the
drawn pages, long edge `OCR_EDGE`) without annotations or form fields, since the
vector copy leaves those out, and read from that drawing, through the
same `pageWords` path and key as drawn pages. The drawing is only for
reading: `pageWords` takes a function and draws only on a cache miss, and
the drawing isn't kept. The page itself still goes in as vectors with its
own picture; the words are written over it like any picture's, since the
text layer is placed in the page's displayed frame either way.

The answers are cached per file (`layered.ts`, cleared on Start over). A
page that can't be checked is treated as having text, as before, and one
that can't be drawn or read goes in without words rather than failing the
export.

## Consequences

Scanned PDFs become searchable without being re-encoded. A page with even
one character of real text (a stamped page number, say) isn't read: we
don't write a second text layer over one that exists. With OCR on, each PDF
file costs one pdf.js text pass on its first export.
