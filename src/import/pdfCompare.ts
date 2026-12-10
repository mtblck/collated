import { joinHyphens, type DiffWord } from '../core/pdfDiff'
import { runBox, toFractions, wordsOf } from '../core/leaks'
import { loadPdfJs } from './importPdf'

/** What comparing needs from one file (#217): its words in reading order, and how many pages. */
export interface PdfWords {
  pages: number
  words: DiffWord[]
}

const open = async (bytes: Uint8Array) => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  return { pdfjs, task, pdf: await task.promise }
}

/**
 * A PDF's words and where each sits, as pdf.js reads them for search and
 * copy (the same reading as text export, #214), on the device. Boxes are
 * fractions of the page as shown, its /Rotate included.
 */
export const readPdfWords = async (bytes: Uint8Array): Promise<PdfWords> => {
  const { pdfjs, task, pdf } = await open(bytes)
  try {
    const words: DiffWord[] = []
    /** Whether each word ends its line, for words a hyphen split across two. */
    const lineEnd: boolean[] = []
    for (let index = 0; index < pdf.numPages; index += 1) {
      const page = await pdf.getPage(index + 1)
      try {
        const viewport = page.getViewport({ scale: 1 })
        const content = await page.getTextContent()
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) {
            // pdf.js often marks a line's end on an empty item of its own.
            if ('hasEOL' in item && item.hasEOL && lineEnd.length > 0)
              lineEnd[lineEnd.length - 1] = true
            continue
          }
          const tx = pdfjs.Util.transform(viewport.transform, item.transform)
          const found = wordsOf(item.str)
          found.forEach((word, i) => {
            const box = runBox(tx, item.width, word.from, word.to)
            words.push({
              text: word.text,
              page: index,
              box: toFractions(box, viewport.width, viewport.height, 0.1),
            })
            lineEnd.push(i === found.length - 1 && item.hasEOL)
          })
        }
        // A page's last word ends its line too.
        if (lineEnd.length > 0) lineEnd[lineEnd.length - 1] = true
      } finally {
        page.cleanup()
      }
    }
    return { pages: pdf.numPages, words: joinHyphens(words, lineEnd) }
  } finally {
    void task.destroy()
  }
}

/** A page drawn for the comparison: a picture of it, and its shape. */
export interface DrawnPage {
  blob: Blob
  width: number
  height: number
}

/**
 * Draws one page, its long edge `edge` pixels, as the preview does (annotations included).
 * Each call opens the file afresh: the dialog draws at most two pages per change chosen, so
 * keeping documents open between calls (and closing them right) isn't worth it yet.
 */
export const drawPdfPage = async (
  bytes: Uint8Array,
  index: number,
  edge: number,
): Promise<DrawnPage> => {
  const { task, pdf } = await open(bytes)
  try {
    const page = await pdf.getPage(index + 1)
    const upright = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({
      scale: Math.min(3, edge / Math.max(upright.width, upright.height)),
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    try {
      await page.render({ canvas, viewport, background: '#ffffff' }).promise
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png')
      })
      if (!blob) throw new Error('The browser could not draw this PDF page.')
      return { blob, width: canvas.width, height: canvas.height }
    } finally {
      // Give the memory back now: Safari caps what all canvases may hold.
      canvas.width = 0
      canvas.height = 0
      page.cleanup()
    }
  } finally {
    void task.destroy()
  }
}
