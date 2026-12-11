import {
  PDFDocument,
  clip,
  degrees,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  grayscale,
  rgb,
  concatTransformationMatrix,
  lineTo,
  moveTo,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
  LineCapStyle,
  LineJoinStyle,
  PDFName,
  PDFString,
  PDFHexString,
  PDFDict,
  PDFImage,
  PngEmbedder,
  type PDFContext,
  type PDFRef,
  type PDFFont,
  type PDFEmbeddedPage,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { layoutSheet, partLayout, snapPart, visiblePart, type Layout, type Part } from './geometry'
import { compressionFor, targetPixels, type Compression } from './compression'
import { contentSize, isRedacted, pictureKey, picturesOf, sizeModel } from './model'
import type { Asset, Filter, Page, Redaction, Settings } from './model'
import {
  FIELD_GREY,
  FIELD_KIND_NAMES,
  FIELD_STROKE,
  STAMP_STROKE,
  fieldBox,
  fieldName,
  isFieldMark,
  isImageMark,
  markBox,
  markTextProblems,
  vectorMark,
  type VectorMark,
} from './marks'
import { redactionShapes, wordsClear } from './redact'
import { commentShape, isCommentMark } from './comments'
import { addComment, drawComment } from './commentPdf'
import { keepComments, keepableComments } from './commentKeep'
import { FULL_IMAGE, apply, homography, type Quad } from './perspective'
import { NeedsDrawing, embedSanitized, reachesHiddenLayer, sanitizedPage } from './pdfSanitize'
import {
  addNewField,
  applyMatrix,
  drawnMatrix,
  keepFields,
  keepableWidgets,
  type Box,
  type Matrix,
} from './formKeep'
import { shrinkPageImages, type ShrinkImage } from './pdfImages'
import { stripJpegMetadata } from './jpegClean'
import { headerSize } from './imageInfo'
import { readGreyPng } from './png'
import { placeWord, type OcrWord, type WordPlacement } from './textLayer'
import { GlyphlessFont } from './glyphless'
import { visualOrder } from './scripts'
import { embedArchiveFont, makeArchival, xmlSafe } from './pdfa'
import { ocrLanguageInfo } from './ocrLanguages'
import { NUMBER_GREY } from './pageNumbers'
import { isoDay, marginMarks, usesFoot, type MarginFacts } from './margins'
import { pdfFilename } from './filename'
import {
  colourOf,
  textWidth,
  isWinAnsi,
  unsupportedCharacters,
  watermarkMark,
  type WatermarkMark,
} from './watermark'
import type { OutlineItem } from './outline'
import type { Imposition } from './impose'
import { imposePdf } from './imposePdf'

export interface BuildInput {
  settings: Settings
  /**
   * Overrides the compression implied by `settings.quality`, so a size-limited
   * export can retry at smaller steps.
   */
  compression?: Compression | null
  pages: Page[]
  /** Encrypts the PDF (AES-256) so it opens only with this. Never stored. */
  password?: string
  /** Recognised words per picture (see `pictureKey`), written as an invisible, searchable text layer. */
  text?: Record<string, OcrWord[]>
  /**
   * PDF pages to export as drawn instead of as vectors (ones that hide a
   * layer): asset id → bytes id of a JPEG of the page as the preview shows it.
   */
  rendered?: Record<string, string>
  /**
   * The file's name, for a header or footer's `{file}` (#212): a split's
   * part, say. Without it, the name the title gives.
   */
  fileName?: string
  /** Bookmarks, by page id (see core/outline.ts). Items for pages not in this file are left out. */
  outline?: OutlineItem[]
  /**
   * Prints the built pages as a booklet or a poster (#119): they become
   * sheets that hold them (see core/impose.ts). Bookmarks are left out.
   */
  print?: Imposition
  assets: Record<
    string,
    Pick<
      Asset,
      'id' | 'width' | 'height' | 'format' | 'storedTurns' | 'bytesId' | 'pdfPage' | 'dpi'
    >
  >
}

export interface BuildOptions {
  /** Returns stored bytes by `bytesId` (the same bytes imported). */
  getBytes: (bytesId: string) => Uint8Array | Promise<Uint8Array>
  /**
   * Decodes an image, filters it, resizes it and re-encodes it. Needs a
   * canvas, so the worker provides it; the result is upright (the decode
   * applies EXIF orientation).
   */
  processImage?: (bytes: Uint8Array, job: ImageJob) => Promise<Uint8Array>
  /**
   * Draws a whole page into one JPEG, watermark included (see `FlattenJob`).
   * Needs a canvas, so the worker provides it.
   */
  flattenPage?: (job: FlattenJob) => Promise<Uint8Array>
  /**
   * Re-encodes a picture inside a PDF page (see core/pdfImages.ts). Needs a
   * canvas, so the worker provides it; without it, PDF pages' pictures are
   * kept as they are whatever the compression.
   */
  shrinkImage?: ShrinkImage
  onProgress?: (done: number, total: number) => void
  /** Fixed for reproducible output in tests. */
  now?: Date
}

/** What to do to one image: the canvas side lives in lib/filterCanvas.ts. */
export interface ImageJob {
  filter: Filter
  /** Flatten this quadrilateral (fractions of the upright image) first. */
  corners: Quad | null
  /**
   * Keep only this rectangle of the upright image (no `corners`): the part a
   * page shows when Fill or a scale past 100% hides the rest. With corners,
   * the part is folded into them instead.
   */
  part: Part | null
  /**
   * Paint these rectangles of the upright image black before anything else
   * (#77), so no pixel under them reaches the output.
   */
  redactions: readonly Redaction[]
  /** Output pixels: of the part, when there is one. */
  width: number
  height: number
  format: 'jpeg' | 'png'
  /** JPEG quality, 0–1. */
  quality: number
}

/**
 * A page drawn as one picture so its watermark is part of the pixels (#78):
 * each picture as the export would embed it, placed and clipped as the
 * layout says, then the watermark over them. The canvas side lives in
 * lib/filterCanvas.ts.
 */
export interface FlattenJob {
  /** The page, in points. */
  page: { width: number; height: number }
  /** Canvas pixels per point (the canvas may cap it). */
  scale: number
  pictures: {
    /** The stored bytes; `job`, when set, is applied to them first. */
    bytes: Uint8Array
    job: ImageJob | null
    /** Where the (processed) upright image goes, as in `Layout.image`. */
    image: Layout['image']
    /** Its cell: nothing is drawn outside it. */
    clip: Layout['content']
  }[]
  /**
   * Marks over the pictures and under the watermark, in order: signatures
   * (#111) as PNG bytes and where each goes, text and stamps (#112) as
   * `vectorMark` draws them.
   */
  marks: ({ kind: 'image'; bytes: Uint8Array; image: Layout['image'] } | VectorMark)[]
  mark: WatermarkMark
  /** JPEG quality, 0–1. */
  quality: number
}

/** Flattened pages are drawn at least this sharp, so the watermark's edges are clean. */
export const FLATTEN_MIN_SCALE = 150 / 72

/**
 * Embeds an opaque greyscale PNG (a 1-bit fax page, #113) as it is: its
 * compressed data becomes the image stream, read with the same PNG
 * predictors, so it stays 1-bit and keeps its size. pdf-lib's embedPng would
 * expand it to 8-bit RGB first. Null for any other PNG.
 *
 * pdf-lib only accepts its own embedders, so this one is a PngEmbedder in
 * type with its own `embedIntoContext`; embedded at once, it never reaches
 * pdf-lib's PNG decoder.
 */
export const embedGreyPng = async (doc: PDFDocument, bytes: Uint8Array) => {
  const png = readGreyPng(bytes)
  if (!png) return null
  const embedder = Object.assign(Object.create(PngEmbedder.prototype) as PngEmbedder, {
    width: png.width,
    height: png.height,
    embedIntoContext: (context: PDFContext, ref?: PDFRef) => {
      const stream = context.stream(png.data, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: png.width,
        Height: png.height,
        BitsPerComponent: png.bitDepth,
        ColorSpace: 'DeviceGray',
        Filter: 'FlateDecode',
        DecodeParms: {
          Predictor: 15,
          Colors: 1,
          BitsPerComponent: png.bitDepth,
          Columns: png.width,
        },
      })
      if (!ref) return Promise.resolve(context.register(stream))
      context.assign(ref, stream)
      return Promise.resolve(ref)
    },
  })
  const image = PDFImage.of(doc.context.nextRef(), doc, embedder)
  await image.embed()
  return image
}

