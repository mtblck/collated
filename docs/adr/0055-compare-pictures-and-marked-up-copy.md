---
public: false
---

# 0055: Compare scans as pictures, and save the changes as PDF comments

- **Status:** Accepted
- **Date:** 2026-12-11
- **PR:** #217

## Context

Word-by-word comparison (ADR 0054) finds nothing in a scan, which has no words, and nothing in a change of layout, a signature or a drawing. People also want to pass the changes on, to a landlord, a lawyer or a colleague, not only look at them in the tab.

For scans the options were:

- **OCR both, then compare words.** It's slow on a long scan, and OCR's mistakes come out as changes.
- **Compare drawn pages pixel by pixel.** Scans are never fed in quite straight, and their speckle differs, so every pixel differs.
- **Line the pages up, then compare ink.** Find the shift that matches best, then count only ink one page has and the other hasn't nearby, in squares, so speckle and a pixel of slip don't count.

For the result, the options were a picture report, or the newer file with comments added. A picture report loses the text. Comments are listed by every PDF reader, keep the words selectable, and are what people already use to review changes.

## Decision

`core/pictureDiff.ts` (pure) does the picture work. `bestShift` lines the newer page up with the older one, searching coarse (4× smaller) and then fine within ±30 px. `changedAreas` counts, in 16 px squares, ink that has no ink in the other page within a pixel. It joins changed squares that are close, more readily along a line than across, into places. `overlay` lays the pages over each other: black in both, red only in the older, blue only in the newer.

`import/pdfCompare.ts` draws page _n_ of each version in grey, 1,000 px wide and the same height, and hands the pair to that code, which runs in its own worker (`import/pictureDiff.worker.ts` through `pictureJobs.ts`), or on the main thread if the worker can't start. It handles up to 60 pages; the summary says when there were more. The dialog compares as pictures by itself when either file has no words, and **Compare: Words / Pictures** chooses for any pair.

`core/markupNotes.ts` (pure) turns either kind of result into notes on the newer version's pages: words put in, where words were taken out, and where pictures differ. `core/markupPdf.ts` runs in the export worker (pdf-lib, `MarkupRequest`). It adds each note to the newer file as a Highlight or Square annotation, with its words in `/Contents` (`PDFHexString.fromText`) and its own appearance stream, so pdf.js and poppler draw it too. Boxes are fractions of the page as shown; `shownToPdf` turns them into the page's own space, its crop box and `/Rotate` included.

## Consequences

- Pages are matched in order, so a page put in partway along makes every later page differ; the guide says to compare words (after Make text searchable) for that.
- A changed word that pushes the rest of its line along marks the whole line.
- The marked-up copy is the newer file as it is, plus comments. It keeps everything that file holds, hidden data included, and a digital signature in it no longer checks out. It is made only when asked, and saved where the person saves it.
- A file locked only against editing is opened with no password, as the export opens it, so the copy comes out unlocked.
- Nothing is sent. The pictures are drawn again for each page shown rather than kept.
