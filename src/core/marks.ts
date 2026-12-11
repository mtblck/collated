import type { Layout } from './geometry'
import type {
  Asset,
  DocState,
  FieldKind,
  FieldMark,
  ImageMark,
  LabelMark,
  Mark,
  Page,
  StampMark,
  TextMark,
} from './model'
import { picturesOf } from './model'
import {
  cleanComment,
  commentLimits,
  commentReady,
  commentShape,
  isCommentMark,
  withCommentSize,
  type CommentShape,
} from './comments'
import { textWidth, unsupportedCharacters } from './watermark'

/**
 * Marks: what is put on a page over its pictures (#111 signatures, #112
 * text and stamps). One placement model for all of them: a middle in
 * fractions of the page, a size, and a small clockwise turn. Pure geometry
 * here; the preview draws them with CSS from `markBox`, the export with
 * pdf-lib from the same box, so both put them in the same place.
 */

const FIELD_KINDS: readonly FieldKind[] = ['text', 'check', 'choice', 'signature']

/** A mark turns at most this far either way: a signature sits on a line, not up a margin. */
export const MARK_ANGLE_LIMIT = 30
/** Narrowest and widest a picture mark may be, as a share of the page's width. */
export const MARK_MIN_WIDTH = 0.03
export const MARK_MAX_WIDTH = 1
/** A new signature is about this wide on paper (points): a written name. */
export const SIGNATURE_WIDTH = 160

const clamp = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min

/** Smallest and largest tick or cross, as a share of the page's width: a form's box, up to a big tick. */
export const STAMP_MIN_WIDTH = 0.01
export const STAMP_MAX_WIDTH = 0.5
/** Smallest and largest typed text, as a share of the page's width (about 5 and 150 pt on A4). */
export const TEXT_MIN_SIZE = 0.008
export const TEXT_MAX_SIZE = 0.25
/** Lines of text are this many font sizes apart. */
export const TEXT_LINE_HEIGHT = 1.2
/** A line's baseline sits this many font sizes below its top: room for accented capitals. */
const TEXT_ASCENT = 0.93
/** The longest text one mark holds: a form's field, not a letter. */
export const TEXT_MAX_LENGTH = 500
/** New text is about 12 pt on paper; a tick or cross about 18 pt square. */
export const TEXT_SIZE = 12
export const STAMP_WIDTH = 18

/** A picture (#213) is about this wide on paper (points) when added: a logo, not a page. */
export const PICTURE_WIDTH = 144
/** A rubber stamp's words are about this size on paper (points) when added. */
export const LABEL_SIZE = 20
/** The longest a stamp's words or date may be: a stamp, not a sentence. */
export const LABEL_MAX_LENGTH = 40
/** Field sizes (#219), fractions of the page's width: smallest and largest side. */
export const FIELD_MIN_SIDE = 0.015
export const FIELD_MAX_SIDE = 1
/** A field's label (its name and description in the PDF), and a list's choices. */
export const FIELD_LABEL_MAX_LENGTH = 80
export const FIELD_OPTION_MAX_LENGTH = 80
export const FIELD_OPTIONS_MAX = 50
/** New fields' sizes, in points: width and height. */
export const FIELD_SIZES: Record<FieldKind, { width: number; height: number }> = {
  text: { width: 180, height: 20 },
  check: { width: 14, height: 14 },
  choice: { width: 140, height: 20 },
  signature: { width: 180, height: 40 },
}
/** What each kind is called where people choose one. */
export const FIELD_KIND_NAMES: Record<FieldKind, string> = {
  text: 'Text box',
  check: 'Tick box',
  choice: 'List',
  signature: 'Signature box',
}
/** The grey a field's box is drawn in, on the page and in the PDF (0 black, 1 white). */
export const FIELD_GREY = 0.5
/** Its stroke, in points. */
export const FIELD_STROKE = 0.75

/** The stamps offered first (#213); anything else can be typed. */
export const LABEL_WORDS = ['Approved', 'Draft', 'Paid', 'Copy', 'Confidential'] as const

