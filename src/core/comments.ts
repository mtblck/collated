import type { Layout } from './geometry'
import type { CommentMark, HighlightMark, InkMark, Mark, NoteMark } from './model'

/**
 * Comments on a page (#218, ADR 0056): highlights, notes and pen strokes.
 * They're marks (placed in fractions of the page like any other, in the
 * same editor), but the export writes them as PDF comments, which every
 * reader lists and can hide, rather than drawing them into the page. Pure:
 * the preview (PagePreview) and the export (core/commentPdf.ts) both draw
 * from `commentShape`.
 */

/** Highlighter colours: light, so the words under them stay readable (they're multiplied in). */
export const HIGHLIGHT_COLOURS = [
  { name: 'Yellow', hex: '#ffe45c' },
  { name: 'Green', hex: '#9be58f' },
  { name: 'Blue', hex: '#9fd2ff' },
  { name: 'Pink', hex: '#ffaacf' },
] as const

/** Pen colours, the same as text's. */
export const PEN_COLOURS = [
  { name: 'Black', hex: '#000000' },
  { name: 'Blue', hex: '#1d3fb8' },
  { name: 'Red', hex: '#c0262d' },
] as const

/** A highlight's sides, fractions of the page's width. */
export const HIGHLIGHT_MIN_SIDE = 0.005
export const HIGHLIGHT_MAX_SIDE = 1
/** A new highlight: about a line of 12 pt text, 180 pt long. */
export const HIGHLIGHT_SIZE = { width: 180, height: 16 }
/** A note icon's side: about 20 pt, between these fractions of the page's width. */
export const NOTE_SIDE = 20
export const NOTE_MIN_WIDTH = 0.02
export const NOTE_MAX_WIDTH = 0.12
/** Pen strokes' span across, fractions of the page's width. */
export const INK_MIN_WIDTH = 0.005
export const INK_MAX_WIDTH = 1
/** The pen: about 2 pt wide. */
export const INK_THICKNESS = 2
/** What a comment says, at most (PDF readers show it in a pop-up). */
export const COMMENT_MAX_LENGTH = 2000
/** Points a stroke keeps at most, and how far apart (in points) they must be. */
export const INK_MAX_POINTS = 2000
export const INK_MIN_STEP = 0.75

/**
 * A PDF's own comment kinds that Export's Keep comments keeps (#218 part 2,
 * ADR 0057): the markup annotations that carry nothing but marks and words.
 */
export const KEPT_COMMENTS = new Set([
  'Text',
  'FreeText',
  'Line',
  'Square',
  'Circle',
  'Polygon',
  'PolyLine',
  'Highlight',
  'Underline',
  'Squiggly',
  'StrikeOut',
  'Stamp',
  'Caret',
  'Ink',
])

export const isCommentMark = (mark: Mark): mark is CommentMark =>
  mark.kind === 'highlight' || mark.kind === 'note' || mark.kind === 'ink'

const clamp = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min

const colourIn = (hex: string, palette: readonly { hex: string }[]) =>
  palette.some((c) => c.hex === hex.toLowerCase()) ? hex.toLowerCase() : (palette[0]?.hex ?? hex)

/** What a comment says: composed, at most `COMMENT_MAX_LENGTH` characters, lines kept. */
export const commentText = (text: string) =>
  Array.from(text.normalize('NFC').replace(/\r\n?/g, '\n')).slice(0, COMMENT_MAX_LENGTH).join('')

/** The smallest and largest size (`width`, or a highlight's sides) a comment may have. */
export const commentLimits = (kind: CommentMark['kind']) =>
  kind === 'highlight'
    ? { min: HIGHLIGHT_MIN_SIDE, max: HIGHLIGHT_MAX_SIDE }
    : kind === 'note'
      ? { min: NOTE_MIN_WIDTH, max: NOTE_MAX_WIDTH }
      : { min: INK_MIN_WIDTH, max: INK_MAX_WIDTH }

