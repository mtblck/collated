/**
 * The task pages (#120): one static page per thing people search for
 * ("jpg to pdf", "sign pdf"), each with a short how-to, built by
 * docs-site.ts. They all open the same app, at `?task=<slug>`, which tailors
 * the landing view's drop target and, once files are in, readies what the
 * task needs (`ready`). Plain data, so the build, the app and the tests
 * share one copy. Every claim here must stay true to the app.
 */
const BASE = '/'

export type TaskReady =
  /** Scan pages is the first button, where the phone allows it. */
  | 'scan'
  /** The first page's Fill and sign button is brought into view and focused. */
  | 'sign'
  /** The first page's Add text or ticks button, where Field adds a fillable field (#219). */
  | 'field'
  /** Image quality goes to Small, which shrinks pictures in PDF pages too. */
  | 'small'
  /** The first page's Black out button, like sign (#186). */
  | 'redact'
  /** Make text searchable goes on. */
  | 'ocr'
  /** PDF/A goes on. */
  | 'pdfa'
  /** Export saves JPGs. */
  | 'images'
  /** Export saves PNGs (#202). */
  | 'png'
  /** Export saves a Word document. */
  | 'docx'
  /** Export saves an Excel workbook. */
  | 'xlsx'
  /** Export splits by page ranges. */
  | 'split'
  /** Export prints a booklet. */
  | 'booklet'
  /** The check for hidden text opens on the pages just added (#209). */
  | 'check'
  /** The report on what the files carry besides what shows opens (#210). */
  | 'hidden'
  /** The check of the PDFs' digital signatures opens (#220). */
  | 'signatures'
  /** The export is a PDF, and a notice points to Sign with a digital ID (#220). */
  | 'certify'
  /** The first page with a form is selected and its Fill in the form button focused (#216). */
  | 'form'
  /** Compare two PDFs opens on the files just added (#217). */
  | 'compare'

/** A question and its answer, as a task page shows it. */
export interface Question {
  question: string
  answer: string
}

/** The kinds of job on the All tools page (#203), in its order. */
export const TOOL_GROUPS = [
  { id: 'convert', label: 'Convert' },
  { id: 'organise', label: 'Organise pages' },
  { id: 'scan', label: 'Scan' },
  { id: 'sign', label: 'Sign and fill' },
  { id: 'protect', label: 'Protect and share safely' },
  { id: 'print', label: 'Print and archive' },
] as const

export type ToolGroup = (typeof TOOL_GROUPS)[number]['id']

export interface Task {
  slug: string
  /** Where the All tools page (#203) lists it. */
  group: ToolGroup
  /** One short line under its name on the All tools page. */
  summary: string
  /** Other words people search the All tools page with, such as "shrink" for Compress. */
  keywords?: string
  /** The page's h1. */
  heading: string
  /** `<title>`, before " · Collated". */
  title: string
  /** Meta description: what a search result shows. */
  description: string
  /** The paragraph under the heading. */
  lead: string
  /** The button that opens the app. */
  action: string
  /** How to, in order. */
  steps: readonly string[]
  /** Good to know, as a short list. */
  notes: readonly string[]
  /** The guide page that says more, under docs/guide/. */
  guide: { slug: string; label: string }
  /** The app's drop target while this task is open. */
  drop: string
  ready?: TaskReady
  /**
   * This task's own questions (#197), shown before the ones every task page
   * asks (`QUESTIONS`) and given to search engines as an FAQ. Answers must stay
   * true to the app.
   */
  questions: readonly Question[]
  /** Slugs of the tasks linked under More tools, most related first. */
  related: readonly string[]
}