/** The pens marks are drawn in: black ink first. */
export const MARK_COLOURS = [
  { name: 'Black', hex: '#000000' },
  { name: 'Blue', hex: '#1d3fb8' },
  { name: 'Red', hex: '#c0262d' },
] as const
const DEFAULT_COLOUR = MARK_COLOURS[0].hex
const cleanColour = (hex: string) =>
  /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : DEFAULT_COLOUR

/** Whether a mark is drawn from a picture (a signature or any picture) rather than as text or strokes. */
export const isImageMark = (mark: Mark): mark is ImageMark =>
  mark.kind === 'signature' || mark.kind === 'picture'

/** Whether a mark is a fillable form field (#219) rather than something drawn on the page. */
export const isFieldMark = (mark: Mark): mark is FieldMark => mark.kind === 'field'

/** Whether a mark has a colour of its own from the pen colours (text, stamps, ticks and crosses). */
export const hasColour = (mark: Mark): mark is TextMark | StampMark | LabelMark =>
  !isImageMark(mark) && !isFieldMark(mark) && !isCommentMark(mark)

/** Whether a mark is drawn into the page (text, stamps, ticks and crosses), not a picture, field or comment. */
export const isVectorMark = (mark: Mark): mark is TextMark | StampMark | LabelMark =>
  hasColour(mark)

/** Whether a mark's size is a font size (text and rubber stamps) rather than a width. */
const isSized = (mark: Mark): mark is TextMark | LabelMark =>
  mark.kind === 'text' || mark.kind === 'label'

/** A mark's size: a text's or stamp's font size, or a picture's or tick's width (fractions of the page's width). */
export const sizeOf = (mark: Mark) => (isSized(mark) ? mark.size : mark.width)

/** The smallest and largest `sizeOf` a mark may have. */
export const sizeLimits = (mark: Pick<Mark, 'kind'>) =>
  mark.kind === 'highlight' || mark.kind === 'note' || mark.kind === 'ink'
    ? commentLimits(mark.kind)
    : mark.kind === 'text' || mark.kind === 'label'
      ? { min: TEXT_MIN_SIZE, max: TEXT_MAX_SIZE }
      : mark.kind === 'signature' || mark.kind === 'picture'
        ? { min: MARK_MIN_WIDTH, max: MARK_MAX_WIDTH }
        : mark.kind === 'field'
          ? { min: FIELD_MIN_SIDE, max: FIELD_MAX_SIDE }
          : { min: STAMP_MIN_WIDTH, max: STAMP_MAX_WIDTH }

/** The mark at another size (cleaned by `cleanMark`). */
export const withSize = (mark: Mark, size: number): Mark => {
  if (isSized(mark)) return { ...mark, size }
  if (isCommentMark(mark)) return withCommentSize(mark, size)
  // A field keeps its shape: both sides scale, and neither passes its limits.
  if (isFieldMark(mark)) {
    const big = Math.max(mark.width, mark.height)
    const small = Math.min(mark.width, mark.height)
    const factor = clamp(size / mark.width, FIELD_MIN_SIDE / small, FIELD_MAX_SIDE / big)
    return { ...mark, width: mark.width * factor, height: mark.height * factor }
  }
  return { ...mark, width: size }
}

/** A stamp's words or date: composed, on one line, and not too long. */
const oneLine = (text: string) =>
  Array.from(text.normalize('NFC').replace(/\s+/g, ' ')).slice(0, LABEL_MAX_LENGTH).join('')