/**
 * How an image page is stored. Untouched unless it has a filter or the export
 * compresses: B&W stays lossless PNG (text edges), everything else becomes
 * JPEG at the compression's quality (0.9 when only a filter applies).
 */
export const imageJob = (
  asset: Pick<Asset, 'width' | 'height' | 'format'>,
  page: Pick<Page, 'filter'> & Partial<Pick<Page, 'corners' | 'redactions'>>,
  drawnWidthPt: number,
  compression: Compression | null,
  part: Part | null = null,
): ImageJob | null => {
  const { filter } = page
  let corners = page.corners ?? null
  const redactions = page.redactions ?? []
  if (
    asset.format === 'pdf' ||
    (filter === 'original' && !compression && !corners && !part && !redactions.length)
  ) {
    return null
  }
  const full = targetPixels(contentSize(asset, page), drawnWidthPt, compression)
  const share = part ? { x: part.x1 - part.x0, y: part.y1 - part.y0 } : { x: 1, y: 1 }
  if (part && corners) {
    // A rectangle of the flattened page is a quadrilateral of the photo.
    const h = homography(FULL_IMAGE, corners)
    const at = (x: number, y: number) => apply(h, { x, y })
    corners = [
      at(part.x0, part.y0),
      at(part.x1, part.y0),
      at(part.x1, part.y1),
      at(part.x0, part.y1),
    ]
  }
  return {
    filter,
    corners,
    part: corners ? null : part,
    redactions,
    width: Math.max(1, Math.round(full.width * share.x)),
    height: Math.max(1, Math.round(full.height * share.y)),
    // B&W stays lossless; so does a PNG that is only cropped or blacked out.
    format:
      filter === 'bw' || (filter === 'original' && !compression && asset.format === 'png')
        ? 'png'
        : 'jpeg',
    // A crop alone re-encodes at the same quality as other unavoidable re-encodes.
    quality: compression?.quality ?? (filter === 'original' ? 0.92 : 0.9),
  }
}

/**
 * The text layer's fonts: Helvetica (standard, not embedded) for words it can
 * write, and the embedded glyphless font for the rest (#94). Both are made on
 * first use, so a file only carries the fonts its words need. `keys` holds the
 * page's resource names for them, shared by every picture on the page.
 */
interface TextFonts {
  /** Unset for PDF/A, whose fonts must all be embedded: every word goes in the glyphless font. */
  standard: (() => Promise<PDFFont>) | null
  glyphless: () => GlyphlessFont
  keys: Map<object, PDFName>
}

/**
 * Invisible text (rendering mode 3) over each recognised word: selectable and
 * searchable, never drawn. Each word is squeezed horizontally to span the
 * printed word exactly. Words in Windows-1252 are set in the standard
 * Helvetica, as before #94, so Western European files don't grow; any other
 * script goes in the glyphless font. Returns how many words it wrote.
 */
