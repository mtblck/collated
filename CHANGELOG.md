# Changelog

What changed for people using Collated, newest first. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Add your line under **Unreleased** in the same PR as any change people using
Collated would notice, under its heading (Added, Changed, Deprecated, Removed,
Fixed or Security), with the issue or PR number. If another PR merged a line
first, keep both when you rebase. A release PR (`npm run release -- x.y.z`)
moves Unreleased under the new version and date; merging it tags and releases
it (ADR 0031).

## [Unreleased]

### Added

- Cancel export: while an export runs, Export options offers Cancel export, which stops it and saves nothing (#270).
- PDF to Word and PDF to Excel pages, which open the app ready to save a Word document or an Excel workbook, and All tools now finds tools by the words people search with, such as “shrink”, “zip” or “spreadsheet” (#269).
- PDF to Excel: choose Excel in Export to save the tables on the pages as an Excel workbook, a sheet per table, with figures as numbers you can add up. A table that runs over several pages stays one sheet (#221).
- PDF to Word: choose Word in Export to save the pages as one Word document you can edit, with their headings, paragraphs, lists, tables and pictures worked out on your device. Pages that are pictures are read by OCR first (#221).
- Export can keep a PDF's own comments: tick Keep comments in Export and its highlights, notes, drawings and replies stay comments, with what they say and who wrote them, placed wherever the page went. Off, as before, they're drawn onto the pages (#218).
- Comments and highlights: in Fill and sign, Highlight, Note and Pen mark up any page by touch, mouse or keyboard (the pen by touch or mouse). They're saved as PDF comments that every PDF reader lists and shows, with what you typed in them; PDF/A files, booklets and posters have them drawn on (#218).
- Compare two PDFs: More, Compare two PDFs lists every word taken out, put in or changed between an older and a newer version of a document, page by page, and marks each change on both versions' pages. It's compared on your device. A new Compare two PDFs page starts there (#217).
- Compare two PDFs compares scans too: their pages are laid over each other as pictures, with each place that differs boxed, and Pictures does the same for any two PDFs. Save marked-up copy saves the newer version with each change as a PDF comment (#217).
- Sign with a digital ID: in Export options, choose your .p12 or .pfx file and its password, and the PDF you export is digitally signed, so readers name you as its signer and show any later change. Your ID stays in the tab, never saved or sent. A new Digitally sign a PDF page starts there (#220).
- Check signatures: More, Check signatures lists each digital signature in your PDFs, who its ID names, when it was signed, and whether the file changed since, with what a self-made ID does and doesn't prove. It's checked on your device. A new Check a PDF's digital signature page starts there (#220).
- Make a fillable form: in Fill and sign, Field puts a text box, tick box, list or signature box on any page, scan or photo. Drag it into place, size it by its corner and say what it asks. The PDF you export has real form fields anyone can fill in, in Acrobat, Preview, a browser or Collated. A new Make a fillable PDF form page starts there (#219).
- Export can keep a PDF's own form fillable: tick Keep the form fillable in Export and its fields stay in the PDF with your answers in them, placed wherever the page went, so anyone can still type into them in any PDF reader. Off, as before, the answers are drawn onto the page (#216).
- Fill in a PDF's own form: when a page has one, Fill in the form in the page panel lists its fields, with big inputs that work by touch, to type into, tick and choose from. Your answers go into the form's own fields and show on the page at once, and Undo takes them back. A new Fill in a PDF form page starts there (#216).
- New guides: Is it safe to upload PDFs?, on what happens to files you upload, what has gone wrong before (with sources) and how to choose a tool; and pages for renters, students and small offices that point to the tools each needs (#208).
- Export can save the words alone as a text file: choose TXT under Save as. Pages that are only pictures are read on your device, blacked-out text stays out, and on a phone you can share the file straight to another app (#214).
- Fill and sign can stamp a page: Approved, Draft, Paid, Copy, Confidential or your own words, in a frame, with today's date if you like. It can also put any picture on a page, such as a logo, sized and turned like a signature. Only the picture's pixels are kept (#213).
- Export options can add a header and footer: text at the top or bottom of every page, left, centre or right, with the page's number, the page count, the date or the file's name filled in. Bates numbers stamp every page with a prefix and a zero-padded number, such as ABC000001, and carry on across the files of a split. Neither is kept for your next document (#212).
- Export options can give your PDF an author, subject and keywords, under Author, subject and keywords below the title. PDF readers show them in the document's properties. Left empty, the PDF says nothing, and they aren't kept for your next document (#211).
- What's hidden in your files, in the More menu and on the Remove hidden data page, lists what each file you add carries besides what shows: the author, the software that made it, dates, comments, form fields, attached files, scripts, earlier saved versions, and a photo's camera, time and location. Next to each it says what the PDF you export has instead. It reads your files on your device and sends nothing (#210).
- Check for hidden text, in the More menu and on a new redaction checker page, finds text your PDF pages still hold where nobody can see it: under a black box, in the page’s colour, or marked to redact but never removed. It lists what it found page by page, and Black out what was found removes it all from your PDF. It runs on your device and sends nothing (#209).
- An accessibility statement says what Collated aims for (WCAG 2.2 AA), what is tested on every change, what still falls short, such as untagged PDFs, and how to report a problem. A Who makes Collated page says who is behind it, why and how to get in touch. Both are in the guide and the footer (#206).
- An llms.txt file tells AI search tools what Collated is: every tool with its page, the guide, and how your files stay on your device and what is counted. It's built from the tool pages and the guide, so it stays up to date (#207).
- A new guide page compares Collated with iLovePDF, Smallpdf, PDF24 and Sejda on where your files go, how long they keep a copy, free limits, accounts and offline use, each linked to the service's own page, and lists what Collated doesn't do yet. It's in the footer and on the All tools page (#205).
- Tool pages for more picture types: PNG to PDF, TIFF to PDF (every page of a scan or fax), WebP to PDF, AVIF to PDF, and GIF and BMP to PDF, each saying what happens to that kind of file, such as an animated GIF giving its first frame (#204).
- While you work, Collated shows what the page has sent since you added your first page: 0 bytes of your files, how many anonymous counts, and how many of Collated's own files it loaded. It's under **What this page has sent** in the More menu, and in a **Your files sent** badge at the top of a wide screen. A request it doesn't recognise is named, never counted as 0 bytes (#201).
- A new guide page, Check it yourself, shows how to see in your own browser that your files never leave your device: the requests the page makes, its security policy, the offline test and the code to read. The privacy facts on the home and tool pages, the privacy notice and the footer link to it (#200).
- An All tools page lists every tool, grouped by job (convert, organise pages, scan, sign and fill, protect, print and archive), with a search that narrows them as you type; press / to jump to it. It's in the header of every page and the footer (#203).
- The privacy notice opens with what Collated counts and why: visits and which features are used, to learn whether people use it and what to work on, never your files or anything you type, and the privacy facts on the home and tool pages link to it. Headings in the guide and the notice can now be linked to directly (#199).
- Ten more tool pages: Rotate a PDF, Reorder and delete PDF pages, Extract pages, Add page numbers, Unlock a PDF, Flatten a PDF, Remove hidden data, PDF to PNG, Scan double-sided pages and Crop a photo of a document. PDF to PNG opens with PNG chosen in Export (#202).
- The home page and every tool page show four facts at a glance: 0 bytes of your files uploaded, free, no account, and offline once loaded, with links to the privacy notice and the source code to check them (#198).
- Each tool page answers questions about its own job, such as which pictures JPG to PDF takes or whether a blacked-out word can be copied, and search engines can read them as an FAQ (#197).
- Make text searchable now reads PDFs of scanned pages too: a PDF page that is only a picture, with no text in it, gets searchable, copyable text like your photos, and still goes into the file as it was (#194).
- Eight more tool pages: PDF to JPG, Split a PDF, Black out (redact) a PDF, Make scans searchable (OCR), Password-protect a PDF, Watermark a PDF, Print a PDF as a booklet and Convert to PDF/A. Most open Collated ready for the job, such as with JPG chosen in Export or the Black out button at hand, and say what they set, for that work only (#186).
- The tool pages (JPG to PDF, Merge PDF and the rest) take your files where you land: choose them with the button or drop them anywhere on the page, and Collated opens with them in, ready for that job. Each page also shows its steps as cards and answers common questions (#185).
- Search engines can read what Collated is, a free web app, and each tool page's steps as a how-to, so results can show them (#182).
- Links to Collated show a picture, title and description when you share them in a chat or on social media (#181).
- The home page's words, heading and links are there before the app loads, so it reads on a slow phone connection and in search results (#180).
- A security policy for reporting problems privately, and short bug report and feature request forms when you open an issue on GitHub (#174).
- Zoom in when you crop or black out a page: pinch with two fingers, or use the zoom buttons or Ctrl and the scroll wheel, to put corners and boxes exactly where they go on a phone (#121).

### Changed

- All tools no longer takes over the / key to jump to its search, so / works as usual for keyboard and speech users; tap or click the search field instead (#295).
- When Collated updates, your browser no longer downloads app code that hasn't changed (#293).
- Collated's app has about 15 kB less code to load: the tool pages' how-tos and questions stay on those pages (#292).
- Collated's home page loads about a quarter less code: the page grid, page tools and export options load once you add files (#289).
- On a window both narrow and short (400% zoom, or a small phone on its side), the bar with Add and Export stays in the page instead of over it; and on touch screens the crop and black-out editors no longer show keyboard help (#290).
- Collated starts with about 36 kB less code, as Word, Excel and text export load when first used, and the export worker is about 83 kB smaller (#274).
- Removing pages, saving a file and discarding the document kept from last time now say so on screen for a few seconds, with an Undo for removing and discarding: Discard waits behind its Undo before the saved document is deleted (#270).
- The home page and the task pages now say Collated keeps only counts of visits, not daily totals, as Vercel's page views are counted one by one (#273).
- Small fixes from a review: Start over asks with a red button; a page from a PDF with a form shows a Form badge; on phones a page's rotate and remove buttons sit under its picture, not over it; a file Collated can't read says what to add instead; Compare's buttons say what they do; and on a short window or at 400% zoom the header scrolls away with the page (#272).
- On a phone, each task page’s button is on the first screen, above the strip that says nothing is uploaded (#269).
- Tapping a page is quicker in long documents (about three times faster at 200 pages on a phone), and the app has less code to start up: the page editors and the scan camera load ahead, in the background, once they could be needed (#263).
- The docs, tool pages and the page-not-found page have the home page's header: the privacy note, Docs, Source and the light and dark switch, in the same places (#195).
- Collated's pages show up faster on phones: the home page draws before the app starts, and the browser's bar matches the header. On the docs, guide and tool pages every link is big enough to tap, and the docs' contents fold above the page on a phone (#184).
- Collated now counts visits and a few things done in it (pages added, a PDF or images saved, and whether they were searchable, a booklet, signed or blacked out) as daily totals, through the open-source peepless counter, with nothing about you or your files. The privacy notice lists exactly what is counted (#172).
- On phones and tablets, every button, choice and menu item is at least 44 px, big enough to tap without missing: the page cards' rotate and remove buttons, the page tools, page setup, export options and the editors (#121).
- On a 320 px phone, the dock's Export button shows its page count in full (#121).
- The Collated icon in your browser tab and on your home screen is redrawn in the app's own colours: the same two stacked pages, now with an amber rule, on the dark light table (#164).
- The header stays at the top while you scroll, on the home page, in the app on phones and tablets, and on the guide and task pages. In the app on a phone, the Collated name is back (#157).
- On a phone, the app's header is one row again, and Add, Take photo, Scan and Export sit in a bar along the bottom of the screen, within reach of your thumb; the home page has one too, with Choose files and the Support heart (#158).
- On phones and tablets, tapping a page opens its tools in a panel that slides up over the pages, instead of below all of them; in Select mode, **Edit** opens it for the selected pages (#158).

### Fixed

- A PDF page with content Collated can't read is now exported as drawn, the way pages with hidden layers are, instead of stopping the export (#286).
- On the guide, tool, All tools and page-not-found pages, the footer's links to other sites open in a new tab, as on the home page, and say so to screen readers (#278).
- Easier to use by touch and with high-contrast settings: every checkbox in Export options and the margin and print settings is a full finger-sized row, the box around a chosen mark and its colours are too, the chosen option, colour and Keep work switch stay visible in Windows High Contrast, the focus ring on a mark shows in the dark theme, the text box in Fill and sign has a visible label, and the guide's tables mark their column headers (#267).
- The guide now says to report security problems privately, Troubleshooting no longer says password-protected PDFs can't be added, and the README lists forms, digital signatures, comments, comparing and converting, and says what Keep the form fillable and Keep comments keep. The licence notices now cover every bundled library and font (#266).
- Fill and sign works on short screens and when zoomed in: the page keeps a usable size and the editor scrolls instead of squeezing it away, on a phone on its side the tools sit beside the page, Cancel and Apply stay in view, and on touch screens the keyboard keys are no longer listed (screen readers still hear them) (#262).
- Opting out with `?mb-ignore`, and automated browsers, now stop Vercel's page-view count as well as Collated's own, and it no longer runs on preview copies of the site; the privacy notice says how to opt out (#261).
- Word, Excel and ZIP files Collated saves no longer carry the time they were saved (#261).
- Files shared to Collated from another app no longer stay on the device for good if the app never opens on them: the next time Collated opens, any over ten minutes old are deleted, and Start over deletes any still waiting (#260).
- Check signatures is stricter about timestamps: it only takes a time from a token that is really a timestamp of what was signed (#258).
- Some AVIF pictures, the ones that call themselves HEIF, were sent to the HEIC reader and refused with a HEIC message; they now open through the browser like other AVIFs (#204).
- A mistyped Collated address now says the page wasn't found and links to the app and its tools, instead of quietly showing the home page (#183).
- On iPhones with a notch, the app fills the whole screen and keeps clear of the notch and the home bar: the header sits below the status bar, the dock above the home bar, and full-screen editors inside both, upright or on its side (#121).
- On tablets, the toolbar no longer covers the Collated name in the app: the page setup summary shortens instead (#157).
- The privacy notice now says which pages add to the daily view count (the app and its task pages), and the guide no longer says searchable text only reads Latin, Greek and Cyrillic (#106).

## [1.0.0] - 2026-11-16

### Added

- Searchable text in Arabic, Hebrew, Persian, Urdu, Chinese (simplified and traditional), Japanese and Korean (#139). Right-to-left text copies and searches in reading order, and Chinese and Japanese copy without stray spaces between words.
- The home page shows what Collated does beyond one PDF: scanning with a phone, tidying a pile, filling in and signing, real black-outs, searchable text, shrinking, booklets and posters, and watermarks, passwords, bookmarks and PDF/A, each linked to its guide page (#146). On a phone the cards swipe sideways.
- Task pages (#120, #144): JPG to PDF, Merge PDF files, Scan to PDF, Sign a PDF, Compress a PDF and HEIC to PDF each have their own page with a short how-to, linked from the footer. Their button opens Collated ready for the task: Sign a PDF brings the Sign button into view, Compress a PDF sets image quality to Small, and Scan to PDF puts **Scan pages** first.
- Print as a **booklet** or a **poster** (#119), under **Print as** in Export options. A booklet puts two pages on each side of a sheet in the order that folds and staples into the right sequence, padded with blank pages to a multiple of four. A poster enlarges each page across up to 8 × 8 sheets that overlap a little, with cut marks and a label on each sheet. Pick the paper; text stays sharp and searchable.
- Export PDF/A for archiving (#116): tick **PDF/A, for archiving** in the export options for the kind of PDF courts, governments and records offices ask for (PDF/A-2b, checked with veraPDF), with or without searchable text. Pages from PDFs you added become pictures of themselves, and the file can't have a password.
- **Scan pages** on phones and tablets (#118): the camera stays open inside Collated, outlines the page live and takes it by itself once it's steady, already cropped. Turn the page and it takes the next one. Shutter button, **Auto** on or off, a count of pages taken, and the phone's light where the browser allows it. Asks for camera access; **Take photo** stays for one shot without it.
- Searchable text in Polish, Czech, Slovak, Slovenian, Croatian, Hungarian, Romanian, Turkish, Greek, Bulgarian, Russian and Ukrainian (#94). Pick the language under **Make text searchable**; the text can be searched and copied with every letter intact.
- Fill in forms that have no fields (#112): type text, add today's date, or tick and cross boxes anywhere on a page, in black, blue or red. Text is real, selectable text in the PDF. Works by touch on a phone, with the page still in view while the keyboard is up.
- Install Collated as an app (#73). It opens and works with no connection after your first visit, and in Chrome and Edge (and on Android) it shows up in the share sheet, so photos from the gallery or a PDF from an email go into your document once you confirm them, and in "Open with" for PDFs and images on your computer.
- **Enhance** filter (#71): whitens the paper and lifts shadows while keeping colour, for photos of forms with stamps, highlighted pages and receipts with logos. It sits between Greyscale and B&W.
- Select several pages at once (#65): Shift-click for a range, ⌘/Ctrl-click for one more, ⌘A / Ctrl+A for all, or **Select** on a phone. Rotate, straighten, scale, filter, move, duplicate or remove them together, each as one undo step, and drag any of them to move them all.
- Blank pages (#68): pages that look blank (allowing for show-through, punch holes and dust) are marked **Looks blank**, and **Remove N blank pages** above the pages takes them all out in one undoable step. Nothing is removed without asking.
- Crop to the page now finds the paper in a photo and opens with the corners already on it, ready to check and apply. **Auto-crop all pages** crops every photo to its paper in one undoable step, leaving pages you've already cropped alone.
- Two-sided scans: **Interleave fronts and backs** in the More menu puts a pile of fronts and a pile of backs (reversed or not) into page order in one step. Also there: **Reverse page order**, **Sort by file name** and **Sort by date taken**.
- **Auto-rotate pages** in the More menu turns upside-down and sideways pages the right way up by reading their text, in one undoable step, and says which pages it turned. Pages without enough text are left alone. Opt-in: it downloads about 6 MB the first time, from Collated's own site.
- Several pictures on one page (#76): select pages and combine them 2 or 4 per page, or as an **ID card** with both sides at real card size (85.6 × 54 mm). Each picture keeps its rotation, crop and filter; **Split** gives the pages back.
- Export only the selected pages, or split the document into several PDFs by page ranges ("1-3, 4-10") or every few pages (#66). Several files download as one ZIP, each with the same quality, OCR, password and page number options.
- Bookmarks in the exported PDF (#75): name a section at any page (**Section starts here** in the page's settings) and it becomes a bookmark that moves with its page. **Bookmark each imported file** in the export options adds one per file, under its section. Split exports give each file the bookmarks for its own pages.
- Your work survives a reload or a closed tab: the document, undo history included, is kept in this browser on this device (never uploaded, never the password), and Collated offers **Restore your last document?** next time. Start over deletes it, and **Keep work after a reload** in the More menu turns it off.
- **Take photo** on phones and tablets (#72): opens the camera and adds each shot after the last page, without leaving Collated. The system camera takes the picture, so no camera permission is asked for.
- **Black out part of the page** (#77): draw boxes over account or ID numbers, and the export removes what's under them rather than covering it. Pixels are painted over, a PDF page with a box goes in as a picture, and searchable text leaves out words under a box.
- **Watermark** in Export (#78): stamp text such as "Copy for Acme Bank only" across every page or just the selected ones, corner to corner or along the foot, in any size, colour and opacity, shown on the pages as it will print. **Add date** adds today's date. **Burn into image pages** draws it into photo and scan pages so it can't be deleted from the PDF.
- Searchable text in more languages (#79): Danish, Dutch, Finnish, French, German, Italian, Norwegian, Portuguese, Spanish and Swedish as well as English, accents included. Pick **Language of the text** under **Make text searchable**; it starts at your browser's language and is remembered. Each language downloads once (1–4 MB), from Collated's own site.
- **Insert blank page** in the More menu (#80): an empty page after the selected page, or at the end, for a blank back or a separator. It follows page setup (size, orientation, page numbers), can be turned landscape on its own, and is never marked Looks blank.
- A quiet note after a successful export says Collated is free and links to Ko-fi and GitHub Sponsors. It shows at most once a month and never again once you choose Don’t ask again. The repository has a Sponsor button too (#99).
- The Collated name at the top left of the workspace goes back to the home page (#100). Your document is saved first and offered back there; if it can't be kept on this device, Collated asks before leaving.
- Add PDFs that need a password to open, such as bank and payroll statements (#114). Collated asks for the password, unlocks the file in your browser and forgets the password; the pages stay sharp and searchable.
- Add TIFF scans, including multi-page TIFFs from fax machines and office scanners (#113). Each page of the file becomes a page, in order; black-and-white pages stay black and white, so a faxed document stays small, and "Match image" sizes each page to the paper that was scanned.
- Sign a page (#111): draw your signature with a finger, stylus or mouse, type it, or photograph one signed on paper, then place, size and turn it on any page. Signatures can be saved on your device for next time, and are never uploaded.
- Save pages as images (#117): **Save as JPG** or **PNG** in the export options turns each page, or just the selected ones, into an image for upload forms that won't take a PDF. Crops, filters, black-outs, watermarks and page numbers are all in it, at the resolution of the image quality you pick. One page downloads as an image, several as one ZIP; on a phone, Share sends them to your photos or an app.

### Changed

- The README on GitHub is shorter and leads with what Collated does, split into the basics and advanced features, with a screenshot. How it is built moved to [design_notes.md](design_notes.md), with headings and short sections (#147).
- A new look, the light table: pages lie on a softly lit dark ground (or a pale one in the light theme), the toolbar and the selected page's settings float above them, and the landing page matches. New type (Geist) and an amber accent.
- Collated now counts page views with Vercel Web Analytics: no cookies, and nothing about your pictures or documents. The privacy page says exactly what is recorded (#102).
- Collated now counts how many PDFs are exported, as an anonymous daily total with nothing about you or your files. The privacy notice has the details.
- Page views are now also counted as daily totals on mattblack.space, alongside exports, with no cookies or identifiers; the privacy page says what is kept.
- The home page asks for support with a small Support button in the corner, which steps aside when the footer is in view, instead of a link in the header.
- High, Balanced and Small now shrink the pictures inside PDF pages too, so a heavy scanned PDF gets smaller (#115). Text in PDF pages, including a scanner app's invisible text layer, stays sharp and searchable, and the size estimate counts the savings.

### Fixed

- The header is the same height on the home page, the docs, the task pages and while you work, and the name at its left is the same size and weight on every one: it no longer comes up wider and bolder on some pages while the font loads (#145).

[Unreleased]: https://github.com/mtblck/collated/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/mtblck/collated/releases/tag/v1.0.0