/** One mark kept on its page (its middle on the paper) and within its size and turn limits. */
export const cleanMark = <M extends Mark>(mark: M): M => {
  const clean = (m: Mark) => m as M
  const place = {
    x: clamp(mark.x, 0, 1),
    y: clamp(mark.y, 0, 1),
    angle: clamp(mark.angle, -MARK_ANGLE_LIMIT, MARK_ANGLE_LIMIT),
  }
  if (isCommentMark(mark)) return clean(cleanComment({ ...mark, ...place }))
  const { min, max } = sizeLimits(mark)
  if (mark.kind === 'text') {
    return clean({
      ...mark,
      ...place,
      // Composed (as the font and its widths count letters), whole characters only.
      text: Array.from(mark.text.normalize('NFC').replace(/\r\n?/g, '\n'))
        .slice(0, TEXT_MAX_LENGTH)
        .join(''),
      size: clamp(mark.size, min, max),
      colour: cleanColour(mark.colour),
    })
  }
  if (mark.kind === 'label') {
    const text = oneLine(mark.text)
    const date = oneLine(mark.date)
    // No wider than the page: its width grows with its size.
    const across = labelLayout({ text, date, size: 1 }, 1).width
    return clean({
      ...mark,
      ...place,
      text,
      date,
      size: clamp(mark.size, min, Math.max(min, Math.min(max, 1 / Math.max(1e-9, across)))),
      colour: cleanColour(mark.colour),
    })
  }
  if (mark.kind === 'field') {
    const words = (text: string, most: number) =>
      Array.from(text.normalize('NFC').replace(/\s+/g, ' ').trim()).slice(0, most).join('')
    const options = [
      ...new Set(mark.options.map((o) => words(o, FIELD_OPTION_MAX_LENGTH)).filter(Boolean)),
    ].slice(0, FIELD_OPTIONS_MAX)
    const field = FIELD_KINDS.includes(mark.field) ? mark.field : 'text'
    return clean({
      ...mark,
      ...place,
      angle: 0,
      field,
      // Not trimmed at the end: the label is typed into, and a space comes before the next word.
      label: Array.from(mark.label.normalize('NFC').replace(/\s+/g, ' ').replace(/^ /, ''))
        .slice(0, FIELD_LABEL_MAX_LENGTH)
        .join(''),
      width: clamp(mark.width, min, max),
      height: clamp(mark.height, min, max),
      multiline: field === 'text' && mark.multiline,
      options,
    })
  }
  const width = clamp(mark.width, min, max)
  return clean(
    isImageMark(mark)
      ? { ...mark, ...place, width }
      : { ...mark, ...place, width, colour: cleanColour(mark.colour) },
  )
}

export const cleanMarks = (marks: readonly Mark[]): Mark[] => marks.map(cleanMark)

/** Whether a page carries any marks. */
export const hasMarks = (page: Pick<Page, 'marks'>) => (page.marks?.length ?? 0) > 0

/** Every asset a page uses: its pictures' and its signatures'. */
export const assetIdsOf = (page: Page): string[] => [
  ...picturesOf(page).map((slot) => slot.assetId),
  ...(page.marks ?? []).flatMap((mark) => (isImageMark(mark) ? [mark.assetId] : [])),
]

/**
 * Whether a mark can be drawn: a picture needs its asset, text and stamps
 * need something to say. Others are dropped (they would only fail the export, or
 * leave an empty box nobody can see).
 */
export const markReady = (mark: Mark, assets: Readonly<Record<string, unknown>>): boolean =>
  isImageMark(mark)
    ? mark.assetId in assets && assets[mark.assetId] !== undefined
    : mark.kind === 'text' || mark.kind === 'label'
      ? mark.text.trim() !== ''
      : isCommentMark(mark)
        ? commentReady(mark)
        : true

/** Every asset any page of the document uses. */
export const usedAssetIds = (state: Pick<DocState, 'pages'>) =>
  new Set(state.pages.flatMap(assetIdsOf))

/** Text laid out: its font size in points, its box, and each line's baseline from the box's top. */
export const textLayout = (mark: Pick<TextMark, 'text' | 'size'>, pageWidth: number) => {
  const size = mark.size * pageWidth
  const lines = mark.text.split('\n')
  const width = Math.max(size * 0.6, ...lines.map((line) => textWidth(line, size)))
  return {
    size,
    width,
    height: lines.length * size * TEXT_LINE_HEIGHT,
    lines: lines.map((text, i) => ({
      text,
      baseline: (i * TEXT_LINE_HEIGHT + TEXT_ASCENT) * size,
    })),
  }
}

/** Characters a text mark has that its font can't write (see `unsupportedCharacters`). */
export const markTextProblems = (mark: Mark) =>
  mark.kind === 'text'
    ? unsupportedCharacters(mark.text.replace(/\n/g, ''))
    : mark.kind === 'label'
      ? unsupportedCharacters(labelWords(mark) + mark.date)
      : []

