import type { PDFDict, PDFPage } from '@cantoo/pdf-lib'
import { layoutSheet, type Layout } from '../geometry'
import { isRedacted, picturesOf, sizeModel, type Page } from '../model'
import { fieldBox, isFieldMark } from '../marks'
import { isCommentMark } from '../comments'
import { keepableComments } from '../commentKeep'
import { NeedsDrawing, reachesHiddenLayer, sanitizedPage } from '../pdfSanitize'
import { applyMatrix, drawnMatrix, keepableWidgets, type Box, type Matrix } from '../formKeep'
import { headerSize } from '../imageInfo'
import { marginMarks, usesFoot } from '../margins'
import { watermarkMark } from '../watermark'
import type { BuildContext } from './context'
import type { BuildAsset } from './embed'
import { placement, visibleBox } from './placement'

/**
 * PDF pages drawn as the preview shows them are JPEGs from here on: upright,
 * compressed and cropped to what shows like any photo. Layout still goes by
 * the page's own size.
 */
export const drawnPages = async (ctx: BuildContext) => {
  const { assets, rendered } = ctx.input
  const drawings = new Map<string, BuildAsset>()
  for (const [assetId, bytesId] of Object.entries(rendered ?? {})) {
    const original = assets[assetId]
    const size = headerSize(await ctx.options.getBytes(bytesId))
    if (!original || !size) throw new Error('A drawn PDF page could not be read.')
    drawings.set(assetId, { ...original, ...size, format: 'jpeg', storedTurns: 0, bytesId })
  }
  return drawings
}

/**
 * Every PDF page that must be drawn, found before anything is copied, so the
 * export can draw them all and build again in one round. Fail closed: a page
 * with something blacked out is never copied as vectors, whose text and
 * drawing would survive under any box (#77).
 */
export const checkDrawn = async (ctx: BuildContext, drawings: ReadonlyMap<string, BuildAsset>) => {
  const { pages, assets } = ctx.input
  const shown = (asset: BuildAsset) =>
    pages.flatMap((p) => picturesOf(p).filter((slot) => slot.assetId === asset.id))
  const toDraw = Object.values(assets).filter(
    (asset) => asset.format === 'pdf' && !drawings.has(asset.id) && shown(asset).length > 0,
  )
  const mustDraw: string[] = []
  for (const asset of toDraw) {
    // PDF/A: a copied page brings its own fonts and colours, which may not
    // conform, so every PDF page goes as it's drawn (ADR 0027).
    if (ctx.pdfa || shown(asset).some(isRedacted)) {
      mustDraw.push(asset.id)
      continue
    }
    const src = await ctx.source(asset.bytesId)
    let srcPage
    try {
      srcPage = sanitizedPage(src, src.getPage(asset.pdfPage ?? 0))
    } catch {
      // Content that can't be read can't be checked or copied: it goes as drawn.
      mustDraw.push(asset.id)
      continue
    }
    if (reachesHiddenLayer(src, srcPage)) mustDraw.push(asset.id)
  }
  if (mustDraw.length) throw new NeedsDrawing(mustDraw)
}

/**
 * Where a PDF page's fields go when kept (#216): the matrix `drawPage`
 * draws its visible box with, and the part of the output page it shows in
 * (its picture's clip and the page's own visible box), or null if none.
 */
export const fieldPlacement = (
  srcPage: PDFPage,
  layout: Layout,
  asset: BuildAsset,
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
  ctx: BuildContext,
  page: Page,
  index: number,
  sheet: ReturnType<typeof layoutSheet>,
): Promise<Box[]> => {
  const { settings } = ctx.input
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
  const margins = marginMarks(settings, index, ctx.facts, sheet.page, sheet.content.x)
  const mark = watermarkMark(
    settings.watermark,
    page.id,
    sheet.page,
    sheet.content.x,
    usesFoot(margins, sheet.page),
  )
  if (mark) return [whole]
  if (!margins.length) return boxes
  const measure = await ctx.standardFont()
  return [
    ...boxes,
    ...margins.map((m) => {
      const width = measure.widthOfTextAtSize(m.text, m.size)
      const x = m.align === 'left' ? m.x : m.align === 'center' ? m.x - width / 2 : m.x - width
      return { x, y: sheet.page.height - m.baseline - m.size * 0.3, width, height: m.size * 1.3 }
    }),
  ]
}

/**
 * A PDF's own form, kept fillable (#216, ADR 0050), and its comments kept as
 * comments (#218, ADR 0057): only on pages copied as vectors, not in a
 * booklet or poster (their sheets draw the pages again). Per PDF page, the
 * annotations that can be kept where it lands (`keepableWidgets`); a page
 * shown more than once keeps only those that can be kept everywhere. The
 * rest are drawn on, as without the choice.
 */
export const keptAnnotations = async (
  ctx: BuildContext,
  drawings: ReadonlyMap<string, BuildAsset>,
) => {
  const { settings, pages, assets, print } = ctx.input
  const keeps = new Map<string, Set<PDFDict>>()
  if (!(settings.keepForm || settings.keepComments) || ctx.pdfa || print) return keeps
  for (const [index, page] of pages.entries()) {
    const pictures = picturesOf(page)
    if (pictures.some((slot) => !assets[slot.assetId])) continue
    const sheet = layoutSheet(
      settings,
      assets,
      page,
      page.blank ? sizeModel(pages, index) : undefined,
    )
    const covered = await coveredBoxes(ctx, page, index, sheet)
    for (const [i, slot] of pictures.entries()) {
      const asset = assets[slot.assetId]
      const layout = sheet.pictures[i]
      if (asset?.format !== 'pdf' || drawings.has(asset.id) || !layout) continue
      const src = await ctx.source(asset.bytesId)
      const srcPage = src.getPage(asset.pdfPage ?? 0)
      const { placed, clip } = fieldPlacement(srcPage, layout, asset)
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
  return keeps
}