const drawTextLayer = async (
  page: PDFPage,
  fonts: TextFonts,
  layout: Layout,
  words: readonly OcrWord[],
) => {
  const keyOf = (font: { name: string; ref: PDFRef }) => {
    let key = fonts.keys.get(font)
    if (!key) {
      key = page.node.newFontDictionary(font.name, font.ref)
      fonts.keys.set(font, key)
    }
    return key
  }
  let standard: PDFFont | undefined
  let written = 0
  page.pushOperators(
    pushGraphicsState(),
    beginText(),
    setTextRenderingMode(TextRenderingMode.Invisible),
  )
  const box = layout.content
  /** Where a word goes, or null if the page hides it (cropped by Fill or scale, or in the margins). */
  const shown = (word: OcrWord) => {
    const at = placeWord(layout, word)
    const midX = at.x + at.width / 2
    const midY = layout.page.height - at.y - at.size / 3
    const out =
      midX < box.x || midX > box.x + box.width || midY < box.y || midY > box.y + box.height
    return out ? null : at
  }
  /**
   * How wide a word is written. pdf.js starts a new run of text at a gap over
   * 0.6 em, and reads the runs of a right-to-left line left to right, out of
   * reading order; so a word of one stretches to leave at most half an em
   * before the next word on its line (#139). Gaps of 3 em or more are taken
   * as columns or table cells and left alone.
   */
  const reach = (at: WordPlacement, next: OcrWord | undefined) => {
    const to = next?.rtl && next.text.trim() ? shown(next) : null
    if (!to) return at.width
    const gap = to.x - (at.x + at.width)
    const same = Math.abs(to.y - at.y) < at.size / 2
    return same && gap > at.size / 2 && gap < at.size * 3 ? to.x - at.x - at.size / 2 : at.width
  }
  for (const [i, word] of words.entries()) {
    // Ligatures and other compatibility forms ("ﬁ") become plain letters,
    // which searches match.
    const text = word.text.normalize('NFKC')
    if (!text.trim()) continue
    // Words the page hides aren't on the page, so they aren't in its text either.
    const at = shown(word)
    if (!at) continue
    // A trailing space so copied text and screen readers see separate words;
    // the squeeze below spans the word itself. (Chinese and Japanese words on
    // a line are already one, see arrangeLine.)
    const spaced = `${text} `
    let font: { name: string; ref: PDFRef }
    let encoded: PDFHexString
    let natural: number
    if (fonts.standard && !word.rtl && isWinAnsi(text)) {
      standard ??= await fonts.standard()
      font = standard
      encoded = standard.encodeText(spaced)
      natural = standard.widthOfTextAtSize(text, at.size)
    } else {
      const glyphless = fonts.glyphless()
      // Only a page with over 65,000 different characters runs out.
      if (!glyphless.canEncode(spaced)) continue
      font = glyphless
      // Arabic and Hebrew go in in the order they sit on the page, which
      // readers reverse back to the order they're read in (#139).
      encoded = glyphless.encodeText(visualOrder(text) + spaced.slice(text.length))
      natural = glyphless.widthOfTextAtSize(text, at.size)
    }
    if (natural <= 0) continue
    const squeeze = reach(at, word.rtl ? words[i + 1] : undefined) / natural
    page.pushOperators(
      setFontAndSize(keyOf(font), at.size),
      setCharacterSqueeze(squeeze * 100),
      setTextMatrix(1, 0, 0, 1, at.x, at.y),
      showText(encoded),
    )
    written++
  }
  page.pushOperators(endText(), popGraphicsState())
  return written
}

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
const drawMarkText = (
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
const drawStamp = (page: PDFPage, mark: Extract<VectorMark, { kind: 'stamp' }>, height: number) => {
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
const drawWatermark = (page: PDFPage, font: PDFFont, mark: WatermarkMark, height: number) => {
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

/**
 * Writes the document outline (ISO 32000-1, 12.3.3): a linked list of items
 * per level, each opening its page whole (/Fit). Every level starts open,
 * and the reader is asked to show the bookmarks panel.
 */
const writeOutline = (doc: PDFDocument, items: OutlineItem[], pageRefs: Map<string, PDFRef>) => {
  const { context } = doc
  /** Writes one level under `parent`; returns its refs and how many items show. */
  const level = (list: OutlineItem[], parent: PDFRef) => {
    const kept = list.filter((item) => pageRefs.has(item.pageId))
    const refs = kept.map(() => context.nextRef())
    let shown = 0
    for (const [i, item] of kept.entries()) {
      const ref = refs[i]
      const page = pageRefs.get(item.pageId)
      if (!ref || !page) continue
      const dict = PDFDict.withContext(context)
      // Hex strings are UTF-16 when needed, so any name survives.
      dict.set(PDFName.of('Title'), PDFHexString.fromText(item.title))
      dict.set(PDFName.of('Parent'), parent)
      dict.set(PDFName.of('Dest'), context.obj([page, PDFName.of('Fit')]))
      const prev = refs[i - 1]
      const next = refs[i + 1]
      if (prev) dict.set(PDFName.of('Prev'), prev)
      if (next) dict.set(PDFName.of('Next'), next)
      const children = level(item.children, ref)
      if (children.first && children.last) {
        dict.set(PDFName.of('First'), children.first)
        dict.set(PDFName.of('Last'), children.last)
        dict.set(PDFName.of('Count'), context.obj(children.shown))
      }
      context.assign(ref, dict)
      shown += 1 + children.shown
    }
    return { first: refs[0], last: refs.at(-1), shown }
  }
  const root = context.nextRef()
  const top = level(items, root)
  if (!top.first || !top.last) return
  const dict = PDFDict.withContext(context)
  dict.set(PDFName.of('Type'), PDFName.of('Outlines'))
  dict.set(PDFName.of('First'), top.first)
  dict.set(PDFName.of('Last'), top.last)
  dict.set(PDFName.of('Count'), context.obj(top.shown))
  context.assign(root, dict)
  doc.catalog.set(PDFName.of('Outlines'), root)
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'))
}

export const PRODUCER = 'Collated'

/** AES-256 PDF passwords are at most 127 bytes of UTF-8 (ISO 32000-2, 7.6.4.3.3). */
export const PASSWORD_MAX_BYTES = 127

/**
 * The password as PDF readers will compare it. The spec has readers prepare
 * passwords with SASLprep, which (for anything a person types) amounts to
 * NFKC; without it "café" typed on a Mac (e + combining accent) opens nothing
 * typed elsewhere. pdf-lib truncates silently past 127 bytes, so refuse that.
 */
export const pdfPassword = (password: string) => {
  const prepared = password.normalize('NFKC')
  if (new TextEncoder().encode(prepared).length > PASSWORD_MAX_BYTES) {
    throw new Error(
      'That password is too long for a PDF: use at most 127 bytes (about 60–120 characters).',
    )
  }
  return prepared
}

/**
 * Where to put the stored content's bottom-left corner, and its size and
 * counter-clockwise rotation, in PDF space (origin bottom-left, y up).
 *
 * The layout describes the upright image in screen space. Stored content may
 * be sideways — a JPEG with EXIF orientation, a PDF page with /Rotate — so its
 * stored size is the upright size swapped and its rotation gains `storedTurns`.
 * pdf-lib's drawImage rotates counter-clockwise about (x, y); screen-space
 * clockwise becomes PDF counter-clockwise once y is flipped, hence the minus.
 */
export const placement = (layout: Layout, storedTurns: number) => {
  const { cx, cy, width, height, rotation } = layout.image
  const swap = storedTurns % 2 === 1
  const w = swap ? height : width
  const h = swap ? width : height
  const ccw = -(rotation + storedTurns * 90)
  const r = (ccw * Math.PI) / 180
  const centreY = layout.page.height - cy
  return {
    x: cx - ((w / 2) * Math.cos(r) - (h / 2) * Math.sin(r)),
    y: centreY - ((w / 2) * Math.sin(r) + (h / 2) * Math.cos(r)),
    width: w,
    height: h,
    rotate: ccw,
  }
}

/**
 * The part of a source PDF page that shows, as pdf.js renders it: the crop box
 * clipped to the media box. Embedding this box (rather than pdf-lib's default,
 * the whole media box) keeps the export identical to the thumbnail.
 */
export const visibleBox = (page: PDFPage) => {
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  const left = Math.max(media.x, crop.x)
  const bottom = Math.max(media.y, crop.y)
  const right = Math.min(media.x + media.width, crop.x + crop.width)
  const top = Math.min(media.y + media.height, crop.y + crop.height)
  return right > left && top > bottom
    ? { left, bottom, right, top }
    : { left: media.x, bottom: media.y, right: media.x + media.width, top: media.y + media.height }
}

/** A page's /Rotate as clockwise quarter turns (PDF rotation is clockwise). */
export const pageTurns = (page: PDFPage): 0 | 1 | 2 | 3 =>
  (((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3

export const buildPdf = async (input: BuildInput, options: BuildOptions): Promise<Uint8Array> => {
  const { settings, pages, assets } = input
  const compression =
    input.compression === undefined ? compressionFor(settings.quality) : input.compression
  const now = options.now ?? new Date()
  const doc = await PDFDocument.create()
  // Only what the user chose to say: no default title, no tool URL, and the
  // date without the time of day. For PDF/A, only what its XMP can hold too.
  const said = (value: string) => (settings.pdfa ? xmlSafe(value) : value).trim()
  const title = said(settings.title)
  const author = said(settings.author)
  const subject = said(settings.subject)
  const keywords = said(settings.keywords)
  if (title) doc.setTitle(title, { showInWindowTitleBar: true })
  if (author) doc.setAuthor(author)
  if (subject) doc.setSubject(subject)
  // As typed, in one string: pdf-lib would join a list with spaces.
  if (keywords) doc.setKeywords([keywords])
  doc.setCreator(PRODUCER)
  doc.setProducer(PRODUCER)
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  doc.setCreationDate(day)
  doc.setModificationDate(day)
  const facts: MarginFacts = {
    count: pages.length,
    file: (input.fileName ?? pdfFilename(settings.title, now)).replace(/\.pdf$/i, ''),
    date: isoDay(now),
  }

  // A duplicated page shares its content: embed each asset once, and parse
  // each source PDF once however many of its pages are used.
  type Embedded = ({ kind: 'image'; image: PDFImage } | { kind: 'page'; page: PDFEmbeddedPage }) & {
    turns: number
    /** Holds only the visible part of the image (see `visiblePart`). */
    cropped: boolean
  }
  const embedded = new Map<string, Embedded>()
  // PDF/A (#116): every font embedded, nothing encrypted, no PDF page copied.
  const pdfa = settings.pdfa
  if (pdfa && input.password) throw new Error('A PDF/A file can’t have a password.')
  // One Helvetica for marks, the watermark, page numbers and the text layer;
  // for PDF/A, the embedded Arimo in its place (OCR words go in the glyphless font).
  let helvetica: Promise<PDFFont> | undefined
  const standardFont = () =>
    (helvetica ??= pdfa ? embedArchiveFont(doc) : doc.embedFont(StandardFonts.Helvetica))
  let font: PDFFont | undefined
  let glyphless: GlyphlessFont | undefined
  let wordsWritten = 0
  const sources = new Map<string, Promise<PDFDocument>>()
  const source = (bytesId: string) => {
    let loaded = sources.get(bytesId)
    if (!loaded) {
      // An empty password opens the common "owner password only" PDFs, which
      // restrict editing but anyone may view.
      loaded = Promise.resolve(options.getBytes(bytesId)).then((bytes) =>
        PDFDocument.load(bytes, { password: '', updateMetadata: false }),
      )
      sources.set(bytesId, loaded)
    }
    return loaded
  }
  /**
   * Per source PDF, the longest any of its pages is drawn (in points), which
   * its pictures are shrunk for, and the pictures already shrunk.
   */
  const drawnLong = new Map<string, number>()
  const shrunk = new Map<string, Set<string>>()
  if (compression && options.shrinkImage) {
    for (const [index, page] of pages.entries()) {
      const pictures = picturesOf(page)
      if (pictures.some((slot) => !assets[slot.assetId])) continue
      const sheet = layoutSheet(
        settings,
        assets,
        page,
        page.blank ? sizeModel(pages, index) : undefined,
      )
      pictures.forEach((slot, i) => {
        const asset = assets[slot.assetId]
        const layout = sheet.pictures[i]
        if (asset?.format !== 'pdf' || !layout) return
        const long = Math.max(layout.image.width, layout.image.height)
        drawnLong.set(asset.bytesId, Math.max(drawnLong.get(asset.bytesId) ?? 0, long))
      })
    }
  }
  /**
   * What a page embeds, and the turns its stored content still needs. A
   * re-encoded image was decoded upright, so it needs none. If compressing
   * without a filter made an image bigger, the original is kept instead.
   */
  const embed = async (asset: BuildInput['assets'][string], job: ImageJob | null) => {
    const key = job
      ? `${asset.id}:${job.filter}:${job.width}x${job.height}:${job.format}:${job.quality}:${JSON.stringify(job.corners)}:${JSON.stringify(job.part)}:${JSON.stringify(job.redactions)}`
      : asset.id
    const cached = embedded.get(key)
    if (cached) return cached
    let content: Embedded
    if (asset.format === 'pdf') {
      const src = await source(asset.bytesId)
      // Fields kept fillable are rebuilt on the new page, not drawn into it (#216).
      const srcPage = sanitizedPage(
        src,
        src.getPage(asset.pdfPage ?? 0),
        keeps.get(asset.id)?.size ? (annot) => keeps.get(asset.id)?.has(annot) === true : undefined,
      )
      // Fail closed: a page that could hide something is never copied.
      if (reachesHiddenLayer(src, srcPage)) throw new NeedsDrawing([asset.id])
      // Its pictures follow the quality like photos do; its text and drawing stay (#115).
      const long = drawnLong.get(asset.bytesId)
      if (compression && options.shrinkImage && long) {
        let done = shrunk.get(asset.bytesId)
        if (!done) {
          done = new Set()
          shrunk.set(asset.bytesId, done)
        }
        // A picture may span the whole media box, of which only the visible box is drawn.
        const box = visibleBox(srcPage)
        const media = srcPage.getMediaBox()
        const spread = Math.max(
          1,
          Math.max(media.width, media.height) /
            Math.max(box.right - box.left, box.top - box.bottom),
        )
        await shrinkPageImages(srcPage, long * spread, compression, options.shrinkImage, done)
      }
      content = {
        kind: 'page',
        page: await embedSanitized(doc, src, srcPage, visibleBox(srcPage)),
        turns: asset.storedTurns,
        cropped: false,
      }
    } else {
      const original = await options.getBytes(asset.bytesId)
      let bytes = original
      let format: 'jpeg' | 'png' = asset.format
      let turns = asset.storedTurns
      let cropped = false
      if (job) {
        if (!options.processImage) throw new Error('This build can’t re-encode images.')
        const out = await options.processImage(original, job)
        // Filters, crops and black-outs must apply; plain recompression only if it helps.
        const must =
          job.filter !== 'original' ||
          job.corners !== null ||
          job.part !== null ||
          job.redactions.length > 0
        if (must || out.byteLength < original.byteLength) {
          bytes = out
          format = job.format
          turns = 0
          cropped = job.part !== null
        }
      }
      // Camera, time and GPS stay out of the file; the picture is untouched.
      const image =
        format === 'jpeg'
          ? await doc.embedJpg(stripJpegMetadata(bytes))
          : ((await embedGreyPng(doc, bytes)) ?? (await doc.embedPng(bytes)))
      content = { kind: 'image', image, turns, cropped }
    }
    embedded.set(key, content)
    return content
  }

  // PDF pages drawn as the preview shows them are JPEGs from here on: upright,
  // compressed and cropped to what shows like any photo. Layout still goes by
  // the page's own size.
  const drawings = new Map<string, BuildInput['assets'][string]>()
  for (const [assetId, bytesId] of Object.entries(input.rendered ?? {})) {
    const original = assets[assetId]
    const size = headerSize(await options.getBytes(bytesId))
    if (!original || !size) throw new Error('A drawn PDF page could not be read.')
    drawings.set(assetId, { ...original, ...size, format: 'jpeg', storedTurns: 0, bytesId })
  }

  // Every PDF page that must be drawn, found before anything is copied, so
  // the export can draw them all and build again in one round. Fail closed:
  // a page with something blacked out is never copied as vectors, whose text
  // and drawing would survive under any box (#77).
  const shown = (asset: BuildInput['assets'][string]) =>
    pages.flatMap((p) => picturesOf(p).filter((slot) => slot.assetId === asset.id))
  const toDraw = Object.values(assets).filter(
    (asset) => asset.format === 'pdf' && !drawings.has(asset.id) && shown(asset).length > 0,
  )
  const mustDraw: string[] = []
  for (const asset of toDraw) {
    // PDF/A: a copied page brings its own fonts and colours, which may not
    // conform, so every PDF page goes as it's drawn (ADR 0027).
    if (pdfa || shown(asset).some(isRedacted)) {
      mustDraw.push(asset.id)
      continue
    }
    const src = await source(asset.bytesId)
    const srcPage = sanitizedPage(src, src.getPage(asset.pdfPage ?? 0))
    if (reachesHiddenLayer(src, srcPage)) mustDraw.push(asset.id)
  }
  if (mustDraw.length) throw new NeedsDrawing(mustDraw)

  /**
   * Where a PDF page's fields go when kept (#216): the matrix `drawPage`
   * draws its visible box with, and the part of the output page it shows in
   * (its picture's clip and the page's own visible box), or null if none.
   */
  const fieldPlacement = (
    srcPage: PDFPage,
    layout: Layout,
    asset: BuildInput['assets'][string],
  ): { placed: Matrix; clip: Box | null } => {
    const shownBox = visibleBox(srcPage)
    const placed = drawnMatrix(shownBox, placement(layout, asset.storedTurns))
    const box = layout.content
    const [ax, ay] = applyMatrix(placed, shownBox.left, shownBox.bottom)
    const [bx, by] = applyMatrix(placed, shownBox.right, shownBox.top)
    const left = Math.max(box.x, Math.min(ax, bx))
    const right = Math.min(box.x + box.width, Math.max(ax, bx))
    const bottom = Math.max(layout.page.height - box.y - box.height, Math.min(ay, by))
    const top = Math.min(layout.page.height - box.y, Math.max(ay, by))
    return {
      placed,
      clip:
        right > left && top > bottom
          ? { x: left, y: bottom, width: right - left, height: top - bottom }
          : null,
    }
  }
  /**
   * What we draw on an output page that a kept field would cover (readers
   * draw fields above the page): the whole page if it has Fill and sign
   * marks or a watermark, else its page number, header, footer and Bates
   * text. Fields under them are drawn on instead.
   */
  const coveredBoxes = async (
    page: BuildInput['pages'][number],
    index: number,
    sheet: ReturnType<typeof layoutSheet>,
  ): Promise<Box[]> => {
    const whole = { x: 0, y: 0, width: sheet.page.width, height: sheet.page.height }
    const fields = (page.marks ?? []).filter(isFieldMark)
    // Comments (#218) are over the page too, as fields are, so they don't count.
    if ((page.marks ?? []).some((m) => !isFieldMark(m) && !isCommentMark(m))) return [whole]
    // A field drawn here (#219) covers only its own box.
    const boxes = fields.map((mark) => {
      const box = fieldBox(mark, sheet.page)
      return {
        x: box.cx - box.width / 2,
        y: sheet.page.height - box.cy - box.height / 2,
        width: box.width,
        height: box.height,
      }
    })
    const margins = marginMarks(settings, index, facts, sheet.page, sheet.content.x)
    const mark = watermarkMark(
      settings.watermark,
      page.id,
      sheet.page,
      sheet.content.x,
      usesFoot(margins, sheet.page),
    )
    if (mark) return [whole]
    if (!margins.length) return boxes
    font ??= await standardFont()
    const measure = font
    return [
      ...boxes,
      ...margins.map((m) => {
        const width = measure.widthOfTextAtSize(m.text, m.size)
        const x = m.align === 'left' ? m.x : m.align === 'center' ? m.x - width / 2 : m.x - width
        return { x, y: sheet.page.height - m.baseline - m.size * 0.3, width, height: m.size * 1.3 }
      }),
    ]
  }

  // A PDF's own form, kept fillable (#216, ADR 0050): only on pages copied
  // as vectors, not in a booklet or poster (their sheets draw the pages
  // again). Per page, the widgets that can be kept where it lands
  // (`keepableWidgets`); a page shown more than once keeps only those that can
  // be kept everywhere. The rest are drawn on, as without the choice.
  const keeps = new Map<string, Set<PDFDict>>()
  /** How many fields of each kind that ask nothing were added so far, to name them (#219). */
  const drawnFields = new Map<string, number>()
  if ((settings.keepForm || settings.keepComments) && !pdfa && !input.print) {
    for (const [index, page] of pages.entries()) {
      const pictures = picturesOf(page)
      if (pictures.some((slot) => !assets[slot.assetId])) continue
      const sheet = layoutSheet(
        settings,
        assets,
        page,
        page.blank ? sizeModel(pages, index) : undefined,
      )
      const covered = await coveredBoxes(page, index, sheet)
      for (const [i, slot] of pictures.entries()) {
        const asset = assets[slot.assetId]
        const layout = sheet.pictures[i]
        if (asset?.format !== 'pdf' || drawings.has(asset.id) || !layout) continue
        const src = await source(asset.bytesId)
        const srcPage = src.getPage(asset.pdfPage ?? 0)
        const { placed, clip } = fieldPlacement(srcPage, layout, asset)
        // A PDF's own comments kept as comments (#218, ADR 0057) are left out
        // of the drawing and rebuilt the same way.
        const here = new Set<PDFDict>(
          clip
            ? [
                ...(settings.keepForm ? keepableWidgets(src, srcPage, placed, clip, covered) : []),
                ...(settings.keepComments
                  ? keepableComments(src, srcPage, placed, clip, covered)
                  : []),
              ]
            : [],
        )
        const before = keeps.get(asset.id)
        keeps.set(asset.id, before ? new Set([...before].filter((w) => here.has(w))) : here)
      }
    }
  }

  for (const [index, page] of pages.entries()) {
    const pictures = picturesOf(page)
    if (
      pictures.some((slot) => !assets[slot.assetId]) ||
      (page.marks ?? []).some((mark) => isImageMark(mark) && !assets[mark.assetId])
    ) {
      throw new Error(`Page ${index + 1} refers to missing content.`)
    }
    const unwritable = [...new Set((page.marks ?? []).flatMap(markTextProblems))]
    if (unwritable.length) {
      throw new Error(
        `the text on page ${String(index + 1)} has ${unwritable.join(' ')}, which its font can’t write. Use Latin letters.`,
      )
    }
    const sheet = layoutSheet(
      settings,
      assets,
      page,
      page.blank ? sizeModel(pages, index) : undefined,
    )
    const pdfPage = doc.addPage([sheet.page.width, sheet.page.height])
    const textFonts: TextFonts = {
      standard: pdfa ? null : standardFont,
      glyphless: () => (glyphless ??= new GlyphlessFont(doc)),
      keys: new Map(),
    }
    const margins = marginMarks(settings, index, facts, sheet.page, sheet.content.x)
    const watermark = watermarkMark(
      settings.watermark,
      page.id,
      sheet.page,
      sheet.content.x,
      usesFoot(margins, sheet.page),
    )
    /** What a picture embeds: the asset, or its drawing, with the look and part that apply. */
    const prepared = pictures.flatMap((slot, i) => {
      const asset = assets[slot.assetId]
      const layout = sheet.pictures[i]
      if (!asset || !layout) return []
      const drawn = drawings.get(asset.id)
      const stored = drawn ?? asset
      // A drawn page is shown as it is: PDF pages take no crop and no filter.
      const look = drawn ? { ...slot, corners: null, filter: 'original' as const } : slot
      const visible = stored.format === 'pdf' ? null : visiblePart(layout)
      // Whole source pixels, unless corners resample anyway.
      const source = contentSize(stored, look)
      const part =
        visible && !look.corners ? snapPart(visible, source.width, source.height) : visible
      const job = imageJob(stored, look, layout.image.width, compression, part)
      return [{ i, layout, stored, look, part, job }]
    })
    // Signatures (#111), text and stamps (#112): over the pictures, anywhere
    // on the page (margins included), under the watermark and page number.
    type Drawn =
      { kind: 'image'; asset: BuildInput['assets'][string]; box: Layout['image'] } | VectorMark
    const marks = (page.marks ?? []).flatMap((mark): Drawn[] => {
      // Form fields (#219) and comments (#218) aren't drawn: they're added below.
      if (isFieldMark(mark) || isCommentMark(mark)) return []
      if (!isImageMark(mark)) return [vectorMark(mark, sheet.page)]
      const asset = assets[mark.assetId]
      const box = asset && markBox(mark, sheet.page, asset)
      return asset && box ? [{ kind: 'image', asset, box }] : []
    })
    // Burned in only where every picture is pixels: a vector page keeps its
    // text and gets the watermark as text.
    const flatten =
      watermark !== null &&
      settings.watermark.flatten &&
      prepared.every(({ stored }) => stored.format !== 'pdf')

    if (watermark && flatten) {
      if (!options.flattenPage) throw new Error('This build can’t flatten pages.')
      let scale = FLATTEN_MIN_SCALE
      const pieces: FlattenJob['pictures'] = []
      for (const { layout, stored, part, job } of prepared) {
        const placed = job && part ? partLayout(layout, part) : layout
        const pixels = job ? job.width : stored.width
        scale = Math.max(scale, pixels / placed.image.width)
        pieces.push({
          bytes: await options.getBytes(stored.bytesId),
          job,
          image: placed.image,
          clip: layout.content,
        })
      }
      // A signature keeps its own sharpness too.
      for (const m of marks) {
        if (m.kind === 'image') scale = Math.max(scale, m.asset.width / m.box.width)
      }
      const jpeg = await options.flattenPage({
        page: sheet.page,
        scale,
        pictures: pieces,
        marks: await Promise.all(
          marks.map(async (m) =>
            m.kind === 'image'
              ? {
                  kind: 'image' as const,
                  bytes: await options.getBytes(m.asset.bytesId),
                  image: m.box,
                }
              : m,
          ),
        ),
        mark: watermark,
        quality: compression?.quality ?? 0.92,
      })
      pdfPage.drawImage(await doc.embedJpg(jpeg), {
        x: 0,
        y: 0,
        width: sheet.page.width,
        height: sheet.page.height,
      })
    } else {
      for (const { layout, stored, part, job } of prepared) {
        const content = await embed(stored, job)
        const box = layout.content
        const at = placement(
          content.cropped && part ? partLayout(layout, part) : layout,
          content.turns,
        )

        // Clip to the printable area (on a combined page, the picture's own
        // cell) so a scaled-up or filled image never prints into the margins —
        // the preview clips the same way.
        pdfPage.pushOperators(
          pushGraphicsState(),
          rectangle(box.x, layout.page.height - box.y - box.height, box.width, box.height),
          clip(),
          endPath(),
        )
        const draw = { ...at, rotate: degrees(at.rotate) }
        if (content.kind === 'page') pdfPage.drawPage(content.page, draw)
        else pdfPage.drawImage(content.image, draw)
        pdfPage.pushOperators(popGraphicsState())
        const kept = keeps.get(stored.id)
        if (content.kind === 'page' && kept?.size) {
          const src = await source(stored.bytesId)
          const srcPage = src.getPage(stored.pdfPage ?? 0)
          const { placed } = fieldPlacement(srcPage, layout, stored)
          keepFields(doc, src, srcPage, pdfPage, placed, kept)
          keepComments(doc, src, srcPage, pdfPage, placed, kept)
        }
      }
      for (const m of marks) {
        if (m.kind === 'stamp') {
          drawStamp(pdfPage, m, sheet.page.height)
          continue
        }
        if (m.kind === 'text') {
          font ??= await standardFont()
          drawMarkText(pdfPage, font, m, sheet.page.height)
          continue
        }
        const content = await embed(m.asset, null)
        if (content.kind !== 'image') continue
        const at = placement({ ...sheet, image: m.box, dpi: 0 }, content.turns)
        pdfPage.drawImage(content.image, { ...at, rotate: degrees(at.rotate) })
      }
    }

    // Form fields drawn in Collated (#219, ADR 0051): real fields, over
    // everything on the page as readers draw them. A PDF/A file or a booklet
    // or poster can't carry them, so there they're their empty boxes.
    for (const mark of page.marks ?? []) {
      if (!isFieldMark(mark)) continue
      const box = fieldBox(mark, sheet.page)
      const rect = {
        x: box.cx - box.width / 2,
        y: sheet.page.height - box.cy - box.height / 2,
        width: box.width,
        height: box.height,
      }
      if (pdfa || input.print) {
        const s = FIELD_STROKE
        pdfPage.drawRectangle({
          x: rect.x + s / 2,
          y: rect.y + s / 2,
          width: Math.max(0, rect.width - s),
          height: Math.max(0, rect.height - s),
          borderColor: grayscale(FIELD_GREY),
          borderWidth: s,
        })
        continue
      }
      const kind = mark.field
      const label = fieldName(mark)
      if (!label) drawnFields.set(kind, (drawnFields.get(kind) ?? 0) + 1)
      addNewField(
        doc,
        pdfPage,
        {
          field: kind,
          label: mark.label.trim(),
          fallback: `${FIELD_KIND_NAMES[kind]} ${String(drawnFields.get(kind) ?? 1)}`,
          multiline: mark.multiline,
          options: mark.options,
          rect,
        },
        `${mark.id}:${String(index)}`,
        { grey: FIELD_GREY, stroke: FIELD_STROKE },
      )
    }

    // Comments (#218, ADR 0056): PDF comments over the page, as readers list
    // them; drawn into the page where the file can't carry them.
    for (const mark of page.marks ?? []) {
      if (!isCommentMark(mark)) continue
      const shape = commentShape(mark, sheet.page)
      if (pdfa || input.print) drawComment(doc, pdfPage, shape, sheet.page.height)
      else addComment(doc, pdfPage, mark, shape, sheet.page.height)
    }

    for (const { i, layout, stored, look } of prepared) {
      // Words under a black-out are dropped with the pixels (#77).
      const words = wordsClear(
        input.text?.[pictureKey(page, i)] ?? [],
        redactionShapes(look.redactions, stored.format === 'pdf' ? null : look.corners),
        layout.image,
      )
      if (words.length) {
        wordsWritten += await drawTextLayer(pdfPage, textFonts, layout, words)
      }
    }

    if (watermark && !flatten) {
      const missing = unsupportedCharacters(watermark.text)
      if (missing.length) {
        // Only pixels can show them; PDF pages take the watermark as text.
        const fix = settings.watermark.flatten
          ? 'Use Latin letters: PDF pages take it as text'
          : 'Use Latin letters, or burn it into the pages'
        throw new Error(`the watermark’s font has no ${missing.join(' ')}. ${fix}.`)
      }
      font ??= await standardFont()
      drawWatermark(pdfPage, font, watermark, sheet.page.height)
    }

    for (const mark of margins) {
      const missing = unsupportedCharacters(mark.text)
      if (missing.length) {
        throw new Error(
          `the header, footer or Bates text has ${missing.join(' ')}, which its font can’t write. Use Latin letters.`,
        )
      }
      font ??= await standardFont()
      const width = font.widthOfTextAtSize(mark.text, mark.size)
      pdfPage.drawText(mark.text, {
        x:
          mark.align === 'left'
            ? mark.x
            : mark.align === 'center'
              ? mark.x - width / 2
              : mark.x - width,
        y: sheet.page.height - mark.baseline,
        size: mark.size,
        font,
        color: grayscale(NUMBER_GREY),
      })
    }
    options.onProgress?.(index + 1, pages.length)
  }

  if (input.print) {
    await imposePdf(doc, input.print, standardFont)
  } else if (input.outline?.length) {
    const refs = new Map(pages.map((page, i) => [page.id, doc.getPage(i).ref]))
    writeOutline(doc, input.outline, refs)
  }

  // Its maps list the characters written, so only now are they complete.
  glyphless?.finish()
  // Screen readers pick a voice by the document's language: the language OCR
  // read the text layer in, else English.
  const lang = wordsWritten ? ocrLanguageInfo(settings.ocrLanguage).tags[0] : 'en'
  doc.catalog.set(PDFName.of('Lang'), PDFString.of(lang))
  if (pdfa) makeArchival(doc, { title, author, subject, keywords, tool: PRODUCER, date: day })

  if (input.password) {
    const password = pdfPassword(input.password)
    // Opening needs the password; once open, nothing is restricted (it's a
    // lock on the file, not DRM). The owner password is random and discarded.
    const owner = new Uint8Array(24)
    crypto.getRandomValues(owner)
    doc.encrypt({
      userPassword: password,
      ownerPassword: Array.from(owner, (b) => b.toString(16).padStart(2, '0')).join(''),
      permissions: {
        printing: 'highResolution',
        modifying: true,
        copying: true,
        annotating: true,
        fillingForms: true,
        contentAccessibility: true,
        documentAssembly: true,
      },
    })
  }

  return doc.save({ useObjectStreams: true })
}