/**
 * A stamp's words as printed: in capitals, except a letter whose capital the
 * font can't write (µ's is Greek), which stays as typed.
 */
export const labelWords = (mark: Pick<LabelMark, 'text'>) =>
  Array.from(mark.text.trim())
    .map((ch) => {
      const up = ch.toUpperCase()
      return unsupportedCharacters(up).length ? ch : up
    })
    .join('')

/** A stamp's frame, a share of its words' size; its padding and its date's size likewise. */
const LABEL_FRAME = 0.08
const LABEL_PAD_X = 0.45
const LABEL_PAD_Y = 0.3
const LABEL_DATE = 0.5
/** Capitals stand this many font sizes tall (Helvetica's cap height). */
const CAP_HEIGHT = 0.718

/**
 * A rubber stamp laid out (#213): its words and date centred on their own
 * lines inside a frame, each baseline measured from the box's top.
 */
export const labelLayout = (mark: Pick<LabelMark, 'text' | 'date' | 'size'>, pageWidth: number) => {
  const size = mark.size * pageWidth
  const dateSize = size * LABEL_DATE
  const words = labelWords(mark)
  const date = mark.date.trim()
  const top = size * LABEL_PAD_Y + size * CAP_HEIGHT
  const rows = [
    { text: words, size, baseline: top },
    ...(date
      ? [{ text: date, size: dateSize, baseline: top + size * 0.35 + dateSize * CAP_HEIGHT }]
      : []),
  ]
  const inner = Math.max(...rows.map((row) => textWidth(row.text, row.size)))
  const width = inner + 2 * size * LABEL_PAD_X
  const height = (rows.at(-1)?.baseline ?? top) + size * LABEL_PAD_Y
  return {
    size,
    width,
    height,
    frame: size * LABEL_FRAME,
    lines: rows.map((row) => ({ ...row, x: (width - textWidth(row.text, row.size)) / 2 })),
  }
}

/**
 * The strokes of a tick and a cross, in a unit square (y down), drawn with
 * round ends `STAMP_STROKE` of the side wide: the same polylines in the
 * preview (SVG), the export (PDF paths) and the burn-in canvas.
 */
export const STAMP_PATHS: Record<
  StampMark['kind'],
  readonly (readonly (readonly [number, number])[])[]
> = {
  tick: [
    [
      [0.14, 0.55],
      [0.4, 0.8],
      [0.88, 0.2],
    ],
  ],
  cross: [
    [
      [0.2, 0.2],
      [0.8, 0.8],
    ],
    [
      [0.8, 0.2],
      [0.2, 0.8],
    ],
  ],
}
export const STAMP_STROKE = 0.13

/**
 * Where a mark goes on a page of `page` points: its middle, size and turn,
 * in the shape of `Layout['image']` (screen space, y down, turned
 * clockwise about its middle), so the export places it like a picture.
 * A signature's height follows its picture (`asset`); without one, null.
 */
export function markBox(
  mark: Mark,
  page: { width: number; height: number },
  asset: Pick<Asset, 'width' | 'height'>,
): Layout['image']
export function markBox(
  mark: Mark,
  page: { width: number; height: number },
  asset?: Pick<Asset, 'width' | 'height'>,
): Layout['image'] | null
export function markBox(
  mark: Mark,
  page: { width: number; height: number },
  asset?: Pick<Asset, 'width' | 'height'>,
): Layout['image'] | null {
  if (isFieldMark(mark)) return fieldBox(mark, page)
  if (isCommentMark(mark)) return commentShape(mark, page).box
  if (!isImageMark(mark)) return vectorMark(mark, page).box
  const width = mark.width * page.width
  if (!asset) return null
  return {
    cx: mark.x * page.width,
    cy: mark.y * page.height,
    rotation: mark.angle,
    width,
    height: (width * asset.height) / Math.max(1, asset.width),
  }
}

