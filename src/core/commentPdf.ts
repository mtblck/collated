import {
  PDFHexString,
  PDFString,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFDocument,
  type PDFPage,
  type PDFRef,
} from '@cantoo/pdf-lib'
import { NOTE_ICON, type CommentShape } from './comments'
import type { CommentMark } from './model'
import { PRINT_FLAG, pdfNumber } from './pdfValues'

/**
 * Comments (#218, ADR 0056) written into a built page: as PDF comments
 * (Highlight, Text and Ink annotations) that every reader lists, each with
 * its own look so readers that don't make one show it as the preview does;
 * or, where a file can't carry them (PDF/A, booklets), that same look drawn
 * into the page. Runs in the export worker (pdf-lib).
 */

const fmt = (n: number) => pdfNumber(n, 3)

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as [number, number, number]
}

/** A point of the shape's box (its own points, y down) on the page (PDF points, y up). */
const placer = (shape: CommentShape, pageHeight: number) => {
  const { cx, cy, width, height, rotation } = shape.box
  const a = (rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(a), Math.sin(a)]
  return (u: number, v: number): [number, number] => {
    const dx = u - width / 2
    const dy = v - height / 2
    return [cx + dx * cos - dy * sin, pageHeight - (cy + dx * sin + dy * cos)]
  }
}

const path = (points: readonly [number, number][], close: boolean) =>
  points.map(([x, y], i) => `${fmt(x)} ${fmt(y)} ${i === 0 ? 'm' : 'l'}`).join(' ') +
  (close ? ' h' : '')

/**
 * What a comment draws, in page points: its content stream (using `/Mul`,
 * a multiply blend, for a highlight), the rectangle round it, and its
 * annotation's own entries (QuadPoints, InkList).
 */
export const commentDrawing = (shape: CommentShape, pageHeight: number) => {
  const at = placer(shape, pageHeight)
  const { width: w, height: h } = shape.box
  const [r, g, b] = rgb(shape.colour).map(fmt)
  let ops: string
  let points: [number, number][]
  let pad = 0
  const extra: Record<string, unknown> = {}
  if (shape.look === 'highlight') {
    const quad = [at(0, 0), at(w, 0), at(0, h), at(w, h)] as const
    const [tl, tr, bl, br] = quad
    ops = `/Mul gs ${r ?? '0'} ${g ?? '0'} ${b ?? '0'} rg ${path([tl, tr, br, bl], true)} f`
    points = [...quad]
    extra.QuadPoints = quad.flat()
  } else if (shape.look === 'note') {
    const side = w
    const scaled = (list: readonly (readonly [number, number])[]) =>
      list.map(([u, v]) => at(u * side, v * side))
    const [ir, ig, ib] = rgb(NOTE_ICON.ink).map(fmt)
    const stroke = NOTE_ICON.stroke * side
    pad = stroke / 2
    ops = [
      `${r ?? '0'} ${g ?? '0'} ${b ?? '0'} rg ${ir ?? '0'} ${ig ?? '0'} ${ib ?? '0'} RG ${fmt(stroke)} w 1 J 1 j`,
      `${path(scaled(NOTE_ICON.sheet), true)} B`,
      `${path(scaled(NOTE_ICON.fold), false)} S`,
      ...NOTE_ICON.lines.map((line) => `${path(scaled(line), false)} S`),
    ].join(' ')
    points = [at(0, 0), at(w, 0), at(0, h), at(w, h)]
  } else {
    const strokes = shape.strokes.map((s) => s.map(([u, v]) => at(u, v)))
    pad = shape.thickness / 2
    ops =
      `${r ?? '0'} ${g ?? '0'} ${b ?? '0'} RG ${fmt(shape.thickness)} w 1 J 1 j ` +
      strokes
        .map((s) =>
          // A dot is a line from the point to itself: its round ends draw it.
          path(s.length === 1 && s[0] ? [s[0], s[0]] : s, false),
        )
        .join(' ') +
      ' S'
    points = strokes.flat()
    extra.InkList = strokes.map((s) => s.flat())
    extra.BS = { Type: 'Border', W: shape.thickness, S: 'S' }
  }
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const rect = [
    Math.min(...xs) - pad,
    Math.min(...ys) - pad,
    Math.max(...xs) + pad,
    Math.max(...ys) + pad,
  ]
  return { ops, rect, extra, colour: rgb(shape.colour) }
}

/** The comment's look as a form XObject in page points, clipped to its rectangle. */
const lookOf = (doc: PDFDocument, drawing: ReturnType<typeof commentDrawing>): PDFRef =>
  doc.context.register(
    doc.context.flateStream(drawing.ops, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: drawing.rect,
      Resources: { ExtGState: { Mul: { Type: 'ExtGState', BM: 'Multiply' } } },
    }),
  )

const SUBTYPES = { highlight: 'Highlight', note: 'Text', ink: 'Ink' } as const

/** Adds a comment to `page` as a PDF comment with its own look. */
export const addComment = (
  doc: PDFDocument,
  page: PDFPage,
  mark: CommentMark,
  shape: CommentShape,
  pageHeight: number,
) => {
  const drawing = commentDrawing(shape, pageHeight)
  const text = mark.kind === 'ink' ? '' : mark.text.trim()
  const annot = doc.context.obj({
    Type: 'Annot',
    Subtype: SUBTYPES[mark.kind],
    Rect: drawing.rect,
    NM: PDFString.of(`collated-${mark.id}`),
    // Printed with the page, as it shows.
    F: PRINT_FLAG,
    C: drawing.colour,
    P: page.ref,
    AP: { N: lookOf(doc, drawing) },
    ...(text ? { Contents: PDFHexString.fromText(text) } : {}),
    ...(mark.kind === 'note' ? { Name: 'Comment', Open: false } : {}),
    ...drawing.extra,
  })
  page.node.addAnnot(doc.context.register(annot))
}

/** Draws a comment's look into `page` itself, for a file that can't carry comments. */
export const drawComment = (
  doc: PDFDocument,
  page: PDFPage,
  shape: CommentShape,
  pageHeight: number,
) => {
  const name = page.node.newXObject('Comment', lookOf(doc, commentDrawing(shape, pageHeight)))
  page.pushOperators(pushGraphicsState(), drawObject(name), popGraphicsState())
}
