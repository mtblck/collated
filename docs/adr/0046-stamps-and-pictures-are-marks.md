---
public: false
---

# 0046: Stamps and pictures are marks

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #213's PR

## Context

#213 asks for rubber stamps (Approved, Draft, Paid, Copy, Confidential, your own words, with the date) and any picture, such as a logo, on a page. The marks layer (ADR 0020, 0023) already places signatures as pictures, and text and ticks as vectors.

## Decision

- A stamp is a new `Mark` kind, `label`: one line of words (at most 40 characters), an optional date fixed when it was added, a font size and a colour (red to start). `labelLayout` (core/marks.ts) sets the words in capitals and the date at half their size under them, both centred, inside a frame. `vectorMark` turns it into the same `text` vector mark the preview, the export and the burn-in canvas already draw, now with per-line `x` and `size` and an optional `frame` stroke. So the words are real text (Helvetica, or Arimo under PDF/A) and only WinAnsi characters, as typed text is.
- A picture is an `ImageMark` with kind `picture`, placed, sized and turned like a signature. `import/pictureMark.ts` draws the chosen file onto a canvas (upright by its EXIF) and keeps a PNG of its pixels, at most 1600 px on the longest side. Nothing else the file carried comes along, not even its name. Its bytes live in the asset store like a signature's and go with kept work.
- Page cards say "signed" only for signatures, and "filled in" for everything else.

## Consequences

- A new mark that is words or lines goes through `vectorMark`, not a fourth renderer.
- A picture's PNG can be larger than the original JPEG. The size cap keeps it in proportion, and the export's quality settings don't touch marks.
