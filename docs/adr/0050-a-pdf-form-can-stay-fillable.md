---
public: false
---

# 0050: A PDF's own form can stay fillable in the export

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (this PR)

## Context

ADR 0049 fills a PDF's own form and leaves the export as it was: every
field's appearance is drawn into the page and the form data left behind.
That's right for a form you send in, but not for one you pass on for someone
else to fill or sign (#216). The export never copies a source page as it is
(`sanitizedPage` keeps only what draws it), and it places each page anew:
scaled to the paper, turned, in a margin or a cell of a combined page, maybe
twice, maybe in another file of a split.

## Decision

- **A per-document choice, off by default.** `Settings.keepForm` ("Keep the
  form fillable" in Export, shown only when a page has a form) is never
  remembered, like the title. Off, nothing changes.
- **Widgets are rebuilt, not copied.** For a kept page, `sanitizedPage` leaves
  the kept widgets out of its drawing, and `core/formKeep.ts` makes a new
  widget on the output page for each: its rectangle where `drawPage` put
  it (`drawnMatrix`), its appearances wrapped in one that draws the original
  turned and scaled into that rectangle, `/MK /R` turned with the page and
  the text size in `/DA` scaled with it, so a reader that redraws the field
  as you type matches it.
- **Only what a form needs is copied:** name, type, flags, value, default,
  options, maximum length, description, alignment and the form's default
  resources. No actions or scripts (/A, /AA), no calculation order, no XFA.
  Push buttons and signature fields are still drawn on.
- **One field per name and source.** Two copies of a page share a field (one
  answer shows in both); two different forms that use one name stay apart,
  the second's name gets " 2".
- **Where it can't be kept, it's drawn on, as before:** PDF/A (every page is
  drawn), booklets and posters (their sheets draw the pages again), pages
  drawn rather than copied (black-outs, hidden layers), a page placed at any
  angle but a right angle (a straightened scan), widgets in a layer, a
  widget that would land mostly outside its picture's clip, and widgets that
  something we draw would be under: readers draw fields above the page, so
  a page with Fill and sign marks or a watermark has all its fields drawn
  on, and a field under a page number, header, footer or Bates number is
  drawn on too. These are decided per widget before the page is drawn
  (`keepableWidgets`), so a widget left off the drawing is always rebuilt;
  a page shown twice keeps only what both placements can. The Export option
  says so.
- **Copied appearances are scrubbed** like a copied page's resources
  (`scrubObject`): pruned to what they draw, image metadata removed. Of
  `/MK` only the border, fill and check mark (BC, BG, CA) are copied, never
  an icon. Hidden layers are checked as before: the check runs on the page
  with every appearance drawn, so a field reaching a layer that's off makes
  the whole page drawn.
- Image and text exports always draw the answers on.

## Consequences

- The exported form is a new form: what readers redraw as you type follows
  the form's own fonts, which come along in its default resources.
- Two forms with the same font name: the first one's font is the default for
  both (their own appearances are unaffected). Two forms using one field
  name stay apart: the second's first name part gets " 2" (`freeName`).
- `pdfFormKeep.test.ts` rasterises kept and flattened exports with poppler
  and compares them, turned and on other paper too.
