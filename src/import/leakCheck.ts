import {
  centreIn,
  hiddenKind,
  inkIn,
  isWord,
  mergeLeaks,
  MIN_PX,
  runBox,
  toFractions,
  type Leak,
  type PageLeaks,
  type PixelBox,
  wordsOf,
} from '../core/leaks'
import { loadPdfJs } from './importPdf'

/** Long edge the check draws a page at: small print is still several pixels tall. */
const CHECK_EDGE = 2400
/** At most this many times the page's own size (72 dpi), so a tiny page isn't drawn huge. */
const MAX_SCALE = 3

/**
 * Finds the text a PDF's pages hold where it can't be seen (#209, ADR 0042),
 * on the device: pdf.js draws each page as the preview does, annotations
 * included, and every word it lists is looked for on the drawing (see
 * core/leaks.ts). Nothing is sent anywhere.
 */
export const checkPdfLeaks = async (
  bytes: Uint8Array,
  pageIndexes: readonly number[],
  onPage?: (pdfPage: number) => void,
): Promise<PageLeaks[]> => {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    useSystemFonts: true,
  })
  const pdf = await task.promise
  const results: PageLeaks[] = []
  try {
    for (const index of pageIndexes) {
      const page = await pdf.getPage(index + 1)
      const upright = page.getViewport({ scale: 1 })
      const scale = Math.min(MAX_SCALE, CHECK_EDGE / Math.max(upright.width, upright.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      try {
        await page.render({ canvas, viewport, background: '#ffffff' }).promise
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('The browser could not draw this PDF page.')
        const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const marks: PixelBox[] = (await page.getAnnotations())
          .filter((a: { subtype?: unknown }) => a.subtype === 'Redact')
          .map((a: { rect: number[] }) => {
            const [ax = 0, ay = 0, bx = 0, by = 0] = a.rect
            const [x0 = 0, y0 = 0] = viewport.convertToViewportPoint(ax, ay) as number[]
            const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(bx, by) as number[]
            return {
              x0: Math.min(x0, x1),
              y0: Math.min(y0, y1),
              x1: Math.max(x0, x1),
              y1: Math.max(y0, y1),
            }
          })
        const content = await page.getTextContent()
        const leaks: Leak[] = []
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue
          const tx = pdfjs.Util.transform(viewport.transform, item.transform)
          const runWidth = item.width * viewport.scale
          for (const word of wordsOf(item.str)) {
            if (!isWord(word.text)) continue
            const box = runBox(tx, runWidth, word.from, word.to)
            const w = box.x1 - box.x0
            const h = box.y1 - box.y0
            const inside =
              Math.min(box.x1, width) - Math.max(box.x0, 0) >= w / 2 &&
              Math.min(box.y1, height) - Math.max(box.y0, 0) >= h / 2
            if (w < MIN_PX || h < MIN_PX || !inside) continue
            const kind = marks.some((m) => centreIn(box, m))
              ? 'marked'
              : hiddenKind(inkIn(data, width, height, box))
            if (kind) leaks.push({ text: word.text, kind, box: toFractions(box, width, height) })
          }
        }
        results.push({ pdfPage: index, leaks: mergeLeaks(leaks) })
      } finally {
        // Give the memory back now: Safari caps what all canvases may hold.
        canvas.width = 0
        canvas.height = 0
        page.cleanup()
      }
      onPage?.(index)
    }
  } finally {
    void task.destroy()
  }
  return results
}