/** A mark drawn as text or strokes rather than a picture: what the preview, export and burn-in all need. */
export type VectorMark =
  | {
      kind: 'text'
      box: Layout['image']
      /** Font size in points. */
      size: number
      colour: string
      /** Each line from `x` (0 if absent) at its own `size` (the mark's if absent). */
      lines: readonly { text: string; baseline: number; x?: number; size?: number }[]
      /** A rubber stamp's frame (#213): the stroke's width in points, drawn just inside the box. */
      frame?: number
    }
  | {
      kind: 'stamp'
      box: Layout['image']
      colour: string
      paths: (typeof STAMP_PATHS)[StampMark['kind']]
    }

/**
 * The name a field (#219) has in the PDF, from what it asks: no dots (they
 * part a field's name), no space at either end. Empty when it asks nothing,
 * and then it's named by its kind.
 */
export const fieldName = (mark: FieldMark) =>
  mark.label.replace(/\./g, ' ').replace(/\s+/g, ' ').trim()

/** Where a form field (#219) goes on a page of `page` points, like `markBox` (never turned). */
export const fieldBox = (
  mark: FieldMark,
  page: { width: number; height: number },
): Layout['image'] => ({
  cx: mark.x * page.width,
  cy: mark.y * page.height,
  rotation: 0,
  width: mark.width * page.width,
  height: mark.height * page.width,
})

/** A text or stamp mark ready to draw on a page of `page` points. */
export const vectorMark = (
  mark: TextMark | StampMark | LabelMark,
  page: { width: number; height: number },
): VectorMark => {
  const at = { cx: mark.x * page.width, cy: mark.y * page.height, rotation: mark.angle }
  if (mark.kind === 'label') {
    const { size, width, height, lines, frame } = labelLayout(mark, page.width)
    return { kind: 'text', box: { ...at, width, height }, size, colour: mark.colour, lines, frame }
  }
  if (mark.kind === 'text') {
    const { size, width, height, lines } = textLayout(mark, page.width)
    return { kind: 'text', box: { ...at, width, height }, size, colour: mark.colour, lines }
  }
  const side = mark.width * page.width
  return {
    kind: 'stamp',
    box: { ...at, width: side, height: side },
    colour: mark.colour,
    paths: STAMP_PATHS[mark.kind],
  }
}

/** A mark ready to draw: a picture and its box, or text and strokes. */
export type PlacedMark = { id: string } & (
  | { kind: 'image'; src: string; box: Layout['image'] }
  | VectorMark
  /** A form field's empty box (#219), as the PDF's field draws it before it's filled in. */
  | { kind: 'field'; box: Layout['image']; field: FieldKind }
  /** A comment (#218), as its PDF comment looks. */
  | ({ kind: 'comment' } & CommentShape)
)

/** A page's marks as the preview draws them; signatures whose picture is missing are left out. */
export const placedMarks = (
  page: Pick<Page, 'marks'>,
  size: { width: number; height: number },
  assets: Readonly<Record<string, Pick<Asset, 'width' | 'height' | 'thumbUrl'> | undefined>>,
): PlacedMark[] =>
  (page.marks ?? []).flatMap((mark): PlacedMark[] => {
    if (isFieldMark(mark)) {
      return [{ id: mark.id, kind: 'field', box: fieldBox(mark, size), field: mark.field }]
    }
    if (isCommentMark(mark)) return [{ id: mark.id, kind: 'comment', ...commentShape(mark, size) }]
    if (!isImageMark(mark)) return [{ id: mark.id, ...vectorMark(mark, size) }]
    const asset = assets[mark.assetId]
    const box = markBox(mark, size, asset)
    return asset && box ? [{ id: mark.id, kind: 'image', src: asset.thumbUrl, box }] : []
  })

/**
 * A new signature on a page: about `SIGNATURE_WIDTH` points wide (never
 * more than half the page), level, its middle at `at` (fractions; by
 * default low on the page, where signature lines usually are).
 */
export const newSignature = (
  id: string,
  assetId: string,
  page: { width: number },
  at: { x: number; y: number } = { x: 0.5, y: 0.75 },
): ImageMark =>
  cleanMark({
    id,
    kind: 'signature',
    assetId,
    x: at.x,
    y: at.y,
    angle: 0,
    width: Math.min(0.5, SIGNATURE_WIDTH / Math.max(1, page.width)),
  })

