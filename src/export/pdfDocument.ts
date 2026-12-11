import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { LayoutPage, PictureBox, TextRun } from '../core/pdfLayout'

/**
 * Reads a PDF's pages for Word and Excel (#221, ADR 0058) with pdf.js: each
 * piece of text with where it sits, its size and whether its font is bold or
 * italic, and where each picture is drawn. `core/pdfLayout.ts` makes the
 * document from them. Like the text export (ADR 0047), it reads the PDF built
 * for it, so black-outs, OCR and marks are already what the PDF has.
 */

type Matrix = [number, number, number, number, number, number]

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]

const asMatrix = (value: unknown): Matrix | null => {
  if (!value || typeof value !== 'object' || !('length' in value)) return null
  const list = Array.from(value as ArrayLike<number>)
  return list.length === 6 && list.every(Number.isFinite) ? (list as Matrix) : null
}

/** The page's text as runs in viewport points (y down), with bold and italic from the font's name. */
export const pageRuns = async (page: PDFPageProxy, viewport: PageViewport): Promise<TextRun[]> => {
  // Loads the fonts, so their names can be read (with `fontExtraProperties`).
  await page.getOperatorList()
  const content = await page.getTextContent()
  const fonts = new Map<string, { bold: boolean; italic: boolean }>()
  const fontOf = (name: string) => {
    let found = fonts.get(name)
    if (!found) {
      let full = ''
      try {
        const font: unknown = page.commonObjs.has(name) ? page.commonObjs.get(name) : null
        if (font && typeof font === 'object' && 'name' in font && typeof font.name === 'string')
          full = font.name
      } catch {
        // Not loaded: plain.
      }
      found = {
        bold: /bold|black|heavy|semibold|demi/i.test(full),
        italic: /italic|oblique/i.test(full),
      }
      fonts.set(name, found)
    }
    return found
  }
  const runs: TextRun[] = []
  const base = asMatrix(viewport.transform)
  if (!base) return runs
  for (const item of content.items) {
    if (!('str' in item) || item.str === '') continue
    const t = asMatrix(item.transform)
    if (!t) continue
    const m = multiply(base, t)
    const size = Math.hypot(m[2], m[3])
    // Text turned on the page has no width across it: about half its size a letter.
    const turned = Math.abs(m[1]) > 0.05 * size || m[0] <= 0
    const scale = Math.hypot(base[0], base[1])
    const style = fontOf(item.fontName)
    runs.push({
      text: item.str,
      x: m[4],
      y: m[5],
      width: turned ? item.str.length * size * 0.5 : item.width * scale,
      size,
      bold: style.bold,
      italic: style.italic,
    })
  }
  return runs
}

/** Where each picture is drawn on the page, in viewport points (y down). */
export const pagePictures = async (
  page: PDFPageProxy,
  viewport: PageViewport,
  ops: Record<string, number>,
): Promise<PictureBox[]> => {
  const list = await page.getOperatorList()
  const boxes: PictureBox[] = []
  let ctm: Matrix = [1, 0, 0, 1, 0, 0]
  const stack: Matrix[] = []
  const paints = new Set(
    [
      ops.paintImageXObject,
      ops.paintInlineImageXObject,
      ops.paintImageMaskXObject,
      ops.paintImageXObjectRepeat,
    ].filter((n): n is number => n !== undefined),
  )
  list.fnArray.forEach((fn, i) => {
    const args = list.argsArray[i] as unknown[] | null
    if (fn === ops.save) stack.push(ctm)
    else if (fn === ops.restore) ctm = stack.pop() ?? ctm
    else if (fn === ops.transform) {
      const m = asMatrix(args)
      if (m) ctm = multiply(ctm, m)
    } else if (fn === ops.paintFormXObjectBegin) {
      stack.push(ctm)
      const m = asMatrix(args?.[0])
      if (m) ctm = multiply(ctm, m)
    } else if (fn === ops.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
    else if (paints.has(fn)) {
      const corners = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([u = 0, v = 0]): [number, number] => {
        const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = viewport.transform
        const x = ctm[0] * u + ctm[2] * v + ctm[4]
        const y = ctm[1] * u + ctm[3] * v + ctm[5]
        return [a * x + c * y + e, b * x + d * y + f]
      })
      const xs = corners.map(([x]) => x)
      const ys = corners.map(([, y]) => y)
      const x0 = Math.max(0, Math.min(...xs))
      const y0 = Math.max(0, Math.min(...ys))
      const x1 = Math.min(viewport.width, Math.max(...xs))
      const y1 = Math.min(viewport.height, Math.max(...ys))
      if (x1 - x0 > 0 && y1 - y0 > 0)
        boxes.push({
          id: `p${String(page.pageNumber)}-${String(boxes.length)}`,
          x: x0,
          y: y0,
          width: x1 - x0,
          height: y1 - y0,
        })
    }
  })
  return boxes
}

export interface ReadOptions {
  /**
   * Draws the page and cuts each picture out of it; left out, pictures are
   * only found (so text inside one isn't read as the page's), not drawn.
   */
  drawPictures?: (
    page: PDFPageProxy,
    viewport: PageViewport,
    boxes: readonly PictureBox[],
  ) => Promise<Map<string, { bytes: Uint8Array; type: 'png' | 'jpeg' }>>
  ops?: Record<string, number>
  onProgress?: (done: number, total: number) => void
}

/** Every page of `doc` read for the layout, one at a time. */
export const readLayoutPages = async (doc: PDFDocumentProxy, options: ReadOptions = {}) => {
  const pages: LayoutPage[] = []
  const pictures = new Map<string, { bytes: Uint8Array; type: 'png' | 'jpeg' }>()
  for (let n = 1; n <= doc.numPages; n += 1) {
    options.onProgress?.(n - 1, doc.numPages)
    const page = await doc.getPage(n)
    try {
      const viewport = page.getViewport({ scale: 1 })
      const runs = await pageRuns(page, viewport)
      let boxes: PictureBox[] = []
      if (options.ops) {
        const found = await pagePictures(page, viewport, options.ops)
        // A picture over most of the page is the page itself (a scan): not cut out.
        boxes = found.filter(
          (b) =>
            b.width >= 16 &&
            b.height >= 16 &&
            b.width * b.height < 0.8 * viewport.width * viewport.height,
        )
        if (boxes.length && options.drawPictures) {
          for (const [id, picture] of await options.drawPictures(page, viewport, boxes))
            pictures.set(id, picture)
        }
      }
      pages.push({
        width: viewport.width,
        height: viewport.height,
        runs,
        pictures: options.drawPictures ? boxes.filter((b) => pictures.has(b.id)) : boxes,
      })
    } finally {
      page.cleanup()
    }
  }
  options.onProgress?.(doc.numPages, doc.numPages)
  return { pages, pictures }
}
