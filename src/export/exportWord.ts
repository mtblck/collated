import type { PDFPageProxy, PageViewport } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildDocx, type DocxPicture } from '../core/docx'
import { layoutDocument, type PictureBox } from '../core/pdfLayout'
import { WORD_TYPE } from '../core/filename'
import { MAX_CANVAS_PIXELS } from '../core/limits'
import { toBlob } from '../import/importImage'
import { readLayoutPages } from './pdfDocument'

/** Pictures are cut out at this many pixels per point (144 dpi). */
const PICTURE_SCALE = 2
/** A picture with more pixels than this is saved as JPEG, else PNG. */
const JPEG_FROM = 250_000

/**
 * Draws a page once and cuts each picture out of it, so a picture shows in
 * Word as it does in the PDF (its crop, turn, black-outs and all), with
 * nothing but its pixels.
 */
const drawPictures = async (
  page: PDFPageProxy,
  viewport: PageViewport,
  boxes: readonly PictureBox[],
) => {
  const out = new Map<string, DocxPicture>()
  const scale = Math.min(
    PICTURE_SCALE,
    Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height)),
  )
  const drawn = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(drawn.width))
  canvas.height = Math.max(1, Math.floor(drawn.height))
  try {
    await page.render({ canvas, viewport: drawn, background: '#ffffff' }).promise
    for (const box of boxes) {
      const w = Math.max(1, Math.round(box.width * scale))
      const h = Math.max(1, Math.round(box.height * scale))
      const cut = document.createElement('canvas')
      cut.width = w
      cut.height = h
      try {
        cut.getContext('2d')?.drawImage(canvas, box.x * scale, box.y * scale, w, h, 0, 0, w, h)
        const type = w * h > JPEG_FROM ? 'jpeg' : 'png'
        const blob = await toBlob(cut, type === 'jpeg' ? 'image/jpeg' : 'image/png', 0.85)
        out.set(box.id, { bytes: new Uint8Array(await blob.arrayBuffer()), type })
      } finally {
        cut.width = 0
        cut.height = 0
      }
    }
  } finally {
    // Safari caps what all canvases together may hold.
    canvas.width = 0
    canvas.height = 0
  }
  return out
}

/**
 * An exported PDF as a Word document (#221, ADR 0058), or null when it has
 * no words and no pictures. Read from the PDF built for it, like the text
 * export (ADR 0047), so it has exactly what the PDF has; one page at a time.
 */
export const pdfToWord = async (
  pdf: Blob,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob | null> => {
  const { loadPdfJs } = await import('../import/importPdf')
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: new Uint8Array(await pdf.arrayBuffer()),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    // Fonts' names, to tell bold and italic.
    fontExtraProperties: true,
    useSystemFonts: true,
  })
  const doc = await task.promise
  try {
    const { pages, pictures } = await readLayoutPages(doc, {
      ops: pdfjs.OPS as unknown as Record<string, number>,
      drawPictures,
      ...(onProgress ? { onProgress } : {}),
    })
    const layout = layoutDocument(pages)
    if (layout.pages.every((blocks) => blocks.length === 0)) return null
    return new Blob([buildDocx(layout, pictures, title) as Uint8Array<ArrayBuffer>], {
      type: WORD_TYPE,
    })
  } finally {
    void task.destroy()
  }
}
