---
public: false
---

# 0051: Form fields people draw are page marks, written as real fields

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (this PR)

## Context

People want to turn a printed form, a scan or any PDF into one others can
fill in (#219). Collated already places things on a page with the marks
layer (ADR 0020, 0023): fractions of the page, one editor, one undo step,
kept with the work. ADR 0050 taught the export to write form fields.

## Decision

- **A field is a mark.** `FieldMark` (`kind: 'field'`) joins the `Mark`
  union: a kind (text box, tick box, list, signature box), what it asks
  (`label`), a width and height (fractions of the page's width, sized
  apart, unlike other marks), several lines for a text box and choices for a
  list. It is never turned. The Fill and sign editor adds it with **Field**
  and edits it in a panel under the page; the corner handle sizes width
  and height apart, keys and pinch keep its shape.
- **Written as a real AcroForm field.** `buildPdf` leaves fields out of
  what it draws and adds each with `addNewField` (core/formKeep.ts) after
  the page's content: a merged field and widget, named by its label (or
  its kind and a number when it asks nothing) and described by it (TU),
  with an appearance of a thin grey border (a tick in ZapfDingbats for a
  ticked box), standard Helvetica and ZapfDingbats in the form's default
  resources, and `/DA` set to fit the box. It shares the kept form's
  registry (ADR 0050), so no name clashes with a kept field or another
  drawn one (" 2").
- **The preview draws the same grey box** (`PlacedMark` kind `field`), so
  the page looks as the PDF does before it's filled in.
- **Where a form can't go, the box is printed:** PDF/A (fonts must be
  embedded, and archives should not change) and booklets and posters
  (their sheets draw pages again). Image exports show the box as pdf.js
  draws it; text exports have nothing for it.
- A page with fields only doesn't stop a kept form's fields (ADR 0050)
  except where a drawn field covers one.
- The task page `/make-fillable-pdf/` readies Add text or ticks.

## Consequences

- No new placement model; restore, undo and the work store carry fields as
  they carry every mark.
- Signature fields are empty: signing them is up to the reader, as with
  any form. Certificate signing is #220.
