/**
 * What the app needs of each task page (#120): its slug, the words on the
 * drop target and what it readies once files are in (`ready`). The pages'
 * own copy (steps, notes, questions) is in components/tasks.ts, which only
 * the build reads, so it stays out of the app's code. Every claim here must
 * stay true to the app.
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

export interface TaskEntry {
  slug: string
  /** The page's h1, and the drop target's label. */
  heading: string
  /** The button that opens the app, and the drop target's. */
  action: string
  /** The app's drop target while this task is open. */
  drop: string
  ready?: TaskReady
}

export const TASK_CATALOG: readonly TaskEntry[] = [
  {
    slug: 'jpg-to-pdf',
    heading: 'JPG to PDF',
    action: 'Choose images',
    drop: 'Drop your images here',
  },
  {
    slug: 'merge-pdf',
    heading: 'Merge PDF files',
    action: 'Choose PDFs',
    drop: 'Drop the PDFs to merge here',
  },
  {
    slug: 'scan-to-pdf',
    heading: 'Scan to PDF',
    action: 'Start scanning',
    drop: 'Scan pages, or drop photos of them here',
    ready: 'scan',
  },
  {
    slug: 'sign-pdf',
    heading: 'Sign a PDF',
    action: 'Choose a PDF to sign',
    drop: 'Drop the PDF to sign here',
    ready: 'sign',
  },
  {
    slug: 'compress-pdf',
    heading: 'Compress a PDF',
    action: 'Choose a PDF to compress',
    drop: 'Drop the PDF to compress here',
    ready: 'small',
  },
  {
    slug: 'heic-to-pdf',
    heading: 'HEIC to PDF',
    action: 'Choose photos',
    drop: 'Drop your HEIC photos here',
  },
  {
    slug: 'pdf-to-jpg',
    heading: 'PDF to JPG',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to turn into images here',
    ready: 'images',
  },
  {
    slug: 'split-pdf',
    heading: 'Split a PDF',
    action: 'Choose a PDF to split',
    drop: 'Drop the PDF to split here',
    ready: 'split',
  },
  {
    slug: 'redact-pdf',
    heading: 'Black out (redact) a PDF',
    action: 'Choose a PDF to black out',
    drop: 'Drop the PDF to black out here',
    ready: 'redact',
  },
  {
    slug: 'redaction-check',
    heading: 'Check a redacted PDF for hidden text',
    action: 'Choose a PDF to check',
    drop: 'Drop the PDF to check here',
    ready: 'check',
  },
  {
    slug: 'ocr-pdf',
    heading: 'Make scans searchable (OCR)',
    action: 'Choose scans or photos',
    drop: 'Drop your scans or photos here',
    ready: 'ocr',
  },
  {
    slug: 'password-protect-pdf',
    heading: 'Password-protect a PDF',
    action: 'Choose a PDF to lock',
    drop: 'Drop the PDF to lock here',
  },
  {
    slug: 'watermark-pdf',
    heading: 'Watermark a PDF',
    action: 'Choose a PDF or photos',
    drop: 'Drop the PDF or photos to watermark here',
  },
  {
    slug: 'pdf-booklet',
    heading: 'Print a PDF as a booklet',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to print as a booklet here',
    ready: 'booklet',
  },
  {
    slug: 'pdf-to-pdfa',
    heading: 'Convert to PDF/A',
    action: 'Choose files',
    drop: 'Drop the files to convert here',
    ready: 'pdfa',
  },
  {
    slug: 'rotate-pdf',
    heading: 'Rotate a PDF',
    action: 'Choose a PDF to rotate',
    drop: 'Drop the PDF to rotate here',
  },
  {
    slug: 'organize-pdf',
    heading: 'Reorder and delete PDF pages',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to reorder here',
  },
  {
    slug: 'extract-pdf-pages',
    heading: 'Extract pages from a PDF',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to take pages from here',
  },
  {
    slug: 'add-page-numbers',
    heading: 'Add page numbers to a PDF',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to number here',
  },
  {
    slug: 'unlock-pdf',
    heading: 'Unlock a PDF',
    action: 'Choose a locked PDF',
    drop: 'Drop the locked PDF here',
  },
  {
    slug: 'flatten-pdf',
    heading: 'Flatten a PDF',
    action: 'Choose a PDF to flatten',
    drop: 'Drop the PDF to flatten here',
  },
  {
    slug: 'fill-pdf-form',
    heading: 'Fill in a PDF form',
    action: 'Choose a PDF form',
    drop: 'Drop the PDF form here',
    ready: 'form',
  },
  {
    slug: 'make-fillable-pdf',
    heading: 'Make a fillable PDF form',
    action: 'Choose a PDF or scan',
    drop: 'Drop the PDF or scan here',
    ready: 'field',
  },
  {
    slug: 'digitally-sign-pdf',
    heading: 'Digitally sign a PDF',
    action: 'Choose the PDF to sign',
    drop: 'Drop the PDF to sign here',
    ready: 'certify',
  },
  {
    slug: 'check-pdf-signature',
    heading: 'Check a PDF’s digital signature',
    action: 'Choose a signed PDF',
    drop: 'Drop the signed PDF here',
    ready: 'signatures',
  },
  {
    slug: 'compare-pdf',
    heading: 'Compare two PDFs',
    action: 'Choose both versions',
    drop: 'Drop both versions here',
    ready: 'compare',
  },
  {
    slug: 'remove-pdf-metadata',
    heading: 'Remove hidden data from a PDF',
    action: 'Choose files to clean',
    drop: 'Drop the files to clean here',
    ready: 'hidden',
  },
  {
    slug: 'pdf-to-word',
    heading: 'PDF to Word',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to turn into a Word document here',
    ready: 'docx',
  },
  {
    slug: 'pdf-to-excel',
    heading: 'PDF to Excel',
    action: 'Choose a PDF',
    drop: 'Drop the PDF with the tables here',
    ready: 'xlsx',
  },
  {
    slug: 'pdf-to-png',
    heading: 'PDF to PNG',
    action: 'Choose a PDF',
    drop: 'Drop the PDF to turn into PNGs here',
    ready: 'png',
  },
  {
    slug: 'scan-double-sided',
    heading: 'Scan double-sided pages',
    action: 'Choose the scans',
    drop: 'Drop the fronts and backs here',
  },
  {
    slug: 'crop-document-photo',
    heading: 'Crop a photo of a document',
    action: 'Choose photos',
    drop: 'Drop your photos here',
  },
  {
    slug: 'png-to-pdf',
    heading: 'PNG to PDF',
    action: 'Choose PNGs',
    drop: 'Drop your PNG images here',
  },
  {
    slug: 'tiff-to-pdf',
    heading: 'TIFF to PDF',
    action: 'Choose TIFFs',
    drop: 'Drop your TIFF files here',
  },
  {
    slug: 'webp-to-pdf',
    heading: 'WebP to PDF',
    action: 'Choose WebP images',
    drop: 'Drop your WebP images here',
  },
  {
    slug: 'avif-to-pdf',
    heading: 'AVIF to PDF',
    action: 'Choose AVIF images',
    drop: 'Drop your AVIF images here',
  },
  {
    slug: 'gif-to-pdf',
    heading: 'GIF and BMP to PDF',
    action: 'Choose images',
    drop: 'Drop your GIF or BMP images here',
  },
]

/** A task page's URL: `/sign-pdf/`. */
export const taskUrl = (task: Pick<TaskEntry, 'slug'>) => `${BASE}${task.slug}/`

/** Where a task page's button goes: the app, told which task. */
export const taskAppUrl = (task: Pick<TaskEntry, 'slug'>) => `${BASE}?task=${task.slug}`

/** The task a `location.search` names, if any. */
export const taskFrom = (search: string): TaskEntry | null => {
  const slug = new URLSearchParams(search).get('task')
  return TASK_CATALOG.find((task) => task.slug === slug) ?? null
}
