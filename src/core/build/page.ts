import {
  clip,
  degrees,
  endPath,
  grayscale,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  type PDFDict,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { layoutSheet, partLayout, snapPart, visiblePart, type Layout } from '../geometry'
import { contentSize, pictureKey, picturesOf, sizeModel, type FieldMark, type Page } from '../model'
import {
  FIELD_GREY,
  FIELD_KIND_NAMES,
  FIELD_STROKE,
  fieldBox,
  fieldName,
  isFieldMark,
  isImageMark,
  markBox,
  markTextProblems,
  vectorMark,
  type VectorMark,
} from '../marks'
import { redactionShapes, wordsClear } from '../redact'
import { commentShape, isCommentMark } from '../comments'
import { addComment, drawComment } from '../commentPdf'
import { keepComments } from '../commentKeep'
import { addNewField, keepFields } from '../formKeep'
import { NUMBER_GREY } from '../pageNumbers'
import { marginMarks, usesFoot } from '../margins'
import { unsupportedCharacters, watermarkMark, type WatermarkMark } from '../watermark'
import type { BuildContext } from './context'
import type { BuildAsset, Embed } from './embed'
import { drawMarkText, drawStamp, drawWatermark } from './drawMarks'
import { imageJob } from './images'
import { fieldPlacement } from './plan'
import { placement } from './placement'
import { drawTextLayer, type TextFonts } from './textLayer'
import { FLATTEN_MIN_SCALE, type FlattenJob, type ImageJob } from './types'

/** What the page steps share across pages. */
export interface PageTools {
  embed: Embed
  /** PDF pages drawn as JPEGs (see `drawnPages`). */
  drawings: ReadonlyMap<string, BuildAsset>
  /** Annotations kept on each PDF page (see `keptAnnotations`). */
  keeps: ReadonlyMap<string, Set<PDFDict>>
  /** How many fields of each kind that ask nothing were added so far, to name them (#219). */
  drawnFields: Map<string, number>
}

/** A picture as it's embedded: the asset, or its drawing, with the look and part that apply. */
interface Prepared {
  i: number
  layout: Layout
  stored: BuildAsset
  look: ReturnType<typeof picturesOf>[number]
  part: ReturnType<typeof visiblePart>
  job: ImageJob | null
}

/** Signatures and pictures (#111), or text, stamps and ticks (#112). */
type Drawn = { kind: 'image'; asset: BuildAsset; box: Layout['image'] } | VectorMark

type Sheet = ReturnType<typeof layoutSheet>

const prepare = (ctx: BuildContext, tools: PageTools, page: Page, sheet: Sheet): Prepared[] =>
  picturesOf(page).flatMap((slot, i) => {
    const asset = ctx.input.assets[slot.assetId]
    const layout = sheet.pictures[i]
    if (!asset || !layout) return []
    const drawn = tools.drawings.get(asset.id)
    const stored = drawn ?? asset
    // A drawn page is shown as it is: PDF pages take no crop and no filter.
    const look = drawn ? { ...slot, corners: null, filter: 'original' as const } : slot
    const visible = stored.format === 'pdf' ? null : visiblePart(layout)
    // Whole source pixels, unless corners resample anyway.
    const source = contentSize(stored, look)
    const part = visible && !look.corners ? snapPart(visible, source.width, source.height) : visible
    const job = imageJob(stored, look, layout.image.width, ctx.compression, part)
    return [{ i, layout, stored, look, part, job }]
  })

/** The page as one JPEG with its watermark burned in (#78). */
const drawFlattened = async (
  ctx: BuildContext,
  pdfPage: PDFPage,
  sheet: Sheet,
  prepared: Prepared[],
  marks: Drawn[],
  watermark: WatermarkMark,
) => {
  const { options, doc } = ctx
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
          ? { kind: 'image' as const, bytes: await options.getBytes(m.asset.bytesId), image: m.box }
          : m,
      ),
    ),
    mark: watermark,
    quality: ctx.compression?.quality ?? 0.92,
  })
  pdfPage.drawImage(await doc.embedJpg(jpeg), {
    x: 0,
    y: 0,
    width: sheet.page.width,
    height: sheet.page.height,
  })
}

/** Each picture clipped to its cell, a kept PDF page's fields and comments, then the marks. */
const drawContent = async (
  ctx: BuildContext,
  tools: PageTools,
  pdfPage: PDFPage,
  sheet: Sheet,
  prepared: Prepared[],
  marks: Drawn[],
) => {
  for (const { layout, stored, part, job } of prepared) {
    const content = await tools.embed(stored, job)
    const box = layout.content
    const at = placement(content.cropped && part ? partLayout(layout, part) : layout, content.turns)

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
    const kept = tools.keeps.get(stored.id)
    if (content.kind === 'page' && kept?.size) {
      const src = await ctx.source(stored.bytesId)
      const srcPage = src.getPage(stored.pdfPage ?? 0)
      const { placed } = fieldPlacement(srcPage, layout, stored)
      keepFields(ctx.doc, src, srcPage, pdfPage, placed, kept)
      keepComments(ctx.doc, src, srcPage, pdfPage, placed, kept)
    }
  }
  for (const m of marks) {
    if (m.kind === 'stamp') {
      drawStamp(pdfPage, m, sheet.page.height)
      continue
    }
    if (m.kind === 'text') {
      drawMarkText(pdfPage, await ctx.standardFont(), m, sheet.page.height)
      continue
    }
    const content = await tools.embed(m.asset, null)
    if (content.kind !== 'image') continue
    const at = placement({ ...sheet, image: m.box, dpi: 0 }, content.turns)
    pdfPage.drawImage(content.image, { ...at, rotate: degrees(at.rotate) })
  }
}

