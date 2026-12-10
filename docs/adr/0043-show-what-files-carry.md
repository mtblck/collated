---
public: false
---

# 0043: The hidden-data report reads what files carry, and says what the export has instead

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #210's PR

## Context

The export already leaves out a file's metadata, comments, attachments, scripts and photo EXIF (`buildPdf`, `sanitizedPage` in core/pdfSanitize.ts, `stripJpegMetadata` in core/jpegClean.ts), but nobody can see that happen. #210 asks for a before-and-after list, without stripping anything new.

## Decision

**What's hidden in your files** (More menu, and the `remove-pdf-metadata` task page's `ready: 'hidden'`) reads each file the document's pages come from, once per `bytesId`, on the device:

- PDFs with pdf.js (`import/hiddenData.ts`): the information dictionary (title, author, subject, keywords, the making and saving software, dates, and any custom fields by name), whether there's XMP, comments and markups (annotations other than links, widgets and popups, hidden ones included: `intent: 'any'`), form fields (widgets), attached files (the embedded-files tree and file-attachment annotations), scripts (document, page or field JavaScript actions, or the name `/JavaScript` anywhere in the file's bytes, since pdf.js doesn't report a link's script), and earlier versions (one per `%%EOF` after the first, less a linearized file's own second one).
- JPEG photos here (`core/hiddenData.ts`): EXIF make and model, DateTimeOriginal and GPS position, and whether there's XMP, IPTC or a comment. Other pictures came in as their pixels only (PNG kept as is, or converted), and the export copies nothing else from them.

Each finding carries what the exported PDF has instead, written next to the code that does it: left out; "Collated" for the making and saving software; the day without the time for the dates; only a title given in Export; comments and form fields drawn on the page as they show with their text and data left out; with PDF/A on, a new XMP with only the title, Collated and the day. The report never changes anything: it reads, and the export does what it always did. Nothing is sent.

## Consequences

- When the export changes what it writes or leaves out, `core/hiddenData.ts`'s `after` text must change with it; verify step 68 checks the saved PDF against the report.
- Pictures converted on the way in (HEIC, TIFF, WebP, AVIF, GIF, BMP, and a locked PDF's drawn pages) report nothing: Collated never had their metadata. They're told apart by name (a JPEG or PNG file name means kept as it came), and the report says only the picture came in, never that the original had nothing.
- Earlier versions are counted from `%%EOF` markers in the bytes Collated holds: an uncompressed attached PDF adds to the count, and a password-protected PDF's unlocked copy has lost its revisions. A link's script inside a compressed object stream isn't found.
- Anything a PDF page draws outside its visible area is still in the export, clipped; the report says so.