/** A pen mark's strokes' height, in widths of the mark. */
const inkSpan = (strokes: InkMark['strokes']) => {
  let top = 0
  let bottom = 0
  for (const stroke of strokes)
    for (let i = 1; i < stroke.length; i += 2) {
      const y = stroke[i] ?? 0
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  return { top, bottom }
}

/** A comment within its limits; its place is cleaned with every other mark's (`cleanMark`). */
export const cleanComment = <M extends CommentMark>(mark: M): M => {
  const { min, max } = commentLimits(mark.kind)
  if (mark.kind === 'highlight')
    return {
      ...mark,
      angle: 0,
      width: clamp(mark.width, min, max),
      height: clamp(mark.height, min, max),
      colour: colourIn(mark.colour, HIGHLIGHT_COLOURS),
      text: commentText(mark.text),
    }
  if (mark.kind === 'note')
    return {
      ...mark,
      angle: 0,
      width: clamp(mark.width, min, max),
      colour: colourIn(mark.colour, HIGHLIGHT_COLOURS),
      text: commentText(mark.text),
    }
  return {
    ...mark,
    width: clamp(mark.width, min, max),
    colour: colourIn(mark.colour, PEN_COLOURS),
    thickness: clamp(mark.thickness, 0.0005, 0.05),
    strokes: mark.strokes
      .map((s) => s.slice(0, INK_MAX_POINTS * 2).map((n) => clamp(n, -1e3, 1e3)))
      .filter((s) => s.length >= 2),
  }
}

/** A comment's size, as `sizeOf` gives it: its width. */
export const withCommentSize = (mark: CommentMark, size: number): CommentMark => {
  if (mark.kind !== 'highlight') return { ...mark, width: size }
  // A highlight keeps its shape: both sides scale, and neither passes its limits.
  const big = Math.max(mark.width, mark.height)
  const small = Math.min(mark.width, mark.height)
  const factor = clamp(size / mark.width, HIGHLIGHT_MIN_SIDE / small, HIGHLIGHT_MAX_SIDE / big)
  return { ...mark, width: mark.width * factor, height: mark.height * factor }
}

/** Whether a comment is worth keeping: a note says something, pen strokes have a stroke. */
export const commentReady = (mark: CommentMark) =>
  mark.kind === 'note'
    ? mark.text.trim() !== ''
    : mark.kind === 'ink'
      ? mark.strokes.length > 0
      : true

/** A new highlight about a line of text long, yellow unless another is chosen. */
export const newHighlight = (
  id: string,
  page: { width: number },
  at: { x: number; y: number },
  colour: string = HIGHLIGHT_COLOURS[0].hex,
): HighlightMark =>
  cleanComment({
    id,
    kind: 'highlight',
    x: at.x,
    y: at.y,
    angle: 0,
    width: Math.min(0.8, HIGHLIGHT_SIZE.width / Math.max(1, page.width)),
    height: Math.min(0.8, HIGHLIGHT_SIZE.height / Math.max(1, page.width)),
    colour,
    text: '',
  })

/** A new note, empty until typed into (an empty one is dropped on Apply). */
export const newNote = (
  id: string,
  page: { width: number },
  at: { x: number; y: number },
  colour: string = HIGHLIGHT_COLOURS[0].hex,
): NoteMark =>
  cleanComment({
    id,
    kind: 'note',
    x: at.x,
    y: at.y,
    angle: 0,
    width: NOTE_SIDE / Math.max(1, page.width),
    colour,
    text: '',
  })

/** A pen stroke as drawn: points in fractions of the page (x of its width, y of its height). */
export type DrawnStroke = readonly { x: number; y: number }[]

/** Every stroke of a pen mark back on the page, in points (turned as the mark is). */
export const inkPoints = (mark: InkMark, page: { width: number; height: number }) => {
  const w = mark.width * page.width
  const cx = mark.x * page.width
  const cy = mark.y * page.height
  const a = (mark.angle * Math.PI) / 180
  const [cos, sin] = [Math.cos(a), Math.sin(a)]
  return mark.strokes.map((stroke) => {
    const out: [number, number][] = []
    for (let i = 0; i + 1 < stroke.length; i += 2) {
      const dx = (stroke[i] ?? 0) * w
      const dy = (stroke[i + 1] ?? 0) * w
      out.push([cx + dx * cos - dy * sin, cy + dx * sin + dy * cos])
    }
    return out
  })
}

/** Drops points closer than `INK_MIN_STEP` points to the last kept one (the stroke's end stays). */
const thin = (points: readonly [number, number][]) => {
  const out: [number, number][] = []
  for (const [i, p] of points.entries()) {
    const last = out.at(-1)
    if (
      !last ||
      i === points.length - 1 ||
      Math.hypot(p[0] - last[0], p[1] - last[1]) >= INK_MIN_STEP
    )
      out.push(p)
  }
  // Too many even so: the first ones and the end.
  return out.length > INK_MAX_POINTS ? [...out.slice(0, INK_MAX_POINTS - 1), ...out.slice(-1)] : out
}

/**
 * Pen strokes as a mark: `strokes` (in points on the page) round their
 * middle, in widths of their span. With `onto`, its strokes come first, so
 * a pen keeps adding to the same mark until it's put down.
 */
export const inkFrom = (
  id: string,
  page: { width: number; height: number },
  drawn: readonly DrawnStroke[],
  colour: string,
  onto?: InkMark,
): InkMark | null => {
  const strokes = [
    ...(onto ? inkPoints(onto, page) : []),
    ...drawn.map((s) =>
      thin(s.map((p): [number, number] => [p.x * page.width, p.y * page.height])),
    ),
  ].filter((s) => s.length > 0)
  if (strokes.length === 0) return null
  const xs = strokes.flat().map(([x]) => x)
  const ys = strokes.flat().map(([, y]) => y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  // A dot or a straight down stroke still has some width to size it by, never
  // less than a pen drawing may be (so cleaning it doesn't stretch it).
  const span = Math.max(right - left, 4, INK_MIN_WIDTH * page.width)
  const cx = (left + right) / 2
  const cy = (top + bottom) / 2
  return cleanComment({
    id,
    kind: 'ink',
    x: cx / page.width,
    y: cy / page.height,
    angle: 0,
    width: span / page.width,
    colour: onto?.colour ?? colour,
    thickness: onto?.thickness ?? INK_THICKNESS / Math.max(1, page.width),
    strokes: strokes.map((s) => s.flatMap(([x, y]) => [(x - cx) / span, (y - cy) / span])),
  })
}

/** A comment ready to draw: its box (like `markBox`) and what's in it, in the box's own points (y down). */
export type CommentShape =
  | { look: 'highlight'; box: Layout['image']; colour: string }
  | { look: 'note'; box: Layout['image']; colour: string }
  | {
      look: 'ink'
      box: Layout['image']
      colour: string
      /** The pen's width in points. */
      thickness: number
      strokes: readonly (readonly [number, number][])[]
    }

/** A comment laid out on a page of `page` points: the one layout the preview and export share. */
export const commentShape = (
  mark: CommentMark,
  page: { width: number; height: number },
): CommentShape => {
  const at = { cx: mark.x * page.width, cy: mark.y * page.height, rotation: mark.angle }
  if (mark.kind === 'highlight')
    return {
      look: 'highlight',
      box: { ...at, width: mark.width * page.width, height: mark.height * page.width },
      colour: mark.colour,
    }
  if (mark.kind === 'note') {
    const side = mark.width * page.width
    return { look: 'note', box: { ...at, width: side, height: side }, colour: mark.colour }
  }
  const w = mark.width * page.width
  const thickness = mark.thickness * page.width
  const { top, bottom } = inkSpan(mark.strokes)
  const h = Math.max(thickness, (bottom - top) * w)
  // The box holds the strokes and half the pen round them, so nothing is clipped.
  const pad = thickness / 2
  const box = { ...at, width: w + 2 * pad, height: h + 2 * pad }
  const middle = (top + bottom) / 2
  return {
    look: 'ink',
    box,
    colour: mark.colour,
    thickness,
    strokes: mark.strokes.map((s) => {
      const out: [number, number][] = []
      for (let i = 0; i + 1 < s.length; i += 2)
        out.push([box.width / 2 + (s[i] ?? 0) * w, box.height / 2 + ((s[i + 1] ?? 0) - middle) * w])
      return out
    }),
  }
}

/**
 * A note's icon in a unit square (y down): a sheet with a turned-down
 * corner and three lines of writing. Drawn the same in the preview and
 * the PDF comment's own look.
 */
export const NOTE_ICON = {
  sheet: [
    [0.08, 0.08],
    [0.92, 0.08],
    [0.92, 0.66],
    [0.66, 0.92],
    [0.08, 0.92],
  ],
  fold: [
    [0.92, 0.66],
    [0.66, 0.66],
    [0.66, 0.92],
  ],
  lines: [
    [
      [0.22, 0.3],
      [0.78, 0.3],
    ],
    [
      [0.22, 0.46],
      [0.78, 0.46],
    ],
    [
      [0.22, 0.62],
      [0.52, 0.62],
    ],
  ],
  /** The outline's and lines' width, a share of the side. */
  stroke: 0.07,
  /** Their colour: dark grey, readable on every note colour. */
  ink: '#3a3a3a',
} as const
