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
  /** Export splits by page ranges. */
  | 'split'
  /** Export prints a booklet. */
  | 'booklet'

/** A question and its answer, as a task page shows it. */
export interface Question {
  question: string
  answer: string
}

export interface Task {
  slug: string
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
    related: ['heic-to-pdf', 'merge-pdf', 'compress-pdf'],
  },
  {
    slug: 'merge-pdf',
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
    related: ['ocr-pdf', 'jpg-to-pdf', 'compress-pdf'],
  },
  {
    slug: 'sign-pdf',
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
    ],
    related: ['redact-pdf', 'watermark-pdf', 'password-protect-pdf'],
  },
  {
    slug: 'compress-pdf',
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
    related: ['jpg-to-pdf', 'scan-to-pdf', 'compress-pdf'],
  },
  {
    slug: 'pdf-to-jpg',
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
    related: ['jpg-to-pdf', 'split-pdf', 'compress-pdf'],
  },
  {
    slug: 'split-pdf',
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
    related: ['watermark-pdf', 'password-protect-pdf', 'sign-pdf'],
  },
  {
    slug: 'ocr-pdf',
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
    related: ['redact-pdf', 'watermark-pdf', 'sign-pdf'],
  },
  {
    slug: 'watermark-pdf',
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