/**
 * Form fields drawn in Collated (#219, ADR 0051): real fields, over
 * everything on the page as readers draw them. A PDF/A file or a booklet or
 * poster can't carry them, so there they're their empty boxes.
 */
const drawFields = (
  ctx: BuildContext,
  tools: PageTools,
  pdfPage: PDFPage,
  sheet: Sheet,
  fields: FieldMark[],
  index: number,
) => {
  for (const mark of fields) {
    const box = fieldBox(mark, sheet.page)
    const rect = {
      x: box.cx - box.width / 2,
      y: sheet.page.height - box.cy - box.height / 2,
      width: box.width,
      height: box.height,
    }
    if (ctx.pdfa || ctx.input.print) {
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
    if (!fieldName(mark)) tools.drawnFields.set(kind, (tools.drawnFields.get(kind) ?? 0) + 1)
    addNewField(
      ctx.doc,
      pdfPage,
      {
        field: kind,
        label: mark.label.trim(),
        fallback: `${FIELD_KIND_NAMES[kind]} ${String(tools.drawnFields.get(kind) ?? 1)}`,
        multiline: mark.multiline,
        options: mark.options,
        rect,
      },
      `${mark.id}:${String(index)}`,
      { grey: FIELD_GREY, stroke: FIELD_STROKE },
    )
  }
}

/** Page numbers, header, footer and Bates text (#212), as `marginMarks` lays them out. */
const drawMargins = async (
  ctx: BuildContext,
  pdfPage: PDFPage,
  sheet: Sheet,
  margins: ReturnType<typeof marginMarks>,
) => {
  for (const mark of margins) {
    const missing = unsupportedCharacters(mark.text)
    if (missing.length) {
      throw new Error(
        `the header, footer or Bates text has ${missing.join(' ')}, which its font can’t write. Use Latin letters.`,
      )
    }
    const font = await ctx.standardFont()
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
}

/**
 * One output page: its pictures (or one burned-in JPEG), marks, fields and
 * comments, the text layer, the watermark and the margin text, in that
 * order. Returns how many words of text layer it wrote.
 */
export const drawPage = async (
  ctx: BuildContext,
  tools: PageTools,
  page: Page,
  index: number,
): Promise<number> => {
  const { settings, pages, assets } = ctx.input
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
  const pdfPage = ctx.doc.addPage([sheet.page.width, sheet.page.height])
  const textFonts: TextFonts = {
    standard: ctx.pdfa ? null : ctx.standardFont,
    glyphless: ctx.glyphless,
    keys: new Map(),
  }
  const margins = marginMarks(settings, index, ctx.facts, sheet.page, sheet.content.x)
  const watermark = watermarkMark(
    settings.watermark,
    page.id,
    sheet.page,
    sheet.content.x,
    usesFoot(margins, sheet.page),
  )
  const prepared = prepare(ctx, tools, page, sheet)
  // Signatures (#111), text and stamps (#112): over the pictures, anywhere
  // on the page (margins included), under the watermark and page number.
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

  if (watermark && flatten) await drawFlattened(ctx, pdfPage, sheet, prepared, marks, watermark)
  else await drawContent(ctx, tools, pdfPage, sheet, prepared, marks)

  drawFields(ctx, tools, pdfPage, sheet, (page.marks ?? []).filter(isFieldMark), index)

  // Comments (#218, ADR 0056): PDF comments over the page, as readers list
  // them; drawn into the page where the file can't carry them.
  for (const mark of page.marks ?? []) {
    if (!isCommentMark(mark)) continue
    const shape = commentShape(mark, sheet.page)
    if (ctx.pdfa || ctx.input.print) drawComment(ctx.doc, pdfPage, shape, sheet.page.height)
    else addComment(ctx.doc, pdfPage, mark, shape, sheet.page.height)
  }

  let written = 0
  for (const { i, layout, stored, look } of prepared) {
    // Words under a black-out are dropped with the pixels (#77).
    const words = wordsClear(
      ctx.input.text?.[pictureKey(page, i)] ?? [],
      redactionShapes(look.redactions, stored.format === 'pdf' ? null : look.corners),
      layout.image,
    )
    if (words.length) written += await drawTextLayer(pdfPage, textFonts, layout, words)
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
    drawWatermark(pdfPage, await ctx.standardFont(), watermark, sheet.page.height)
  }

  await drawMargins(ctx, pdfPage, sheet, margins)
  return written
}
