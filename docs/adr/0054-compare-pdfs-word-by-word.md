---
public: false
---

# 0054: Compare two PDFs word by word, in the tab

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #217

## Context

People get a new version of a lease or contract back and need to know what changed before they sign. Upload sites offer this by sending both files to a server. Collated must do it on the device.

The options were:

- **Line diff.** A PDF has no reliable lines: the same text reflows differently between versions, and pdf.js splits runs where fonts change.
- **Pixel diff of drawn pages.** This catches everything, but a word put in moves every line after it, so the whole page lights up.
- **Word diff over the whole document.** Reflow and page breaks don't count, and each change can be shown on both versions, since pdf.js gives every word's place.

## Decision

`import/pdfCompare.ts` reads each file's words and their boxes with pdf.js, the same reading as search, copy and text export. `core/pdfDiff.ts` (pure) finds the fewest words taken out and put in, using Myers' diff over the whole document. It matches curly and straight quotes and dashes alike, and groups neighbouring edits into changes, each with its page in both versions.

Past `MOST_EDITS` (2,000) words, the files are called too different rather than compared slowly. The dialog (`components/PdfCompare.tsx`) lists the changes and draws the chosen one's pages, showing the strip around the change or whole pages, with the words marked.

Nothing is sent or saved. Each file's words are read once while the tab is open.

## Consequences

- A change only in layout, colour or a picture isn't found.
- A scan has no words until OCR adds them. A picture overlay for scans is the next part of #217.
- Myers' cost is O((N+M)·D), so very large, very different files stop at the limit instead of hanging the tab.
- Moving to a worker would only be needed if real files hit the limit.