/**
 * New text on a page (#112): about `TEXT_SIZE` points, black, level, its
 * middle at `at`. Empty until typed into; empty text is dropped on Apply.
 */
export const newText = (
  id: string,
  page: { width: number },
  at: { x: number; y: number },
  text = '',
  colour: string = DEFAULT_COLOUR,
): TextMark =>
  cleanMark({
    id,
    kind: 'text',
    text,
    x: at.x,
    y: at.y,
    angle: 0,
    size: TEXT_SIZE / Math.max(1, page.width),
    colour,
  })

/**
 * A new picture on a page (#213), about `PICTURE_WIDTH` points wide (never
 * more than half the page, and a tall one no taller than most of it), level,
 * its middle at `at`.
 */
export const newPicture = (
  id: string,
  assetId: string,
  page: { width: number; height: number },
  at: { x: number; y: number },
  shape: { width: number; height: number },
): ImageMark => {
  const pageWidth = Math.max(1, page.width)
  const tallest = (0.8 * page.height * Math.max(1, shape.width)) / Math.max(1, shape.height)
  return cleanMark({
    id,
    kind: 'picture',
    assetId,
    x: at.x,
    y: at.y,
    angle: 0,
    width: Math.min(0.5, PICTURE_WIDTH / pageWidth, tallest / pageWidth),
  })
}

/** A new rubber stamp (#213): its words about `LABEL_SIZE` points, red unless another pen is chosen. */
export const newLabel = (
  id: string,
  page: { width: number },
  at: { x: number; y: number },
  text: string,
  date = '',
  colour: string = MARK_COLOURS[2].hex,
): LabelMark =>
  cleanMark({
    id,
    kind: 'label',
    text,
    date,
    x: at.x,
    y: at.y,
    angle: 0,
    size: LABEL_SIZE / Math.max(1, page.width),
    colour,
  })

/** A new tick or cross, about `STAMP_WIDTH` points square. */
export const newStamp = (
  id: string,
  kind: StampMark['kind'],
  page: { width: number },
  at: { x: number; y: number },
  colour: string = DEFAULT_COLOUR,
): StampMark =>
  cleanMark({
    id,
    kind,
    x: at.x,
    y: at.y,
    angle: 0,
    width: STAMP_WIDTH / Math.max(1, page.width),
    colour,
  })

/**
 * A new form field (#219): its kind's usual size in points (never more than
 * most of the page), level, its middle at `at`, asking nothing until it's
 * given a label.
 */
export const newField = (
  id: string,
  field: FieldKind,
  page: { width: number },
  at: { x: number; y: number },
): FieldMark => {
  const pageWidth = Math.max(1, page.width)
  const size = FIELD_SIZES[field]
  return cleanMark({
    id,
    kind: 'field',
    field,
    label: '',
    x: at.x,
    y: at.y,
    angle: 0,
    width: Math.min(0.8, size.width / pageWidth),
    height: Math.min(0.8, size.height / pageWidth),
    multiline: false,
    options: [],
  })
}

/** A field made another kind, keeping its place, label and choices; a tick box takes its own size. */
export const asFieldKind = (
  mark: FieldMark,
  field: FieldKind,
  page: { width: number },
): FieldMark => {
  if (mark.field === field) return mark
  const fresh = newField(mark.id, field, page, mark)
  const keepWidth = field !== 'check' && mark.field !== 'check'
  return cleanMark({
    ...fresh,
    label: mark.label,
    options: mark.options,
    width: keepWidth ? mark.width : fresh.width,
  })
}

/**
 * Today's date as the person's device writes it, in characters the text's
 * font has: the locale's medium date ("5 Nov 2026", "Nov 5, 2026"), or the
 * ISO date where the locale needs other letters.
 */
export const todayText = (now = new Date(), locale?: string) => {
  let text = ''
  try {
    text = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
      .format(now)
      .replace(/[\u202f\u2009]/g, ' ')
  } catch {
    // No such locale: the ISO date below.
  }
  if (text && unsupportedCharacters(text).length === 0) return text
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
