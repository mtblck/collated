---
public: false
---

# 0042: The redaction check finds hidden text by drawing each page and looking for every word

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #209's PR

## Context

A box drawn over text in a PDF usually leaves the text in the file, where it can be selected, copied or searched. #209 asks Collated to find text like that in the PDFs people add, say what it found page by page, and black it out through the existing black-out (ADR 0009). It must run on the device and send nothing.

Reading the content stream for "a filled rectangle over a text run" misses most cases: text in the page's colour, text clipped away, text set invisible, text in a layer that's off, annotations drawn over text, and boxes drawn in a form XObject or a pattern. What all of those share is that the text is listed by pdf.js but doesn't show on the page as drawn.

## Decision

`import/leakCheck.ts` draws each PDF page with pdf.js as the preview does (annotations included, white behind it), at up to 2400 px on the long edge or three times its size, and reads `getTextContent`. Each run is split into words, each word's place found from the run's transform and width in proportion to its length (`runBox`, core/leaks.ts), and the pixels in its middle measured (from just over the baseline to under the x-height, short of its ends, so a box drawn tight round the word still counts): a word whose middle has under 1% of pixels away from its usual lightness by more than 12 shows nothing of itself and is hidden. A step of 12 keeps a light grey watermark (#e5e5e5 on white) as shown. A dark region (mean lightness under 96) is reported as under something drawn over it, otherwise as unseen (in the page's colour, invisible or cut off). A word whose middle is inside a Redact annotation is reported as marked to black out but never removed, whatever the drawing shows. Hidden words of one kind that pdf.js listed one after the other, on one line, become one finding, so a shown word between them is never boxed with them. Words with no letter or digit, and words under 4 px or mostly off the page, are skipped.

Findings are boxes in fractions of the upright page, padded by 15% of their height, the same space as `Page.redactions`. **Black out what was found** adds them to each picture's redactions in one undoable `transformPages`. A finding counts as dealt with when boxes cover 90% of it, or, for anything but a marked one, when the picture has any box, because a PDF picture with a box goes into the export as a picture of itself (ADR 0009), where hidden text doesn't exist.

What each PDF page leaks is kept for the visit by `bytesId` and page, so opening the check again only draws pages it hasn't seen. The check is the dialog `LeakCheck`, opened from **Check for hidden text** in the More menu or by the `redaction-check` task page once its pages are in (`ready: 'check'`).

## Consequences

- A box drawn over part of a picture (a scan) isn't found: the picture holds no text to look for. Text placed outside the page's edges isn't found either: pdf.js leaves it out of the text it lists. The task page says both and points to Collated's own black-out.
- Word places are estimated from run widths, so a finding can be wider or narrower than its glyphs; the padding covers ordinary fonts. A word whose estimated place misses its ink could be reported as hidden when it shows; the person sees the words before blacking anything out.
- Text in a picture's colour over a busy background can show ink where nothing of the word is drawn, so it isn't reported.
- Photos and scans added as images aren't checked: they hold only what shows.
