import {
  concatTransformationMatrix,
  degrees,
  lineTo,
  LineCapStyle,
  LineJoinStyle,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
  type PDFFont,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { Layout } from '../geometry'
import { STAMP_STROKE, type VectorMark } from '../marks'
import { colourOf, textWidth, type WatermarkMark } from '../watermark'

/** A point of a mark's box, from its middle (`dx`, `dy` along its own axes), in PDF space. */
const fromMiddle = (box: Layout['image'], dx: number, dy: number, height: number) => {
  const r = (box.rotation * Math.PI) / 180
  return {
    x: box.cx + dx * Math.cos(r) - dy * Math.sin(r),
    y: height - (box.cy + dx * Math.sin(r) + dy * Math.cos(r)),
  }
}

/**
 * Typed text (#112) as real text, so it can be selected and searched: each
 * line from its start on its baseline, turned with the box.
 */
export const drawMarkText = (
  page: PDFPage,
  font: PDFFont,
  mark: Extract<VectorMark, { kind: 'text' }>,
  height: number,
) => {
  const { r, g, b } = colourOf(mark.colour)
  if (mark.frame !== undefined) {
    // A rubber stamp's frame (#213), in the box's own points (y down from its top-left).
    const { box, frame } = mark
    const origin = fromMiddle(box, -box.width / 2, -box.height / 2, height)
    const u = fromMiddle(box, 1 - box.width / 2, -box.height / 2, height)
    const v = fromMiddle(box, -box.width / 2, 1 - box.height / 2, height)
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(
        u.x - origin.x,
        u.y - origin.y,
        v.x - origin.x,
        v.y - origin.y,
        origin.x,
        origin.y,
      ),
      setLineWidth(frame),
      setStrokingRgbColor(r, g, b),
      rectangle(
        frame / 2,
        frame / 2,
        Math.max(0, box.width - frame),
        Math.max(0, box.height - frame),
      ),
      stroke(),
      popGraphicsState(),
    )
  }
  for (const line of mark.lines) {
    if (!line.text) continue
    const at = fromMiddle(
      mark.box,
      (line.x ?? 0) - mark.box.width / 2,
      line.baseline - mark.box.height / 2,
      height,
    )
    page.drawText(line.text, {
      ...at,
      size: line.size ?? mark.size,
      font,
      color: rgb(r, g, b),
      rotate: degrees(-mark.box.rotation),
    })
  }
}

/** A tick or cross (#112) as round-ended strokes: its unit square mapped onto its box. */
export const drawStamp = (
  page: PDFPage,
  mark: Extract<VectorMark, { kind: 'stamp' }>,
  height: number,
) => {
  const { box } = mark
  const half = box.width / 2
  // The unit square (y down) onto the box: its origin and where (1, 0) and (0, 1) land.
  const origin = fromMiddle(box, -half, -half, height)
  const u = fromMiddle(box, half, -half, height)
  const v = fromMiddle(box, -half, half, height)
  const { r: red, g, b } = colourOf(mark.colour)
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(
      u.x - origin.x,
      u.y - origin.y,
      v.x - origin.x,
      v.y - origin.y,
      origin.x,
      origin.y,
    ),
    setLineWidth(STAMP_STROKE),
    setLineCap(LineCapStyle.Round),
    setLineJoin(LineJoinStyle.Round),
    setStrokingRgbColor(red, g, b),
    ...mark.paths.flatMap((path) =>
      path.map(([u, v], i) => (i === 0 ? moveTo(u, v) : lineTo(u, v))),
    ),
    stroke(),
    popGraphicsState(),
  )
}

/**
 * The watermark as text, over the content (`opacity` becomes the page's fill
 * alpha). pdf-lib's drawText rotates counter-clockwise about the baseline's
 * start, so that start is found from the mark's middle. Measured unkerned,
 * as drawText sets it (pdf-lib's own measure adds kerning).
 */
export const drawWatermark = (
  page: PDFPage,
  font: PDFFont,
  mark: WatermarkMark,
  height: number,
) => {
  const width = textWidth(mark.text, mark.size)
  const r = (mark.angle * Math.PI) / 180
  page.drawText(mark.text, {
    x: mark.x - (Math.cos(r) * width) / 2,
    y: height - (mark.baseline - (Math.sin(r) * width) / 2),
    size: mark.size,
    font,
    color: rgb(mark.colour.r, mark.colour.g, mark.colour.b),
    opacity: mark.opacity,
    rotate: degrees(-mark.angle),
  })
}
