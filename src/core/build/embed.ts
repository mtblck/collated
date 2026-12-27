import type { PDFDict, PDFEmbeddedPage, PDFImage } from '@cantoo/pdf-lib'
import { layoutSheet } from '../geometry'
import { picturesOf, sizeModel } from '../model'
import { NeedsDrawing, embedSanitized, reachesHiddenLayer, sanitizedPage } from '../pdfSanitize'
import { shrinkPageImages } from '../pdfImages'
import { stripJpegMetadata } from '../jpegClean'
import type { BuildContext } from './context'
import { embedGreyPng } from './images'
import { visibleBox } from './placement'
import type { BuildInput, ImageJob } from './types'

export type BuildAsset = BuildInput['assets'][string]

/** What a picture embeds, and the turns its stored content still needs. */
export type Embedded = (
  { kind: 'image'; image: PDFImage } | { kind: 'page'; page: PDFEmbeddedPage }
) & {
  turns: number
  /** Holds only the visible part of the image (see `visiblePart`). */
  cropped: boolean
}

/**
 * Per source PDF, the longest any of its pages is drawn (in points), which
 * its pictures are shrunk for (#115).
 */
const drawnLengths = (ctx: BuildContext) => {
  const { settings, pages, assets } = ctx.input
  const drawnLong = new Map<string, number>()
  if (!ctx.compression || !ctx.options.shrinkImage) return drawnLong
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
  return drawnLong
}

/**
 * Embeds what a page shows, each asset once however many pages use it (a
 * duplicated page shares its content). A re-encoded image was decoded
 * upright, so it needs no turns. If compressing without a filter made an
 * image bigger, the original is kept instead. `keeps` holds a PDF page's
 * annotations kept fillable or as comments, left out of its drawing.
 */
export const makeEmbedder = (ctx: BuildContext, keeps: ReadonlyMap<string, Set<PDFDict>>) => {
  const { doc, compression, options } = ctx
  const embedded = new Map<string, Embedded>()
  const drawnLong = drawnLengths(ctx)
  /** Per source PDF, the pictures already shrunk. */
  const shrunk = new Map<string, Set<string>>()
  return async (asset: BuildAsset, job: ImageJob | null) => {
    const key = job
      ? `${asset.id}:${job.filter}:${job.width}x${job.height}:${job.format}:${job.quality}:${JSON.stringify(job.corners)}:${JSON.stringify(job.part)}:${JSON.stringify(job.redactions)}`
      : asset.id
    const cached = embedded.get(key)
    if (cached) return cached
    let content: Embedded
    if (asset.format === 'pdf') {
      const src = await ctx.source(asset.bytesId)
      // Fields kept fillable are rebuilt on the new page, not drawn into it (#216).
      const kept = keeps.get(asset.id)
      const srcPage = sanitizedPage(
        src,
        src.getPage(asset.pdfPage ?? 0),
        kept?.size ? (annot) => kept.has(annot) : undefined,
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
}

export type Embed = ReturnType<typeof makeEmbedder>
