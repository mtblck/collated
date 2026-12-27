---
public: true
order: 90
---

# Privacy notice

_Last updated 10 December 2026._

Collated is a free, open-source tool. It is built so that your documents never leave your device, and this notice explains exactly what that means.

## What we count, and why

We count visits and which of Collated's features are used, so we know whether people use it and which features to work on next. That is all we want to know, and none of it touches your files.

- **Counted:** with peepless, daily totals of page views and visits: the kind of page, the kind of site a visit came from (such as a search engine), the country, and which features are used, such as saving a PDF or blacking something out. Vercel Web Analytics also records each page view with the page, the referring site, the browser and device type, and the city, without cookies.
- **Never counted or sent:** your files, their names, the words in them, your title, your settings, or anything you type.
- **How:** Vercel Web Analytics and peepless, an open-source counter. The details are under [What the hosting sees](#what-the-hosting-sees), and [Check it yourself](guide/check-it-yourself.md) shows how to see every request in your own browser. In Collated, **What this page has sent** (in the **More** menu) counts them as you work.

## Your documents

The files you add, the pages you arrange, the answers you type into a PDF's form and the PDFs you export are processed only in your web browser. They are never uploaded, and nobody, including the author, can see them. While the page is open they're kept in its memory, including pages you removed, so Undo can bring them back. So that a reload or a closed tab doesn't lose your work, a copy is also kept on your device (see below) until you start over, discard it or turn that off. **Start over** (in the toolbar's **More** menu) clears all of it, the copy on your device included, straight away. A PDF you saved stays where you saved it.

Checking a PDF's digital signatures happens in your browser too. Nothing about the signature or its ID is sent anywhere, not even to ask the ID's issuer whether it is still trusted. A digital ID you sign with (and its password) is used only in the open tab: it is never saved, on your device or anywhere else, and never sent. Start over, Remove ID or closing the tab forgets it.

Comparing two PDFs happens in your browser as well: both files' words, or their pages drawn as pictures, are compared on your device, and nothing about them is sent or saved. A marked-up copy is made on your device too, and saved only where you save it.

## The camera

**Take photo** hands over to your phone's own camera app, so Collated never has camera access for it. **Scan pages** asks your browser for the camera, and only when you choose it. While the scanner is open, Collated looks at the picture several times a second to find the page's edges, in your browser; the pages you take become part of your document like any other file. Nothing from the camera is uploaded, recorded or kept apart from those pages. The camera stops when you close the scanner or switch away from the page. Whether **Auto** is on is remembered as `collated:scan-auto`. You can withdraw camera access in your browser's site settings at any time.

## What is stored on your device

- **Your settings** (page setup, image dpi for Match image, export quality and size limit, the searchable-text choice and its language, the page-number, file-bookmark and PDF/A choices, and how a watermark looks) are saved in your browser's local storage under `collated:settings`, so they're there next time. Your title, author, subject and keywords, your header, footer and Bates numbers, your watermark's text and your password are never saved there.
- **Your current document,** so you can pick up where you left off after a reload or a closed tab: the files you added (each stored once), their small previews, the page order and settings, the section names, the title, author, subject and keywords, and the undo history. A PDF you opened with its password is kept as an unlocked copy, so restoring it doesn't ask again; the password itself is never kept. It's kept in your browser's IndexedDB (a database called `collated-work`) on this device only, and next time you open Collated it asks **Restore your last document?** The password is never stored. **Start over** or turning off **Keep work after a reload** (in the **More** menu) deletes it straight away. **Discard** on that question deletes it once its notice goes (about ten seconds, longer while you point at it or it has focus, and at once if you leave the page), so its **Undo** can bring the question back; with that setting off (remembered as `collated:keep-work`) nothing about your document is stored. If a document is too large for the space your browser allows, Collated tells you and keeps nothing of it.
- **Your light or dark theme choice** (`mb-theme`).
- **Whether this visit has been counted as a person** (`peepless:human:collated`), in the tab's session storage, which your browser clears when you close the tab.
- **That this device asked not to be counted** (`peepless:ignore`), only if you open Collated with `?mb-ignore` at the end of its address; `?mb-ignore=off` removes it.
- **When Collated last asked for support** (`collated:support-prompt`): the date it last showed the note after an export, or `off` once you choose **Don’t ask again** or follow one of its links. Nothing about the export itself.
- **Signatures you save,** only if you tick **Save on this device for next time** when you make one (it starts unticked): the picture of the signature (a small transparent image) and when you saved it, in your browser's IndexedDB (a database called `collated-signatures`), on this device only and never uploaded. The 12 most recent are kept. Delete one under **Saved** when you sign a page; clearing this site's data in your browser deletes them all. **Start over** and **Keep work after a reload** don't touch them, since they aren't part of a document. A signature, stamp, picture or comment you put on a page is part of that document, and is kept with it as described above; a picture is kept as its pixels only, without the file's name or details.
- **Collated itself,** so it opens and works without a connection: its code, fonts and help pages, and once you've used them the HEIC and TIFF decoders and the text-recognition engine, are kept in your browser's Cache Storage. They contain nothing about your documents. Files you share to Collated from another app, or choose or drop on one of its tool pages (such as JPG to PDF), wait there too, for the moment it takes the app to open, and are then deleted. If the app never opens (you close the tab first), they are deleted the next time it does, once they are ten minutes old, and Start over deletes any still waiting.
- **Text-recognition data:** if you use searchable text or save as text (TXT), Word or Excel, the recognition data for each language you've used (1–8 MB once unpacked) is cached in your browser's IndexedDB so it doesn't download again; so is the orientation data (about 11 MB unpacked) if you use **Auto-rotate pages**. Neither contains anything about your documents.

