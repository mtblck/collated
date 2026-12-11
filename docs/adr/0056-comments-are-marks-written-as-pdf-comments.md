---
public: false
---

# 0056: Comments are marks, written as PDF comments

- **Status:** Accepted
- **Date:** 2026-12-11
- **PR:** #218 part 1

## Context

People want to mark up a PDF for someone else: highlight a clause, leave a note, circle something with a pen, by touch on a phone as much as with a mouse (#218). Collated already has one placement model for things on a page, `Page.marks` in fractions of the page, edited in `MarkEditor` and laid out once for the preview and the PDF (ADR 0020, 0023), and form fields people draw already go into the PDF as real objects over the page rather than ink in it (ADR 0051).

Options for what the export writes:

- Draw them into the page, like text and ticks. Simple, but the reader can't list, hide, reply to or delete them, and a note's words would have to sit on the page.
- Write them as PDF annotations (Highlight, Text, Ink), which every reader lists in its comments panel, with the note's words in its pop-up. Readers differ in how they draw an annotation that has no appearance stream, so each needs its own.

## Decision

Highlights, notes and pen drawings are three new `Mark` kinds (`highlight`, `note`, `ink`, the `CommentMark` union) placed and edited in the same `MarkEditor`. `core/comments.ts` (pure) cleans them and lays each out once as a `CommentShape`, which the preview draws as SVG and the export worker's `core/commentPdf.ts` writes as a Highlight, Text or Ink annotation with its own appearance stream (a multiply blend for highlights, so the words under them stay dark), named `collated-<id>`, printed (`F 4`), with what was typed as `Contents`. A PDF/A file, a booklet or a poster can't carry them, so there the same appearance is drawn into the page and the words are left out. Highlights and notes don't turn; pen strokes are stored round the mark's middle in widths of the mark, so they move and size like any other mark. Comments aren't counted as signing.

## Consequences

- One editor, one placement model and one layout for the preview and the PDF, as for every other mark; combining or splitting drops them like other marks.
- Comments are kept in the work kept on the device with the rest of the page's marks.
- A PDF page's own existing comments are still drawn flat as before; keeping them as comments is part 2 of #218, which must rebuild them on the output page (like `keepForm`, ADR 0050), never copy /Annots as they are.
- The pen needs a pointer (drawing freehand is the point); highlights and notes work by keyboard too.