export const TASKS: readonly Task[] = [
  {
    slug: 'jpg-to-pdf',
    group: 'convert',
    summary: 'Turn photos and images into one PDF.',
    heading: 'JPG to PDF',
    title: 'JPG to PDF: turn photos and images into one PDF',
    description:
      'Turn JPG, PNG and other images into one PDF in your browser. Put them in order, pick the paper size and save. Nothing is uploaded, no account, free.',
    lead: 'Turn photos, screenshots and scanned images into a single PDF, in the order you want, without uploading them anywhere.',
    action: 'Choose images',
    steps: [
      'Choose your images, or drop them on the page. Add as many as you like, all at once.',
      'Drag the pages into order. Rotate, crop or straighten any of them.',
      'Pick the paper size and margins in Page setup, or keep each page the size of its image.',
      'Choose Export. The PDF is saved where your browser saves downloads.',
    ],
    notes: [
      'JPEGs go into the PDF as they are, so they don’t lose quality.',
      'PNG, WebP, AVIF, GIF, BMP, TIFF and iPhone HEIC photos work too.',
      'Phone photos come in the right way up.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your images here',
    questions: [
      {
        question: 'Which pictures can I use?',
        answer:
          'JPG, PNG, WebP, AVIF, GIF, BMP, TIFF and iPhone HEIC photos. PDFs can go in alongside them.',
      },
      {
        question: 'Do my photos lose quality?',
        answer:
          'Not at Original image quality: a JPEG you don’t crop, filter or mark goes into the PDF as it is. A page you change is drawn again, and a smaller image quality shrinks it.',
      },
    ],
    related: ['png-to-pdf', 'heic-to-pdf', 'merge-pdf'],
  },
  {
    slug: 'merge-pdf',
    group: 'organise',
    summary: 'Combine PDFs and images into one PDF.',
    keywords: 'combine join',
    heading: 'Merge PDF files',
    title: 'Merge PDF files into one, in your browser',
    description:
      'Combine several PDFs, and images, into one PDF. Reorder, rotate or remove pages before you save. Runs in your browser: your files are never uploaded.',
    lead: 'Combine several PDFs into one file. Every page comes in on its own, so you can put them in any order and leave out the ones you don’t need.',
    action: 'Choose PDFs',
    steps: [
      'Choose the PDFs to merge, or drop them on the page.',
      'Drag pages into order, across files. Select several to move, turn or remove them together.',
      'Add photos or scans in between if you need to: they become pages too.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'Pages from a PDF stay as sharp as the original: their text stays text.',
      'Password-protected PDFs ask for their password once, and the merged file doesn’t need it.',
      'Bookmarks can mark where each file starts.',
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the PDFs to merge here',
    questions: [
      {
        question: 'Can I merge PDFs with photos or scans?',
        answer:
          'Yes. Photos and scans become pages too, and you can put them anywhere among the PDF’s pages.',
      },
      {
        question: 'Do the pages lose quality?',
        answer:
          'Not at Original image quality: pages from a PDF stay as sharp as the original, and their text stays text. A smaller image quality compresses the pictures inside them.',
      },
      {
        question: 'What about a PDF with a password?',
        answer: 'Collated asks for its password once. The merged PDF doesn’t need it.',
      },
    ],
    related: ['split-pdf', 'compress-pdf', 'pdf-booklet'],
  },
  {
    slug: 'scan-to-pdf',
    group: 'scan',
    summary: 'Scan pages with your phone’s camera.',
    heading: 'Scan to PDF',
    title: 'Scan documents to PDF with your phone',
    description:
      'Scan a stack of paper to one PDF with your phone’s camera. Pages are found, cropped and taken by themselves. Free, in your browser, nothing uploaded.',
    lead: 'Use your phone’s camera to scan letters, forms and receipts into one PDF. Collated finds the paper, crops it and takes each page when you hold still.',
    action: 'Start scanning',
    steps: [
      'On your phone, choose Scan pages and allow the camera when your browser asks.',
      'Hold the phone over a page. Once its outline holds still, the page is taken by itself.',
      'Turn to the next page, and the next. Choose Done when you’re finished.',
      'Check the pages, fix any crop, and choose Export.',
    ],
    notes: [
      'The Enhance and B&W filters make photographed pages look scanned.',
      'Make text searchable reads the text on this device, so you can search and copy it.',
      'No camera to hand? Take photo, or choose pictures you already took.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Scan pages, or drop photos of them here',
    ready: 'scan',
    questions: [
      {
        question: 'Do I need a scanner app?',
        answer:
          'No. Collated uses your phone’s camera in the browser, and asks for it only when you choose Scan pages.',
      },
      {
        question: 'Can I search the text of my scans?',
        answer:
          'Yes. Turn on Make text searchable, and the text is read on this device, so you can search and copy it.',
      },
    ],
    related: ['ocr-pdf', 'tiff-to-pdf', 'jpg-to-pdf'],
  },
  {
    slug: 'sign-pdf',
    group: 'sign',
    summary: 'Sign, fill in and tick boxes on a page.',
    heading: 'Sign a PDF',
    title: 'Sign a PDF and fill in forms, free and private',
    description:
      'Sign a PDF with your finger, mouse or a photo of your signature, and type text, dates and ticks onto forms. In your browser: nothing is uploaded.',
    lead: 'Put your signature on a lease, a letter or a form, and fill in the parts that have nowhere to type, then save it as a PDF again.',
    action: 'Choose a PDF to sign',
    steps: [
      'Choose the PDF, or a photo of the page.',
      'Select the page to sign, and choose Sign this page in the panel.',
      'Draw your signature, type your name, or take a photo of it on paper. Drag it into place.',
      'Add text, today’s date or ticks if the form needs them, then choose Export.',
    ],
    notes: [
      'Your signature can be kept on this device for next time, and never leaves it.',
      'Text you add is real text in the PDF, sharp at any size.',
      'This is a picture of your signature, like signing a printout, not a certificate-based digital signature.',
    ],
    guide: { slug: 'signing', label: 'Filling in and signing a page' },
    drop: 'Drop the PDF to sign here',
    ready: 'sign',
    questions: [
      {
        question: 'Is this a digital signature?',
        answer:
          'No. It’s a picture of your signature, like signing a printout, not a certificate-based digital signature.',
      },
      {
        question: 'Is my signature kept?',
        answer:
          'Only on this device, and it’s never sent anywhere. Tick Save on this device for next time to keep it for your next document. A signature on a page is kept with that document while Keep work after a reload is on.',
      },
      {
        question: 'Can I stamp a page or add a logo?',
        answer:
          'Yes. In the same editor, Stamp adds Approved, Draft, Paid, Copy, Confidential or your own words in a frame, with the date if you like, and Picture puts any picture from your device on the page.',
      },
    ],
    related: ['fill-pdf-form', 'check-pdf-signature', 'redact-pdf'],
  },
  {
    slug: 'compress-pdf',
    group: 'convert',
    summary: 'Make a heavy PDF small enough to send.',
    keywords: 'shrink smaller reduce size email',
    heading: 'Compress a PDF',
    title: 'Compress a PDF: make scanned PDFs smaller',
    description:
      'Make a heavy PDF small enough to email or upload. Pictures inside its pages are compressed while text stays sharp. In your browser, nothing uploaded.',
    lead: 'Make a large PDF small enough for email or an upload form. The pictures inside its pages, such as scans, are compressed; its text stays sharp and searchable.',
    action: 'Choose a PDF to compress',
    steps: [
      'Choose the PDF, or drop it on the page. Image quality is set to Small.',
      'For a hard limit, open Export and give a size under Keep the file under.',
      'Choose Export. The message says how big the new file is.',
    ],
    notes: [
      'Small is 150 dpi: right for email and screens. Balanced and High keep more detail.',
      'A picture is only replaced when that makes it smaller.',
      'Black-and-white scans are usually small already, and stay as they are.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to compress here',
    ready: 'small',
    questions: [
      {
        question: 'How small will it get?',
        answer:
          'That depends on the pictures inside. Small is 150 dpi, right for email and screens. To aim for a size, give it under Keep the file under in Export: Collated tries smaller steps, and says so if it can’t get under.',
      },
      {
        question: 'Will the text get blurry?',
        answer:
          'Text in a PDF’s own pages stays sharp and searchable: only pictures are compressed, and only when that makes them smaller. Words in scans and photos are part of the picture, so they soften as it shrinks.',
      },
    ],
    related: ['merge-pdf', 'pdf-to-jpg', 'split-pdf'],
  },
  {
    slug: 'heic-to-pdf',
    group: 'convert',
    summary: 'Turn iPhone HEIC photos into a PDF.',
    heading: 'HEIC to PDF',
    title: 'HEIC to PDF: convert iPhone photos to PDF',
    description:
      'Convert iPhone HEIC photos to one PDF in any browser, on Windows, Android or Mac. Put them in order and save. Nothing is uploaded, no account, free.',
    lead: 'iPhones save photos as HEIC, which many forms and computers won’t take. Turn them into one PDF in any browser, not only Safari.',
    action: 'Choose photos',
    steps: [
      'Choose your HEIC photos, or drop them on the page. JPEGs and PDFs can go in alongside.',
      'Put them in order, and crop each one to the paper if it’s a photo of a document.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'Photos come in the right way up.',
      'Need pictures instead? Export can save each page as a JPG.',
      'The HEIC decoder runs in your browser, so the photos never leave this device.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your HEIC photos here',
    questions: [
      {
        question: 'Does it work on Windows and Android?',
        answer:
          'Yes, in any current browser. The HEIC decoder runs in the browser, so you don’t need Safari or a Mac.',
      },
      {
        question: 'Can I get JPGs instead of a PDF?',
        answer: 'Yes. Export can save each page as a JPG.',
      },
    ],
    related: ['jpg-to-pdf', 'avif-to-pdf', 'compress-pdf'],
  },
  {
    slug: 'pdf-to-jpg',
    group: 'convert',
    summary: 'Save each PDF page as a JPG.',
    keywords: 'zip images photos',
    heading: 'PDF to JPG',
    title: 'PDF to JPG: save PDF pages as images',
    description:
      'Turn each page of a PDF into a JPG or PNG image, for forms that won’t take a PDF. Pick the pages and save. In your browser: nothing is uploaded.',
    lead: 'Save the pages of a PDF as pictures, for an upload form or an app that won’t take a PDF. Each image is the page exactly as the PDF shows it.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to save JPGs.',
      'Remove the pages you don’t need, or select just the ones you want and choose Selected pages in Export.',
      'Choose PNG instead if the pages are mostly text: it keeps every letter sharp, but the files are larger.',
      'Choose Export. One page saves as a JPG; several come together in one ZIP.',
    ],
    notes: [
      'Images are drawn at up to 300 dpi, set by the image quality in Export.',
      'On a phone, Share… can put them straight into your photos or another app.',
      'Photos, scans and other PDFs can go in too, and come out as matching images.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to turn into images here',
    ready: 'images',
    questions: [
      {
        question: 'Should I choose JPG or PNG?',
        answer:
          'JPG for photos and scans: the files are smaller. PNG for pages that are mostly text: every letter stays sharp, but the files are larger.',
      },
      {
        question: 'How sharp are the images?',
        answer: 'Up to 300 dpi, set by the image quality in Export.',
      },
    ],
    related: ['pdf-to-png', 'split-pdf', 'jpg-to-pdf'],
  },
  {
    slug: 'split-pdf',
    group: 'organise',
    summary: 'Split a PDF by page ranges or every few pages.',
    keywords: 'zip separate',
    heading: 'Split a PDF',
    title: 'Split a PDF into several files, or pull out pages',
    description:
      'Split a PDF by page ranges or every few pages, or save just the pages you pick as a new PDF. Free, in your browser, and nothing is uploaded.',
    lead: 'Break a long PDF into smaller files, or take out the few pages you need, without uploading it anywhere.',
    action: 'Choose a PDF to split',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to split by page ranges.',
      'In Export, type the ranges you want, like 1-3, 4-10, 11-. The line under them says which files you’ll get.',
      'Or choose Split every few pages for a new file every so many pages.',
      'Choose Export. Several files come together in one ZIP.',
    ],
    notes: [
      'For a few pages as one PDF, select them and choose Selected pages instead.',
      'Ranges can overlap and come in any order: 11- runs to the last page.',
      'Pages from a PDF stay as sharp as the original: their text stays text.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to split here',
    ready: 'split',
    questions: [
      {
        question: 'Can I save just a few pages?',
        answer: 'Yes. Select them and choose Selected pages in Export to save them as one PDF.',
      },
      {
        question: 'How do the files come out?',
        answer: 'One file saves as a PDF. Several come together in one ZIP.',
      },
    ],
    related: ['merge-pdf', 'pdf-to-jpg', 'pdf-booklet'],
  },
  {
    slug: 'redact-pdf',
    group: 'protect',
    summary: 'Black out private details for good.',
    heading: 'Black out (redact) a PDF',
    title: 'Redact a PDF: black out text so it’s really gone',
    description:
      'Black out account numbers and other private details in a PDF or a scan. What’s under each box is removed, not just covered. Nothing is uploaded.',
    lead: 'Hide an account number, an ID number or an address before you send a document. Collated removes what’s under each box, so it can’t be copied out from underneath.',
    action: 'Choose a PDF to black out',
    steps: [
      'Choose the PDF, or a photo or scan of the page.',
      'Select the page and choose Black out part of the page… in the panel.',
      'Drag a box over each thing to hide. Pinch to zoom in on small print. Choose Apply.',
      'Do the same on any other page that needs it, then choose Export.',
    ],
    notes: [
      'On a PDF page with a box, the page goes in as a picture, so none of its text can be copied. Turn on Make text searchable to keep the rest searchable.',
      'Only what’s under a box is removed. A number that appears again elsewhere needs its own box.',
      'The file you started from isn’t changed.',
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the PDF to black out here',
    ready: 'redact',
    questions: [
      {
        question: 'Can someone copy the text from under a box?',
        answer:
          'No. What’s under each box is removed, not covered: a PDF page with a box goes in as a picture, and Make text searchable leaves out the words under the boxes.',
      },
      {
        question: 'Is my original file changed?',
        answer: 'No. The file you started from isn’t changed: you save a new one.',
      },
    ],
    related: ['redaction-check', 'watermark-pdf', 'password-protect-pdf'],
  },
  {
    slug: 'redaction-check',
    group: 'protect',
    summary: 'Find text still hidden under black boxes.',
    heading: 'Check a redacted PDF for hidden text',
    title: 'Redaction checker: find text still hidden in a PDF',
    description:
      'Check a PDF for text under black boxes, in the page’s colour, or marked to redact but never removed, then black it out for good. Nothing is uploaded.',
    lead: 'A black box drawn over text in a PDF often leaves the text underneath, where anyone can copy it out. Collated finds text like that, page by page, and blacks it out for good.',
    action: 'Choose a PDF to check',
    steps: [
      'Choose the PDF. The check starts as soon as its pages are in.',
      'Read what it found on each page: text under a box, text that can’t be seen, or text marked to black out that was never removed.',
      'Choose Black out what was found to put a box over each place.',
      'Choose Export to save a copy where that text is gone.',
    ],
    notes: [
      'The check draws each page as it shows and looks for every word the PDF holds; a word that doesn’t show is reported. Nothing is sent.',
      'A page with a black-out box goes into your PDF as a picture, so none of its text can be copied. Turn on Make text searchable to keep the rest searchable.',
      'You can run the check again any time from the More menu: Check for hidden text.',
      'Photos and scans hold only what you can see, so only PDF pages are checked. The file you started from isn’t changed.',
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the PDF to check here',
    ready: 'check',
    questions: [
      {
        question: 'Why is text still there under a black box?',
        answer:
          'Many editors draw the box on top of the page and leave the words in the file underneath. The page looks redacted, but the text can still be selected, copied or searched.',
      },
      {
        question: 'Is my PDF uploaded to be checked?',
        answer:
          'No. The check runs in your browser on your device. Neither the file nor what it finds is sent anywhere.',
      },
      {
        question: 'Does it find everything?',
        answer:
          'It finds text the PDF holds that doesn’t show on the page: under a box, in the page’s own colour, cut off or marked to black out. It can’t see inside pictures, so a box drawn over a scan may leave the whole scan underneath, and it can’t see text placed outside the page’s edges. To be sure, black out what matters with Collated, which removes what’s under each box.',
      },
    ],
    related: ['redact-pdf', 'remove-pdf-metadata', 'password-protect-pdf'],
  },
  {
    slug: 'ocr-pdf',
    group: 'scan',
    summary: 'Find and copy the words in scanned pages.',
    heading: 'Make scans searchable (OCR)',
    title: 'OCR: turn scans and photos into a searchable PDF',
    description:
      'Turn photos and scans of documents into a PDF you can search and copy text from. Read on your device, in English and 30 other languages. Nothing is uploaded.',
    lead: 'Turn photos and scans of letters, receipts and forms into a PDF whose text you can search and copy. The text is read on your device, not on a server.',
    action: 'Choose scans or photos',
    steps: [
      'Choose your scans or photos, or drop them on the page. Make text searchable is turned on.',
      'Crop each photo to the paper and turn any sideways page the right way up.',
      'In Export, pick the language the text is written in.',
      'Choose Export. Each page is read, a few seconds a page, and the text goes into the PDF invisibly, under the picture.',
    ],
    notes: [
      'The first time, it downloads the language’s recognition data, up to about 4 MB, from Collated’s own site.',
      'Pages from a PDF that already has text keep their own. A PDF of scanned pictures, with no text in it, is read like your photos.',
      'Recognised text can have mistakes, and anyone with the file can search and copy it.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop your scans or photos here',
    ready: 'ocr',
    questions: [
      {
        question: 'Which languages can it read?',
        answer:
          'English and 30 others, including Arabic, Hebrew, Persian, Russian, Chinese, Japanese and Korean. Pick the language in Export.',
      },
      {
        question: 'Is anything downloaded?',
        answer:
          'The first time, the text reader and the language’s data come from Collated’s own site, a few megabytes; Export says about how much. Your scans are never sent.',
      },
    ],
    related: ['scan-to-pdf', 'pdf-to-pdfa', 'jpg-to-pdf'],
  },
  {
    slug: 'password-protect-pdf',
    group: 'protect',
    summary: 'Add a password to open the PDF.',
    heading: 'Password-protect a PDF',
    title: 'Password-protect a PDF: lock it with a password',
    description:
      'Lock a PDF with a password, with AES-256 encryption, so only people you tell can open it. In your browser: your files and password aren’t uploaded.',
    lead: 'Lock a PDF so it opens only with a password, before you email a bank statement or a copy of your passport.',
    action: 'Choose a PDF to lock',
    steps: [
      'Choose the PDF, or the photos and scans to put in it.',
      'Open Export and type a password under Password to open. Show reveals what you typed.',
      'Choose Export locked PDF.',
      'Send the password separately, not in the same email as the file.',
    ],
    notes: [
      'The PDF is encrypted with AES-256, and opens in any PDF reader once the password is given.',
      'The password isn’t saved anywhere. If you lose it, the file can’t be opened.',
      'The file’s name and how many pages it has aren’t hidden.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to lock here',
    questions: [
      {
        question: 'How strong is the lock?',
        answer:
          'The PDF is encrypted with AES-256, and opens in any current PDF reader once the password is given.',
      },
      {
        question: 'What if I forget the password?',
        answer:
          'The file can’t be opened. The password isn’t saved anywhere, so nobody can recover it.',
      },
    ],
    related: ['unlock-pdf', 'redact-pdf', 'watermark-pdf'],
  },
  {
    slug: 'watermark-pdf',
    group: 'protect',
    summary: 'Stamp who a copy is for across each page.',
    heading: 'Watermark a PDF',
    title: 'Watermark a PDF or a copy of your ID',
    description:
      'Stamp text such as “Copy for Acme Bank only” across a PDF, an ID or a bill, so the copy can’t be reused. Free, in your browser, nothing uploaded.',
    lead: 'Stamp who a copy is for across your passport, a bill or a payslip, so it can’t be passed off for something else.',
    action: 'Choose a PDF or photos',
    steps: [
      'Choose the PDF, or photos of the document.',
      'Open Export and type the watermark, like Copy for Acme Bank only. Add date puts today’s date after it.',
      'Choose where it goes, its size, colour and opacity. The pages show it as it will print.',
      'Choose Export.',
    ],
    notes: [
      'Burn into image pages draws it into photos and scans, so there’s no clean copy underneath.',
      'It can go on every page, or only the pages you select.',
      'Its font covers most Latin letters, such as é, ß and å. Others, such as Ł or Cyrillic, can only be burned into image pages.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF or photos to watermark here',
    questions: [
      {
        question: 'Can it go on only some pages?',
        answer: 'Yes. It can go on every page, or only on the pages you select.',
      },
      {
        question: 'Can the watermark be cut out of a photo?',
        answer:
          'Not if you turn on Burn into image pages: it’s drawn into photos and scans, so there’s no clean copy underneath.',
      },
    ],
    related: ['redact-pdf', 'password-protect-pdf', 'sign-pdf'],
  },
  {
    slug: 'pdf-booklet',
    group: 'print',
    summary: 'Print pages folded into a booklet.',
    heading: 'Print a PDF as a booklet',
    title: 'Print a PDF as a booklet you fold and staple',
    description:
      'Put a PDF’s pages in booklet order, two to a side, ready to print double-sided, fold and staple. Posters too. In your browser: nothing is uploaded.',
    lead: 'Turn a PDF into a booklet: pages two to a side, in the order that comes out right when you print both sides, fold the sheets and staple them.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to print a booklet.',
      'In Export, under Print as, pick the Paper you’ll print on.',
      'Choose Export, and print the PDF on both sides, flipping on the short edge.',
      'Stack the sheets, fold them in half and staple along the fold.',
    ],
    notes: [
      'Blank pages are added at the end to make a multiple of four.',
      'Each page is shrunk to fit half a sheet: A4 pages on A4 paper come out A5.',
      'Poster, under Print as, enlarges a page across several sheets instead.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to print as a booklet here',
    ready: 'booklet',
    questions: [
      {
        question: 'How do I print it?',
        answer:
          'Print the PDF on both sides, flipping on the short edge. Then stack the sheets, fold them and staple along the fold.',
      },
      {
        question: 'What if the pages don’t fill the booklet?',
        answer: 'Blank pages are added at the end to make a multiple of four.',
      },
    ],
    related: ['merge-pdf', 'split-pdf', 'compress-pdf'],
  },
  {
    slug: 'pdf-to-pdfa',
    group: 'print',
    summary: 'Save a PDF/A copy to keep for years.',
    heading: 'Convert to PDF/A',
    title: 'Convert to PDF/A for archiving and court filing',
    description:
      'Save PDFs, scans and photos as PDF/A, the archive format courts and records offices ask for. Free, in your browser, and nothing is uploaded.',
    lead: 'Save documents as PDF/A, the kind of PDF that courts, governments and records offices ask for. It opens and prints the same in any reader, for decades.',
    action: 'Choose files',
    steps: [
      'Choose the PDFs, scans or photos, or drop them on the page. PDF/A is turned on.',
      'In Export, turn on Make text searchable to keep the words searchable.',
      'Choose Export PDF/A.',
    ],
    notes: [
      'It makes PDF/A-2b, which most archives and courts accept.',
      'Pages from PDFs you add become pictures of themselves, drawn at about 300 dpi.',
      'A PDF/A file can’t have a password, because an archive must open without one.',
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the files to convert here',
    ready: 'pdfa',
    questions: [
      {
        question: 'Which kind of PDF/A does it make?',
        answer:
          'PDF/A-2b, which most archives, courts and records offices accept. Check first if yours asks for another kind, such as PDF/A-1b.',
      },
      {
        question: 'Can a PDF/A have a password?',
        answer: 'No. An archive must open without one, so PDF/A files are never locked.',
      },
    ],
    related: ['ocr-pdf', 'merge-pdf', 'compress-pdf'],
  },
  {
    slug: 'rotate-pdf',
    group: 'organise',
    summary: 'Turn sideways pages the right way up.',
    heading: 'Rotate a PDF',
    title: 'Rotate PDF pages and save them the right way up',
    description:
      'Turn sideways or upside-down PDF pages and scans the right way up, one page or all of them, and save the PDF. In your browser: nothing is uploaded.',
    lead: 'Turn sideways and upside-down pages the right way up, one at a time or all together, and save the PDF so they stay that way.',
    action: 'Choose a PDF to rotate',
    steps: [
      'Choose the PDF, or drop it on the page.',
      'Select a page and choose Left or Right under Rotate in its panel. Select several first to turn them together.',
      'Or, in the More menu, choose Rotate all pages, or Auto-rotate pages to turn the ones that are wrong by reading their text.',
      'Choose Export to save the PDF.',
    ],
    notes: [
      'Pages from a PDF keep their text as text when they’re turned.',
      'Straighten tilts a crooked scan by up to 45°, and Auto-straighten finds the angle for you.',
      'Every turn is one step for Undo.',
    ],
    questions: [
      {
        question: 'Can it turn only the pages that are wrong?',
        answer:
          'Yes. Auto-rotate pages, in the More menu, reads each page’s text and turns the upside-down and sideways ones. Pages with too little text, like photos, are left for you to turn.',
      },
      {
        question: 'Is anything downloaded for Auto-rotate?',
        answer:
          'The first time, about 6 MB of text-reading data comes from Collated’s own site. Your pages are never sent.',
      },
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the PDF to rotate here',
    related: ['organize-pdf', 'crop-document-photo', 'scan-double-sided'],
  },
  {
    slug: 'organize-pdf',
    group: 'organise',
    summary: 'Move, delete and add pages.',
    heading: 'Reorder and delete PDF pages',
    title: 'Reorder, delete and organise PDF pages',
    description:
      'Drag PDF pages into a new order, remove the ones you don’t need and save. Works with several PDFs and photos at once. In your browser: nothing is uploaded.',
    lead: 'Put the pages of a PDF in the right order and take out the ones you don’t need, by dragging, then save it again.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Add more PDFs or photos if they belong in it.',
      'Drag pages by their handle to reorder them, or use Move page earlier and Move page later.',
      'Select a page and choose Remove to take it out. Select several to remove them together.',
      'Choose Export to save the new PDF.',
    ],
    notes: [
      'Undo brings back a removed page, or the old order.',
      'The More menu can reverse the order, or sort by file name or date taken.',
      'With a keyboard: pick a page up with Space, move it with the arrow keys and drop it with Space.',
    ],
    questions: [
      {
        question: 'Can I select several pages at once?',
        answer:
          'Yes. On a phone or tablet, tap Select, then each page. With a mouse, Shift-click picks a run of pages and Ctrl-click (⌘ on a Mac) adds one.',
      },
      {
        question: 'Do the pages lose quality?',
        answer:
          'Not at Original image quality: pages from a PDF stay as sharp as the original, and their text stays text.',
      },
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the PDF to reorder here',
    related: ['extract-pdf-pages', 'rotate-pdf', 'add-page-numbers'],
  },
  {
    slug: 'extract-pdf-pages',
    group: 'organise',
    summary: 'Save only the pages you pick as a new PDF.',
    heading: 'Extract pages from a PDF',
    title: 'Extract pages from a PDF into a new PDF',
    description:
      'Pick the pages you need from a PDF and save just those as a new PDF, in their order. Free, in your browser, and nothing is uploaded.',
    lead: 'Take the few pages you need out of a long PDF, such as one statement from a year of them, and save them as a PDF of their own.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page.',
      'Select the pages you want: on a phone, tap Select and then each page; with a mouse, Ctrl-click (⌘ on a Mac) or Shift-click.',
      'Open Export and choose Selected pages.',
      'Choose Export. You get one PDF of just those pages, in the document’s order.',
    ],
    notes: [
      'The PDF you started from isn’t changed.',
      'To cut a PDF into several files instead, see Split a PDF.',
      'Pages from a PDF stay as sharp as the original: their text stays text.',
    ],
    questions: [
      {
        question: 'Can the pages come from different PDFs?',
        answer:
          'Yes. Add all the PDFs, select the pages you want from each, and they’re saved together in one file.',
      },
      {
        question: 'Can I change their order first?',
        answer:
          'Yes. Drag them into the order you want before you export: selected pages are saved in the document’s order.',
      },
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to take pages from here',
    related: ['split-pdf', 'organize-pdf', 'merge-pdf'],
  },
  {
    slug: 'add-page-numbers',
    group: 'organise',
    summary: 'Number the pages of a PDF.',
    heading: 'Add page numbers to a PDF',
    title: 'Add page numbers to a PDF',
    description:
      'Number the pages of a PDF at the bottom or top, starting from any number, and save. Free, in your browser, and nothing is uploaded.',
    lead: 'Number every page of a PDF, a scan or a stack of photos, so a printout can be put back in order.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or the photos and scans to put in it.',
      'Open Export and turn on Page numbers.',
      'Pick where they go: bottom centre, bottom right or top right, and the number to start from.',
      'Choose Export.',
    ],
    notes: [
      'Numbers are real text in the PDF, sharp at any size.',
      'When you split a PDF, each file can start again from the first number or carry on.',
      'Page numbers show in images too, if you save the pages as JPG or PNG.',
    ],
    questions: [
      {
        question: 'Can numbering start from a number other than 1?',
        answer: 'Yes. Set the first number in Export, and the pages count on from there.',
      },
      {
        question: 'Can I add a header, a footer or Bates numbers?',
        answer:
          'Yes. Header and footer in Export puts text at the top or bottom of every page, such as “Page {page} of {pages}”, and Bates numbers stamp each page with a prefix and a padded number, such as ABC000001, carrying on across split files.',
      },
      {
        question: 'Can I number only some pages?',
        answer:
          'Every page in the file gets a number. To number only part of a document, save those pages on their own with Selected pages.',
      },
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to number here',
    related: ['watermark-pdf', 'merge-pdf', 'pdf-booklet'],
  },
  {
    slug: 'unlock-pdf',
    group: 'protect',
    summary: 'Remove a password you know.',
    heading: 'Unlock a PDF',
    title: 'Unlock a PDF: remove its password',
    description:
      'Remove the password from a PDF you can open, so it opens without one. Type the password once, in your browser: neither it nor the file is uploaded.',
    lead: 'Save a password-protected PDF, such as a bank or payroll statement, as a copy that opens without the password. You need the password once.',
    action: 'Choose a locked PDF',
    steps: [
      'Choose the PDF, or drop it on the page.',
      'Collated asks for its password. Type it and choose Open.',
      'Choose Export. The new PDF opens without a password.',
    ],
    notes: [
      'This only works for a PDF whose password you know. It doesn’t guess or break passwords.',
      'PDFs that only stop editing or printing open without asking, and save without those limits.',
      'The password is used once, on this device, and then forgotten.',
    ],
    questions: [
      {
        question: 'Is the unlocked copy kept anywhere?',
        answer:
          'While Keep work after a reload is on, your work, including the unlocked pages, is kept on this device until you start over. The password itself is never kept.',
      },
      {
        question: 'Can I put a new password on it?',
        answer: 'Yes. Type one under Password to open in Export before you save.',
      },
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop the locked PDF here',
    related: ['password-protect-pdf', 'merge-pdf', 'compress-pdf'],
  },
  {
    slug: 'flatten-pdf',
    group: 'sign',
    summary: 'Make filled-in forms and stamps part of the page.',
    heading: 'Flatten a PDF',
    title: 'Flatten a PDF: make form answers and comments part of the page',
    description:
      'Flatten filled-in forms, stamps and comments into the page, so they can’t be changed and look the same everywhere. In your browser: nothing is uploaded.',
    lead: 'Fix filled-in form answers, stamps, signatures and highlights into the page, so they look the same in every reader and can no longer be edited.',
    action: 'Choose a PDF to flatten',
    steps: [
      'Choose the PDF, or drop it on the page.',
      'Check the pages: form answers and comments show as they will be saved.',
      'Choose Export. Every page is saved as it looks, with nothing left to edit.',
    ],
    notes: [
      'Form answers, stamps, signatures and highlights are drawn onto the page as they look.',
      'The form data behind them, comment text, attachments and scripts are left out.',
      'The page’s own text stays text, so it can still be searched and copied, except on a page with a hidden layer, which is saved as a picture of what you see.',
    ],
    questions: [
      {
        question: 'Can I still fill in the form afterwards?',
        answer:
          'No. That’s the point of flattening: the answers become part of the page. Keep the original if you might need to change them.',
      },
      {
        question: 'Can I fill in a form here first?',
        answer:
          'Yes. Select a page with a form and choose Fill in the form to type into its own fields, then export: the answers are flattened onto the page.',
      },
    ],
    guide: { slug: 'privacy-and-security', label: 'Privacy and security' },
    drop: 'Drop the PDF to flatten here',
    related: ['fill-pdf-form', 'sign-pdf', 'remove-pdf-metadata'],
  },
  {
    slug: 'fill-pdf-form',
    group: 'sign',
    summary: 'Type into a PDF form’s own fields.',
    heading: 'Fill in a PDF form',
    title: 'Fill in a PDF form online, free and private',
    description:
      'Type into a PDF form’s own fields, tick its boxes and pick from its lists, then save it. In your browser, by touch too: nothing is uploaded.',
    lead: 'Fill in an application, a lease or a tax form in its own fields, with big, easy inputs that work on a phone, then save the PDF with your answers on it.',
    action: 'Choose a PDF form',
    steps: [
      'Choose the PDF form, or drop it on the page.',
      'Choose Fill in the form in the panel. Each of the form’s fields is listed by its name.',
      'Type your answers, tick the boxes and pick from the lists, then choose Fill in.',
      'Check the pages, sign if you need to, and choose Export.',
    ],
    notes: [
      'Your answers go into the form’s own fields, set in the form’s own font, as a PDF reader would.',
      'The exported PDF has your answers drawn onto the page, so they look the same everywhere. To send it on still fillable, tick Keep the form fillable in Export.',
      'A form whose font can’t show a letter you typed says so, rather than leave it out. Put that text on the page with Fill and sign instead.',
    ],
    questions: [
      {
        question: 'Can I still change my answers?',
        answer:
          'Yes, until you export: choose Fill in the form again, or Undo. After that, only if you ticked Keep the form fillable in Export: then anyone can change them in any PDF reader.',
      },
      {
        question: 'My form has no fields. Can I still fill it in?',
        answer:
          'Yes. Choose Sign this page and type text, dates and ticks where they go, or sign it.',
      },
    ],
    guide: { slug: 'signing', label: 'Filling in and signing a page' },
    drop: 'Drop the PDF form here',
    ready: 'form',
    related: ['make-fillable-pdf', 'sign-pdf', 'flatten-pdf'],
  },
  {
    slug: 'make-fillable-pdf',
    group: 'sign',
    summary: 'Add boxes others can type into and tick.',
    heading: 'Make a fillable PDF form',
    title: 'Make a fillable PDF form, free and private',
    description:
      'Turn any PDF or scan into a form others can fill in: add text boxes, tick boxes, lists and signature boxes, by touch too. In your browser: nothing is uploaded.',
    lead: 'Turn a printed form, a scan or any PDF into one people can fill in on their computer or phone: put a box wherever an answer goes, say what it asks, and save.',
    action: 'Choose a PDF or scan',
    steps: [
      'Choose the PDF, or photos or scans of the form.',
      'Select a page and choose Add text or ticks in the panel, then Field.',
      'Drag the box to where the answer goes, and drag its corner to size it. Choose its kind and say what it asks.',
      'Add the rest of the fields the same way, then choose Export.',
    ],
    notes: [
      'Fields are real PDF form fields: Acrobat, Preview, Chrome, Firefox and Collated itself can fill them in.',
      'What a field asks is its name in the PDF, which readers show and read out to whoever fills it in.',
      'A signature box is where someone signs in their PDF reader.',
    ],
    questions: [
      {
        question: 'What kinds of field can I add?',
        answer:
          'Text boxes, on one line or several, tick boxes, lists to choose from, and signature boxes.',
      },
      {
        question: 'Can I make a form from a scan or a photo?',
        answer:
          'Yes. Add the scan or photos, straighten them if they need it, and put the fields on the pages like any other.',
      },
      {
        question: 'Does it work in a PDF/A file or a booklet?',
        answer:
          'Those can’t carry a form, so the fields are printed there as empty boxes, to fill in by hand.',
      },
    ],
    guide: { slug: 'signing', label: 'Filling in and signing a page' },
    drop: 'Drop the PDF or scan here',
    ready: 'field',
    related: ['fill-pdf-form', 'sign-pdf', 'scan-to-pdf'],
  },
  {
    slug: 'digitally-sign-pdf',
    group: 'sign',
    summary: 'Sign a PDF with your .p12 or .pfx digital ID.',
    heading: 'Digitally sign a PDF',
    title: 'Digitally sign a PDF with a certificate, privately',
    description:
      'Sign a PDF with your digital ID (.p12 or .pfx certificate) so any later change shows. In your browser: the PDF, the ID and its password are never uploaded.',
    lead: 'A digital signature seals a PDF with your ID: readers name you as its signer, and any change after signing shows. Collated signs on your device, so your ID never leaves it.',
    action: 'Choose the PDF to sign',
    steps: [
      'Choose the PDF, or the pages to make one, or drop them on the page.',
      'Open Export options and, under Sign with a digital ID, choose your .p12 or .pfx file and type its password.',
      'Add a reason and a place if you want them, then choose Export.',
    ],
    notes: [
      'Your ID and its password stay in the browser tab: never saved or sent, and the key can’t be read back out. Closing the tab, Start over or Remove ID forgets it.',
      'The signature is invisible on the page; PDF readers list it in their signature panel. To show a signature on the page too, draw or type one in Fill and sign first.',
      'A self-made ID shows only that whoever holds it signed. One issued by a trusted authority is what readers such as Acrobat show as trusted.',
      'IDs locked with older encryption (Triple DES or RC2) can’t be opened in a browser: export them again with AES.',
    ],
    questions: [
      {
        question: 'What is a digital ID?',
        answer:
          'A certificate with its private key, usually a .p12 or .pfx file with a password, issued by a company, a government or your workplace, or made yourself.',
      },
      {
        question: 'Can I lock the signed PDF with a password too?',
        answer:
          'Not yet: a PDF signed in Collated has no password. Sign it, or lock it, one or the other.',
      },
    ],
    guide: { slug: 'signing', label: 'Filling in and signing a page' },
    drop: 'Drop the PDF to sign here',
    ready: 'certify',
    related: ['check-pdf-signature', 'compare-pdf', 'sign-pdf'],
  },
  {
    slug: 'check-pdf-signature',
    group: 'sign',
    summary: 'See who signed a PDF and if it changed since.',
    heading: 'Check a PDF’s digital signature',
    title: 'Check a PDF signature: who signed and what changed',
    description:
      'See who signed a PDF with a digital ID, when, and whether the file changed since. Checked in your browser: the PDF is never uploaded.',
    lead: 'A digital signature seals a PDF: change anything it covers and the signature stops matching. See who each signature’s ID names, when it was signed, and whether the file is as it was signed.',
    action: 'Choose a signed PDF',
    steps: [
      'Choose the signed PDF, or drop it on the page.',
      'The check opens by itself and lists each signature: who its ID names, when, and whether what it signed is unchanged.',
      'Open it again any time from the More menu: Check signatures.',
    ],
    notes: [
      'A signature made with a self-made ID shows only that whoever holds that ID signed: anyone can make one in any name.',
      'Collated doesn’t look up whether the company that issued an ID is trusted; a full PDF reader such as Acrobat can.',
      'A drawn or typed signature is a picture, not a digital signature, so there is nothing to check.',
      'The PDF you export doesn’t carry the signatures: any change to a file breaks them, so keep the original.',
    ],
    questions: [
      {
        question: 'What does “more was added after” mean?',
        answer:
          'What the signature covers is unchanged, but the file grew after it was signed, as when a second person signs or a form is filled in. A full PDF reader can show what was added.',
      },
      {
        question: 'Is my PDF uploaded to check it?',
        answer:
          'No. The check runs in your browser with its own cryptography, and nothing is sent anywhere, which is also why it can’t ask an ID’s issuer whether to trust it.',
      },
    ],
    guide: { slug: 'signing', label: 'Filling in and signing a page' },
    drop: 'Drop the signed PDF here',
    ready: 'signatures',
    related: ['digitally-sign-pdf', 'sign-pdf', 'fill-pdf-form'],
  },
  {
    slug: 'compare-pdf',
    group: 'sign',
    summary: 'See what changed between two versions.',
    heading: 'Compare two PDFs',
    title: 'Compare two PDFs: see what changed in a contract',
    description:
      'See every word that changed between two versions of a lease, contract or letter, marked on both. Compared in your browser: nothing is uploaded.',
    lead: 'Got a new version of a lease or contract back? See exactly which words were taken out, put in or changed, listed page by page and marked on both versions, before you sign.',
    action: 'Choose both versions',
    steps: [
      'Choose the older and the newer PDF together, or drop both on the page.',
      'Compare two PDFs opens by itself and lists each change: what it was, and what it is now.',
      'Choose a change to see it marked on both versions’ pages, then Save marked-up copy for the newer version with each change as a comment. Open it again any time from the More menu.',
    ],
    notes: [
      'Words are compared as the PDF holds them, so a change only in layout, colour or a picture isn’t listed. Compare as Pictures to see those.',
      'Scans have no words, so their pages are compared as pictures: laid over each other, with each place that differs marked.',
      'Quotes and dashes count as the same whether they’re curly or straight; capitals don’t.',
    ],
    questions: [
      {
        question: 'Are my files uploaded to compare them?',
        answer:
          'No. Both PDFs are read and compared in your browser, and nothing is sent anywhere.',
      },
      {
        question: 'Which one is the older version?',
        answer:
          'The first PDF in your document, and the second is the newer one, unless you choose otherwise: pick each under Older version and Newer version, or use Swap older and newer.',
      },
      {
        question: 'Can I send someone the changes?',
        answer:
          'Yes. Save marked-up copy saves the newer version with each change as a PDF comment, highlighted or boxed, with what the words were, so any PDF reader lists them.',
      },
    ],
    guide: { slug: 'comparing', label: 'Comparing two PDFs' },
    drop: 'Drop both versions here',
    ready: 'compare',
    related: ['check-pdf-signature', 'digitally-sign-pdf', 'redaction-check'],
  },
  {
    slug: 'remove-pdf-metadata',
    group: 'protect',
    summary: 'Save a copy without hidden details.',
    heading: 'Remove hidden data from a PDF',
    title: 'Remove PDF metadata, hidden data and photo location',
    description:
      'Save a clean copy of a PDF or photos without the author, software, comments, attachments or the GPS location phones hide in photos. Nothing is uploaded.',
    lead: 'Files carry more than you see: who made them, with what, comments, attachments, and in phone photos, where they were taken. Save a copy with only what shows on the page.',
    action: 'Choose files to clean',
    steps: [
      'Choose the PDF or photos, or drop them on the page.',
      'A report opens showing what each file carries besides what shows, such as the author, comments or where a photo was taken, and what the new copy has instead.',
      'Check the pages: what you see is what will be saved.',
      'In Export, give the file a title under Title & filename and an author, subject or keywords under Author, subject and keywords if you want them, or leave them empty.',
      'Choose Export to save the clean copy.',
    ],
    notes: [
      'Photos lose their camera details, time and GPS location; the picture itself is unchanged.',
      'From PDFs, the original’s metadata, comment text, attachments, scripts and form data are left out.',
      'The new file names Collated as the tool that made it, with the date but not the time.',
      'You can open the report again any time from the More menu: What’s hidden in your files.',
    ],
    questions: [
      {
        question: 'What does the new file still say about itself?',
        answer:
          'Only the title, author, subject and keywords you typed in Export, if any, “Collated” as the tool that made it, and the date it was made, without the time of day.',
      },
      {
        question: 'Does anything outside the page stay?',
        answer:
          'Anything a PDF page draws outside its visible area is still there, clipped, as it was in the original. To remove something on the page itself, black it out.',
      },
    ],
    guide: { slug: 'privacy-and-security', label: 'Privacy and security' },
    drop: 'Drop the files to clean here',
    ready: 'hidden',
    related: ['redact-pdf', 'flatten-pdf', 'password-protect-pdf'],
  },
  {
    slug: 'pdf-to-word',
    group: 'convert',
    summary: 'Turn a PDF into a Word document you can edit.',
    keywords: 'docx doc edit editable',
    heading: 'PDF to Word',
    title: 'PDF to Word: turn a PDF into an editable document',
    description:
      'Turn a PDF into a Word document you can edit, with its headings, paragraphs, lists, tables and pictures. In your browser: nothing is uploaded.',
    lead: 'Save a PDF as a Word document (.docx) you can edit. Collated works out the headings, paragraphs, lists, tables and pictures from where the words sit on each page.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to save a Word document.',
      'Remove the pages you don’t need, or select just the ones you want and choose Selected pages in Export.',
      'Choose Export. The pages come as one .docx file, each PDF page starting a new page.',
    ],
    notes: [
      'Pages that are only pictures, such as scans, are read by OCR on your device first.',
      'Anything you black out is removed before the words are read.',
      'Headers and page numbers that repeat on every page are left out.',
      'It’s a best guess, as with any converter, so check the layout before you send it on.',
    ],
    questions: [
      {
        question: 'Will it look exactly like the PDF?',
        answer:
          'Close, but not exactly: Word lays the text out again. Headings, paragraphs, lists, tables and pictures come across; the exact positions and fonts may differ.',
      },
      {
        question: 'Does it work on scanned PDFs?',
        answer:
          'Yes. Pages that are only pictures are read by OCR on your device first, so their words come across as text you can edit.',
      },
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to turn into a Word document here',
    ready: 'docx',
    related: ['pdf-to-excel', 'ocr-pdf', 'pdf-to-jpg'],
  },
  {
    slug: 'pdf-to-excel',
    group: 'convert',
    summary: 'Turn the tables in a PDF into an Excel workbook.',
    keywords: 'xlsx spreadsheet table numbers csv',
    heading: 'PDF to Excel',
    title: 'PDF to Excel: turn PDF tables into a spreadsheet',
    description:
      'Turn the tables in a PDF, such as a statement or an invoice, into an Excel workbook with figures you can add up. In your browser: nothing is uploaded.',
    lead: 'Save the tables in a PDF as an Excel workbook (.xlsx), a sheet per table, with figures as numbers you can add up.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to save an Excel workbook.',
      'Remove the pages you don’t need, or select just the ones you want and choose Selected pages in Export.',
      'Choose Export. The tables come as one .xlsx file, a sheet per table.',
    ],
    notes: [
      'A table that carries on onto the next page with the same columns stays one sheet.',
      'Figures such as 1,350.50, $1,200, (45) and 12% become numbers; codes with a leading zero, plain numbers of 12 digits or more (such as account numbers) and dates stay as text.',
      'If the pages have no tables, every line becomes a row, with its columns in cells.',
      'Check the figures before you rely on them.',
    ],
    questions: [
      {
        question: 'Does it work on scanned statements?',
        answer:
          'Yes. Pages that are only pictures are read by OCR on your device first, then their tables are worked out the same way.',
      },
      {
        question: 'Can I open it in Numbers or Google Sheets?',
        answer:
          'Yes. It’s a standard .xlsx workbook, which Numbers, Google Sheets and LibreOffice open too.',
      },
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF with the tables here',
    ready: 'xlsx',
    related: ['pdf-to-word', 'ocr-pdf', 'redact-pdf'],
  },
  {
    slug: 'pdf-to-png',
    group: 'convert',
    summary: 'Save each PDF page as a PNG.',
    keywords: 'zip images',
    heading: 'PDF to PNG',
    title: 'PDF to PNG: save PDF pages as sharp images',
    description:
      'Turn each page of a PDF into a PNG image, with every letter sharp, for a form, a slide or an app that won’t take a PDF. In your browser: nothing is uploaded.',
    lead: 'Save the pages of a PDF as PNG images, which keep text and lines perfectly sharp. Each image is the page exactly as the PDF shows it.',
    action: 'Choose a PDF',
    steps: [
      'Choose the PDF, or drop it on the page. Export is set to save PNGs.',
      'Remove the pages you don’t need, or select just the ones you want and choose Selected pages in Export.',
      'Choose Export. One page saves as a PNG; several come together in one ZIP.',
    ],
    notes: [
      'Images are drawn at up to 300 dpi, set by the image quality in Export.',
      'PNG files are larger than JPG. For photos and scans, JPG is usually better.',
      'On a phone, Share… can put them straight into your photos or another app.',
    ],
    questions: [
      {
        question: 'Should I choose PNG or JPG?',
        answer:
          'PNG for pages that are mostly text or drawings: every edge stays sharp. JPG for photos and scans: the files are much smaller.',
      },
      {
        question: 'Are the images transparent?',
        answer: 'No. Each image is the whole page, with its white paper, as the PDF shows it.',
      },
    ],
    guide: { slug: 'exporting', label: 'Exporting' },
    drop: 'Drop the PDF to turn into PNGs here',
    ready: 'png',
    related: ['pdf-to-jpg', 'split-pdf', 'jpg-to-pdf'],
  },
  {
    slug: 'scan-double-sided',
    group: 'scan',
    summary: 'Put fronts and backs in the right order.',
    heading: 'Scan double-sided pages',
    title: 'Put double-sided scans in order: fronts and backs',
    description:
      'Scanned all the fronts, then all the backs? Interleave them into the right order in one step, backs reversed if needed. Free, nothing is uploaded.',
    lead: 'A scanner that does one side at a time gives you a pile of fronts and a pile of backs. Collated weaves them back together: front 1, back 1, front 2, back 2.',
    action: 'Choose the scans',
    steps: [
      'Choose the fronts, then the backs: two PDFs, two batches of photos, or one file with all the fronts first.',
      'In the More menu, choose Interleave fronts and backs…',
      'Leave Backs are in reverse order on if you turned the stack over to scan the backs. Choose Interleave.',
      'Remove any blank backs, check the order and choose Export.',
    ],
    notes: [
      'If one pile has more pages, the extra pages go at the end.',
      'Collated can flag blank pages from real scans, so you can remove them together.',
      'It’s one step, so Undo puts the pages back.',
    ],
    questions: [
      {
        question: 'Why are the backs reversed?',
        answer:
          'When you turn the stack over and scan it again, the last back comes out first. That option puts them the right way round.',
      },
      {
        question: 'Can I interleave just some of the pages?',
        answer:
          'Yes. Select two groups of pages first, and only those are woven together; the rest stay where they are.',
      },
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop the fronts and backs here',
    related: ['scan-to-pdf', 'organize-pdf', 'merge-pdf'],
  },
  {
    slug: 'crop-document-photo',
    group: 'scan',
    summary: 'Crop and straighten a photo of a page.',
    heading: 'Crop a photo of a document',
    title: 'Crop and straighten a photo of a document into a PDF',
    description:
      'Crop a phone photo of a page to the paper’s edges and straighten it, so it looks scanned. Then save it as a PDF. In your browser: nothing is uploaded.',
    lead: 'A photo of a page taken at an angle has the table around it and a skew. Drag its corners onto the paper, and Collated flattens it into a straight, scan-like page.',
    action: 'Choose photos',
    steps: [
      'Choose your photos, or drop them on the page.',
      'Select a page and choose Crop to the page… and Collated looks for the paper and puts the corners on it.',
      'Drag any corner that’s off onto the paper’s corner, and choose Apply crop.',
      'With several photos, Auto-crop all pages crops them all at once. Then choose Export.',
    ],
    notes: [
      'Pinch with two fingers to zoom in and place a corner exactly.',
      'Enhance or B&W makes the cropped page look scanned.',
      'Pages from a PDF can’t be cropped: they’re copied in as they are.',
    ],
    questions: [
      {
        question: 'What if it doesn’t find the paper?',
        answer:
          'The corners start at the corners of the whole photo, and you drag them onto the paper yourself. Nothing is cropped until you choose Apply crop.',
      },
      {
        question: 'Can I take the crop back?',
        answer: 'Yes. Remove crop puts the whole photo back, and Undo works too.',
      },
    ],
    guide: { slug: 'arranging-pages', label: 'Arranging pages' },
    drop: 'Drop your photos here',
    related: ['scan-to-pdf', 'jpg-to-pdf', 'rotate-pdf'],
  },
  {
    slug: 'png-to-pdf',
    group: 'convert',
    summary: 'Turn PNG screenshots and images into a PDF.',
    heading: 'PNG to PDF',
    title: 'PNG to PDF: turn screenshots and images into one PDF',
    description:
      'Turn PNG screenshots and images into one PDF in your browser, without losing quality. Put them in order and save. Nothing is uploaded, no account, free.',
    lead: 'Turn screenshots, diagrams and other PNG images into a single PDF, sharp as they are, without uploading them anywhere.',
    action: 'Choose PNGs',
    steps: [
      'Choose your PNG images, or drop them on the page. JPEGs, PDFs and other pictures can go in alongside.',
      'Drag the pages into order, and crop any screenshot down to the part you need.',
      'Pick the paper size in Page setup, or keep each page the size of its image.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'Most PNGs go into the PDF as they are, so text in a screenshot stays crisp.',
      'Transparent areas come out white, like the paper.',
      '16-bit and interlaced PNGs are converted once.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your PNG images here',
    questions: [
      {
        question: 'Do my screenshots lose quality?',
        answer:
          'Not at Original image quality: a PNG you don’t crop, filter or mark goes into the PDF as it is, so text in it stays sharp. A smaller image quality shrinks it.',
      },
      {
        question: 'Can I put several screenshots on one page?',
        answer:
          'Yes. Select them and, under Combine, choose 2 per page or 4 per page. Each gets an equal share of the page.',
      },
    ],
    related: ['jpg-to-pdf', 'webp-to-pdf', 'gif-to-pdf'],
  },
  {
    slug: 'tiff-to-pdf',
    group: 'convert',
    summary: 'Turn scanner and fax TIFFs into a PDF.',
    heading: 'TIFF to PDF',
    title: 'TIFF to PDF: convert multi-page scans and faxes to PDF',
    description:
      'Convert multi-page TIFF scans and faxes to one PDF in your browser. Every page comes in, in order, and black-and-white pages stay small. Nothing is uploaded.',
    lead: 'Scanners, copiers and fax machines often save TIFFs, which many people can’t open. Turn them into a PDF that anyone can, with every page in order.',
    action: 'Choose TIFFs',
    steps: [
      'Choose your TIFF files, or drop them on the page. Each page of a multi-page TIFF becomes a page.',
      'Move, rotate or remove pages, and add other scans or PDFs if you need to.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'Black-and-white pages, such as faxes, stay black and white, so the PDF stays small.',
      'With Match image in Page setup, each page comes out the size of the paper that was scanned.',
      'Up to 500 pages a file. Greyscale and colour pages are converted once.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your TIFF files here',
    questions: [
      {
        question: 'Does it read every page of a multi-page TIFF?',
        answer:
          'Yes, in order, up to 500 pages a file. That works in every browser, Safari included, which on its own shows only the first page.',
      },
      {
        question: 'Can I make the scanned text searchable?',
        answer:
          'Yes. Turn on Make text searchable in Export options, and the words on each page are read on your device and saved in the PDF.',
      },
    ],
    related: ['scan-to-pdf', 'ocr-pdf', 'compress-pdf'],
  },
  {
    slug: 'webp-to-pdf',
    group: 'convert',
    summary: 'Turn WebP images from the web into a PDF.',
    heading: 'WebP to PDF',
    title: 'WebP to PDF: convert WebP images to one PDF',
    description:
      'Convert WebP images, the kind many websites save, to one PDF in your browser. Put them in order and save. Nothing is uploaded, no account, free.',
    lead: 'Pictures saved from websites are often WebP, which many forms and printers won’t take. Turn them into one PDF, in the order you want.',
    action: 'Choose WebP images',
    steps: [
      'Choose your WebP images, or drop them on the page. Other pictures and PDFs can go in alongside.',
      'Drag the pages into order, and crop or rotate any of them.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'PDF can’t hold WebP, so each image is converted once, at high quality.',
      'Transparent areas come out white, like the paper.',
      'An animated WebP gives its first frame.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your WebP images here',
    questions: [
      {
        question: 'Why is my WebP converted?',
        answer:
          'A PDF can’t hold WebP pictures, so each one is converted once, as it comes in. You won’t see a difference at normal sizes.',
      },
      {
        question: 'Can I get PNGs or JPGs instead of a PDF?',
        answer: 'Yes. Export can save each page as a JPG or a PNG.',
      },
    ],
    related: ['png-to-pdf', 'avif-to-pdf', 'jpg-to-pdf'],
  },
  {
    slug: 'avif-to-pdf',
    group: 'convert',
    summary: 'Turn AVIF images into a PDF.',
    heading: 'AVIF to PDF',
    title: 'AVIF to PDF: convert AVIF images to one PDF',
    description:
      'Convert AVIF images to one PDF in your browser. Put them in order, pick the paper size and save. Nothing is uploaded, no account, free.',
    lead: 'AVIF is a newer picture format from phones, cameras and websites that most forms won’t take. Turn your AVIF images into one PDF that anyone can open.',
    action: 'Choose AVIF images',
    steps: [
      'Choose your AVIF images, or drop them on the page. Other pictures and PDFs can go in alongside.',
      'Drag the pages into order, and crop or rotate any of them.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'Your browser reads the AVIF, so use a current one: Chrome, Edge, Firefox or Safari 16.4 or later.',
      'PDF can’t hold AVIF, so each image is converted once, at high quality.',
      'Transparent areas come out white, like the paper.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your AVIF images here',
    questions: [
      {
        question: 'My AVIF won’t open. Why?',
        answer:
          'Collated uses your browser to read AVIF, and older browsers can’t. Update your browser, or try another one; the file never leaves your device either way.',
      },
      {
        question: 'Can I get JPGs instead of a PDF?',
        answer: 'Yes. Export can save each page as a JPG or a PNG.',
      },
    ],
    related: ['webp-to-pdf', 'heic-to-pdf', 'jpg-to-pdf'],
  },
  {
    slug: 'gif-to-pdf',
    group: 'convert',
    summary: 'Turn GIF and BMP images into a PDF.',
    heading: 'GIF and BMP to PDF',
    title: 'GIF to PDF and BMP to PDF: convert images to one PDF',
    description:
      'Convert GIF and BMP images to one PDF in your browser. Put them in order and save. Animated GIFs give their first frame. Nothing is uploaded, free.',
    lead: 'Older pictures, clip art and drawings are often GIF or BMP. Turn them into one PDF, in the order you want, without uploading them anywhere.',
    action: 'Choose images',
    steps: [
      'Choose your GIF or BMP images, or drop them on the page. Other pictures and PDFs can go in alongside.',
      'Drag the pages into order, and crop or rotate any of them.',
      'Choose Export to save one PDF.',
    ],
    notes: [
      'An animated GIF gives its first frame, as one page.',
      'PDF can’t hold GIF or BMP, so each image is converted once.',
      'Each picture is enlarged to fill the page. For small ones, choose Match image in Page setup.',
    ],
    guide: { slug: 'adding-pages', label: 'Adding pages' },
    drop: 'Drop your GIF or BMP images here',
    questions: [
      {
        question: 'What happens to an animated GIF?',
        answer:
          'Its first frame becomes the page. A PDF page can’t move, so the rest of the animation isn’t kept.',
      },
      {
        question: 'Will a small image look blurry?',
        answer:
          'A tiny image stretched across a whole page can. With Match image in Page setup, each page is the size of its image at the resolution you choose instead.',
      },
    ],
    related: ['png-to-pdf', 'jpg-to-pdf', 'merge-pdf'],
  },
]

/**
 * Asked on every task page (#185). True of every task: keep them so, and
 * keep them true to docs/privacy.md.
 */
export const QUESTIONS: readonly Question[] = [
  {
    question: 'Is it free?',
    answer: 'Yes. There’s no account to make, and no watermark on your PDF.',
  },
  {
    question: 'Are my files uploaded?',
    answer:
      'No. Collated builds the PDF in your browser, on this device. Your files aren’t sent anywhere, so nobody else can see them.',
  },
  {
    question: 'Does it work on a phone?',
    answer:
      'Yes, by touch, in the browser on iPhone and Android. You can add it to your home screen to open it like an app.',
  },
  {
    question: 'Does it work offline?',
    answer: 'Once Collated has loaded, yes: it keeps working without a connection.',
  },
]

/** Every question a task page asks: its own, then the ones all task pages ask. */
export const taskQuestions = (task: Pick<Task, 'questions'>): readonly Question[] => [
  ...task.questions,
  ...QUESTIONS,
]

/** A task page's URL: `/sign-pdf/`. */
export const taskUrl = (task: Pick<Task, 'slug'>) => `${BASE}${task.slug}/`

/** Where a task page's button goes: the app, told which task. */
export const taskAppUrl = (task: Pick<Task, 'slug'>) => `${BASE}?task=${task.slug}`

/** The task a `location.search` names, if any. */
export const taskFrom = (search: string): Task | null => {
  const slug = new URLSearchParams(search).get('task')
  return TASKS.find((task) => task.slug === slug) ?? null
}