You can clear all of this in your browser's site settings. There are no cookies.

## What the hosting sees

Collated is a set of static files served by Vercel, at collatedpdf.com. Like any website, the host receives standard request information when your browser fetches those files: your IP address, your browser's user agent, the time, and which file was requested (for example, the text-recognition data when you first use searchable text or save as text). This is used for running and securing the service, not for tracking you.

Collated counts page views with [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy), so we know how many people use it. It sets no cookies and stores nothing in your browser; Vercel records the time, the page (with any query string stripped of anything identifying), the referring site, your country, region and city, your browser, operating system and their versions, and your device type, and recognises a repeat visit within a day only through a hash it discards. It never sees your pictures, documents or anything you type. See [Vercel's privacy policy](https://vercel.com/legal/privacy-policy).

Collated also keeps daily totals of visits and of a few things done in it, on mattblack.space, the site of Collated's maker, through [peepless](https://github.com/mtblck/peepless), an open-source counter. The page sends each count to its own site, which passes it on; there it is added to that day's total, and nothing else is kept:

- **Page views,** with the kind of page (the app, the All tools page, a task page like JPG to PDF, the guide, or this notice and the terms; for a task page, which one), never the rest of its address or its query.
- **Visits:** when you arrive from another site, that site's name (for example google.com), which is turned into a kind of place (a search engine, LinkedIn, another site) and then forgotten, and your country, from the header Vercel adds to every request (never from your IP address). A visit counts as a person once you tap, click, press a key or turn the scroll wheel, or after 10 seconds with the page on screen; to count that once across the pages of one visit, this tab remembers it (see below).
- **What was done,** as a name and nothing more: pages added (once a page load, and whether by the scan camera or sent from another app), a PDF saved, pages saved or shared as images, and whether the saved file was searchable, a booklet or poster, signed, filled in, stamped or given a picture, or had something blacked out; and following a link to Ko-fi.

None of it holds anything about you, your files, their names, your title or your settings. Automated browsers send nothing, to either counter. To stop both counting this device, open Collated once with `?mb-ignore` at the end of its address (collatedpdf.com/?mb-ignore); `?mb-ignore=off` counts it again.

## Links out

**Support Collated** goes to Ko-fi, **GitHub Sponsors** to GitHub Sponsors and **Source code** to GitHub. Those sites have their own privacy policies and only see you if you follow the link. The **Support** button in the corner of the home page is part of Collated itself and loads nothing from Ko-fi; if you follow it, Ko-fi is told you came from collatedpdf.com, but not which page.

## Contact

Questions about privacy: [open an issue on GitHub](https://github.com/mtblck/collated/issues). Collated is made by Matt Black.
