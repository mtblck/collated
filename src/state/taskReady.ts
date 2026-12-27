/**
 * What a task page readies once its files are in (#120, #186): a setting,
 * an export choice, or the first page's button for the tool. Each is said
 * out loud, so nothing changes without the person knowing where to undo it.
 */
import type { TaskReady } from '../components/tasks'
import type { Settings } from '../core/model'
import type { SplitOptions } from '../core/split'

/** Settings, in the document's history (so set before the pages go in), not remembered for the next visit. */
export const SETTINGS_READY: Partial<
  Record<TaskReady, { patch: Partial<Settings>; note: string }>
> = {
  small: {
    patch: { quality: 'small' },
    note: 'Image quality is set to Small, so the PDF comes out smaller. You can change it in Export options.',
  },
  ocr: {
    patch: { ocr: true },
    note: 'Make text searchable is on, so you can search and copy the text in the PDF. You can change it, or its language, in Export options.',
  },
  pdfa: {
    patch: { pdfa: true },
    note: 'PDF/A is on, so the PDF is made for archiving. You can change it in Export options.',
  },
}

/** Export choices, which live outside the history (App's `split`). */
export const EXPORT_READY: Partial<
  Record<TaskReady, { patch: (was: SplitOptions) => SplitOptions; note: string }>
> = {
  images: {
    patch: (was) => ({ ...was, format: 'jpg' }),
    note: 'Export saves each page as a JPG. You can choose PNG, or a PDF, in Export options.',
  },
  png: {
    patch: (was) => ({ ...was, format: 'png' }),
    note: 'Export saves each page as a PNG. You can choose JPG, or a PDF, in Export options.',
  },
  docx: {
    patch: (was) => ({ ...was, format: 'docx' }),
    note: 'Export saves a Word document. You can choose a PDF, or another format, in Export options.',
  },
  xlsx: {
    patch: (was) => ({ ...was, format: 'xlsx' }),
    note: 'Export saves an Excel workbook. You can choose a PDF, or another format, in Export options.',
  },
  split: {
    patch: (was) => ({ ...was, format: 'pdf', mode: 'ranges' }),
    note: 'Export splits by page ranges. Type them in Export options, like 1-3, 4-.',
  },
  certify: {
    patch: (was) => ({ ...was, format: 'pdf' }),
    note: 'To sign, open Export options and choose your ID under Sign with a digital ID, then Export.',
  },
  booklet: {
    patch: (was) => ({ ...was, format: 'pdf', print: { ...was.print, kind: 'booklet' } }),
    note: 'Export prints the pages as a booklet. You can change it under Print as in Export options.',
  },
}

/** The first page's button for the tool, focused once the pages are drawn. */
export const TOOL_READY: Partial<Record<TaskReady, { button: string; status: string }>> = {
  field: {
    button: '[data-fill-start]',
    status: 'Choose Add text or ticks, then Field, to put a box on the page for others to fill in.',
  },
  sign: {
    button: '[data-sign-start]',
    status: 'Choose Sign this page to sign it, or select another page first.',
  },
  form: {
    button: '[data-form-start]',
    status: 'Choose Fill in the form to type your answers into its fields.',
  },
  redact: {
    button: '[data-redact-start]',
    status:
      'Choose Black out part of the page to hide something on it, or select another page first.',
  },
}

/** A report that opens by itself once the pages are in (#209, #210, #220), said in the status line too. */
export const CHECK_READY: Partial<
  Record<TaskReady, { status: string; report: 'leaks' | 'hidden' | 'signatures' | 'compare' }>
> = {
  check: { status: 'Checking the PDF pages for hidden text.', report: 'leaks' },
  hidden: { status: 'Reading what your files carry besides what shows.', report: 'hidden' },
  signatures: { status: 'Checking the signatures in your PDFs.', report: 'signatures' },
  compare: { status: 'Comparing your two PDFs.', report: 'compare' },
}
