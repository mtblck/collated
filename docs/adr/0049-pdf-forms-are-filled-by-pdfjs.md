---
public: false
---

# 0049: A PDF's own form is filled by pdf.js, into new bytes

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (this PR)

## Context

People bring real forms (applications, leases, tax forms) with fields of
their own (#216). Collated could only type on top of a page with Fill and
sign (ADR 0023). The export already draws every annotation's appearance onto
the page and leaves the form data behind (`sanitizedPage`), so a form filled
in a PDF reader came out flattened, but there was no way to fill it here.

Writing a field's value is the easy part; its appearance (the text set in
the field's font and size, wrapped, in its box) is what every viewer and our
export draw, and getting that right for every form is most of a PDF reader.

## Decision

- **pdf.js fills the form.** `import/pdfForm.ts` reads each page's widgets
  (`getAnnotations`), and `core/formFields.ts` (pure, tested) groups them
  into text, check box, radio and choice fields, labelled by the field's
  description (TU) or its name made readable. Filling sets pdf.js's
  annotation storage and calls `saveDocument`, which writes the values and
  their appearance streams the way its own viewer does (an incremental
  update to the file). Push buttons, signature fields and hidden widgets
  aren't offered.
- **Filled bytes are new bytes.** The filled PDF gets a new `bytesId`, and
  each of the file's pages in the document becomes a new asset with a new
  thumbnail (`replaceAssets`), so undo, the kept work (thumbnails are keyed
  by asset id) and the page viewer's cache need nothing new. The old bytes
  stay while undo can reach them, as for any asset.
- **The export is unchanged.** It draws the new appearances like any
  annotation's, so the answers are flattened, and the preview (pdf.js, which
  draws form fields by default) shows exactly that.
- **Answers the form can't show are refused.** pdf.js writes no appearance
  for text its font can't encode and sets /NeedAppearances instead, which
  our export can't honour; `filledBytes` sees that and throws, naming the
  fields and their letters, and the dialog keeps the answers to change.
- **Asset.form** marks pages with fields at import, so the page tools offer
  Fill in the form only where it does something. Work kept from before has no
  mark and offers nothing until the file is added again.
- The task page `/fill-pdf-form/` readies the first page with a form.

## Consequences

- Fields are listed in a dialog, not typed on the page: large inputs that
  work by touch and with a screen reader, at the cost of not seeing the
  field's box while typing. The page shows the answers as soon as they're in.
- Keeping the form fillable in the export (instead of flattening) needs
  the fields copied into the new PDF; that is the next part of #216.
- Fields on pages not in the document aren't listed, and stay as they were.
