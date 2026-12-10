import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  answerOf,
  changedFields,
  isList,
  formFields,
  storageValues,
  type Answers,
  type FormField,
  type WidgetData,
} from '../core/formFields'
import { unsupportedCharacters } from '../core/watermark'
import { loadPdfJs, pdfThumbs } from './importPdf'

/**
 * Reading and filling a PDF's own form (#216, ADR 0049) with pdf.js, on this
 * device. The fields come from each page's widget annotations; filling sets
 * pdf.js's annotation storage and has it save the PDF, which writes the
 * values and their appearance into the file the way a PDF reader does. The
 * export then draws those appearances like any other annotation's.
 */

/** The fields of an open PDF, every page's (see `formFields`). */
export const fieldsOf = async (pdf: PDFDocumentProxy): Promise<FormField[]> => {
  const pages: WidgetData[][] = []
  for (let index = 0; index < pdf.numPages; index++) {
    const page = await pdf.getPage(index + 1)
    pages.push((await page.getAnnotations({ intent: 'display' })) as WidgetData[])
    page.cleanup()
  }
  return formFields(pages)
}

/** Answers the form can't hold, said so the person can change them. */
export class FormFillError extends Error {}

/**
 * An open PDF with the answers written into its fields, as new bytes. pdf.js
 * writes each answer's appearance with the form's own font; an answer that
 * font can't set gets none, and the PDF asks readers to draw it instead
 * (/NeedAppearances), which the export can't. That's refused, naming the
 * fields, rather than saving answers the PDF wouldn't show.
 */
export const filledBytes = async (
  pdf: PDFDocumentProxy,
  fields: readonly FormField[],
  answers: Answers,
): Promise<Uint8Array> => {
  for (const { id, value } of storageValues(fields, answers)) {
    pdf.annotationStorage.setValue(id, { value })
  }
  const { length: original } = await pdf.getDownloadInfo()
  const saved = await pdf.saveDocument()
  // The saved PDF is the original with pdf.js's update after it: look only
  // there, since a form may ask readers to draw its fields already.
  const update = new TextDecoder('latin1').decode(saved.subarray(original))
  if (/\/NeedAppearances\s+true/.test(update)) {
    const odd = changedFields(fields, answers).flatMap((field) => {
      const answer = answerOf(field, answers)
      const words = typeof answer === 'string' ? answer : isList(answer) ? answer.join('') : ''
      const chars = unsupportedCharacters(words)
      return chars.length ? [`${field.label} (${chars.join(' ')})`] : []
    })
    throw new FormFillError(
      odd.length
        ? `This form’s font can’t show some of the letters you typed: ${odd.join(', ')}. Change them, or put that text on the page with Fill and sign.`
        : 'This form’s font can’t show some of what you typed. Change it, or put that text on the page with Fill and sign.',
    )
  }
  return saved
}

const open = async (bytes: Uint8Array) => {
  const pdfjs = await loadPdfJs()
  // pdf.js transfers (detaches) the buffer it's given, so hand it a copy.
  return pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
}

/** A PDF's form fields; none for a PDF without a form. */
export const readForm = async (bytes: Uint8Array): Promise<FormField[]> => {
  const task = await open(bytes)
  try {
    return await fieldsOf(await task.promise)
  } finally {
    void task.destroy()
  }
}

/**
 * The PDF with the answers in its fields, what "Fill in the form" applies,
 * and new thumbnails of the pages given (zero-based).
 */
export const fillForm = async (
  bytes: Uint8Array,
  answers: Answers,
  pageIndexes: readonly number[],
): Promise<{ bytes: Uint8Array; thumbs: Blob[] }> => {
  const task = await open(bytes)
  let filled: Uint8Array
  try {
    const pdf = await task.promise
    filled = await filledBytes(pdf, await fieldsOf(pdf), answers)
  } finally {
    void task.destroy()
  }
  return { bytes: filled, thumbs: await pdfThumbs(filled, pageIndexes) }
}
