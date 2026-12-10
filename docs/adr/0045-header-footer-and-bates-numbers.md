---
public: false
---

# 0045: Header, footer and Bates numbers are lines in the margin bands, laid out once

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #237

## Context

#212 asks for header and footer text and legal Bates numbers on every page, drawn the way page numbers are, so the preview and the PDF match.

## Decision

- `Settings` gains `headerFooter` (text at six positions, top or bottom by left, centre or right) and `bates` (prefix, zero-padded number, suffix, start, position). Both belong to one document: `saveSettings` never stores them, and kept work restores them.
- `marginMarks` (core/margins.ts) is the one layout for everything in the margins. It puts the header and footer text (with `{page}`, `{pages}`, `{date}`, `{file}` filled in), the Bates number and the page number at their positions. Where they share a position they're joined on one line in that order. Each line sits in the margin band as page numbers always have (`bandInset`), and it shrinks to fit its third of the row when the row is shared, never below 6 pt. Control characters become spaces. The preview (`PagePreview`'s `margins`) and `buildPdf` both draw exactly its marks, and a footer watermark moves up a line when anything sits along the foot (`usesFoot`).
- `{page}` follows the page numbers' start, and `{pages}` is the last page's number on that same count, so "Page {page} of {pages}" agrees with the printed numbers, split parts included. `{date}` is the local day as 2026-12-10. `{file}` is the name the file is saved under, without `.pdf`: a split passes each part's name (`BuildInput.fileName`), and the preview names it as a single export would.
- Bates numbers count the pages in the order they're saved, on across the files of a split (`buildSplit` adds the pages before), whatever page numbers do: a production numbers what it produces. With Selected pages, a range or ranges in another order, the preview (which numbers the whole document) differs from the export, as page numbers already do.
- The text is drawn with the same standard font as page numbers (Arimo under PDF/A), so it takes WinAnsi characters only. Export options says so as you type, and the export refuses anything else, as it does for marks.

## Consequences

- Anything new in the margins goes through `marginMarks`, not a second placement.
- The preview's `{file}`, `{pages}` and Bates numbers are those of the whole document as one file: a split part's or a selection's own values show only in the export.
- Text still too wide at 6 pt is cut short with an ellipsis when it shares its row (a lone line may run to the page's edges, as page numbers could); text is composed (NFC) before it's checked and drawn.
