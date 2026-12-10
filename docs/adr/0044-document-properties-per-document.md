---
public: false
---

# 0044: Author, subject and keywords are typed per document, and said only when given

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #211's PR
- **Amends:** 0043 (the `after` texts and how scripts are found)

## Context

The export wrote only a title the person typed, plus Collated and the day. #211 asks to edit the other document properties people see in a PDF reader's Properties: author, subject and keywords.

## Decision

- `Settings` gains `author`, `subject` and `keywords`, typed under **Author, subject and keywords** (a fold under the title in Export options). Like the title they belong to one document: `saveSettings` never stores them, so they don't follow you into the next document, and work kept on the device restores them (missing in older saves means empty).
- `buildPdf` writes each to the information dictionary only when it isn't empty after trimming. Nothing is ever filled in for the person: no name from the device, no default subject.
- With PDF/A on, the XMP says the same thing (`xmpPacket`): author as the one `dc:creator`, subject as `dc:description`, keywords as `pdf:Keywords`, after the same control-character cleaning as the title, so the two places match as PDF/A requires.
- The hidden-data report's `after` for Title, Author, Subject and Keywords is "Only what you type in Export".
- Typing in each field is one undo step, like the title. The fold opens whenever something comes into it (typed, restored or undone back), so what will be written is in view.
- Scripts are found by a byte scan for a `/S /JavaScript` action, escaped names included (`hasJavaScriptAction`), no longer by decoding the whole file and looking for the name anywhere. A `/JavaScript` name tree is still reported through pdf.js's document actions.

## Consequences

- A field that's typed adds itself to what the file says about itself; the guide's privacy page and the remove-pdf-metadata page say so.
- A script action inside a compressed object stream still isn't found (as in 0043).
