---
public: false
---

# 0057: Keep a PDF's own comments by rebuilding them

- **Status:** Accepted
- **Date:** 2026-12-11
- **PR:** #218 part 2

## Context

The export draws every PDF page into a new one (`sanitizedPage`), which flattens each annotation's look into the page and leaves its words, author and replies behind (privacy: comments can say things the sender never meant to pass on). People who are passing a commented document along want the comments to stay comments (#218). Copying the source page's /Annots as they are would bring actions, attached files, pop-ups pointing at the old page and objects that reach parts of the file we leave out, the same reason ADR 0050 rebuilds form fields.

## Decision

`Settings.keepComments` (per document, never saved, off by default; offered in Export only when an imported page has comments, `Asset.comments`) keeps a PDF's own comments. `core/commentKeep.ts` picks them per page with `keepableComments` (markup kinds in `KEPT_COMMENTS`, shown, not in a layer, mostly inside the visible part, an appearance that can be placed, nothing of ours drawn over them, and only for right-angle placements), into the same skip set as kept form fields, so the page drawing leaves them out; `keepComments` rebuilds each on the output page: rectangle, QuadPoints, InkList, Vertices and line points moved with the page, the appearance wrapped as kept fields' are (`placedLook`), text entries re-encoded, and replies (IRT) pointing at the copy of what they answer. Never copied: actions, pop-ups, attached files, sounds, hidden comments. PDF/A, booklets and posters keep none.

## Consequences

- Kept comments carry their authors' names and times: the Export note and the privacy guide say so, and it's off unless ticked.
- Pages drawn as pictures (black-outs, straightened, hidden layers) and pages with Fill and sign marks or a watermark over a comment have it drawn on, as with kept fields.
- Rich-text bodies (RC) are kept as text; readers that don't trust them fall back to Contents.
