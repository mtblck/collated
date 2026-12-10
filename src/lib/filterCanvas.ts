import { applyFilter, filterEncoding } from '../core/filters'
import { MAX_CANVAS_PIXELS } from '../core/limits'
import type { Filter, Redaction } from '../core/model'
import type { FlattenJob, ImageJob } from '../core/pdf'
import type { ShrinkJob } from '../core/pdfImages'
import { WATERMARK_FONT } from '../core/watermark'
import { STAMP_STROKE, type VectorMark } from '../core/marks'
import { rotatedBounds, type Part } from '../core/geometry'
import { redactionShapes } from '../core/redact'
import { toPixels, warp, warpSize, type Point, type Quad } from '../core/perspective'

/**
 * Canvas side of filters and compression, usable in the page and in a worker
 * (OffscreenCanvas). Decoding with createImageBitmap applies EXIF orientation,
 * so the output is upright.
 *
 * Larger images than MAX_CANVAS_PIXELS are scaled to fit, which still leaves
 * a US Letter page well above 300 dpi.
 */
export { MAX_CANVAS_PIXELS }

const context = (canvas: OffscreenCanvas, readBack: boolean) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: readBack })
  if (!ctx) throw new Error('No canvas available to process the image.')
  return ctx
}

const FULL_PART: Part = { x0: 0, y0: 0, x1: 1, y1: 1 }

/** What a black-out is painted with. */
export const REDACTION_FILL = '#000'

/** Fills each shape (fractions of the canvas) solid black. */
const paint = (
  ctx: OffscreenCanvasRenderingContext2D,
  shapes: readonly Quad[],
  width: number,
  height: number,
) => {
  if (!shapes.length) return
  ctx.save()
  ctx.fillStyle = REDACTION_FILL
  ctx.beginPath()
  for (const shape of shapes) {
    shape.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x * width, p.y * height)
      else ctx.lineTo(p.x * width, p.y * height)
    })
    ctx.closePath()
  }
  ctx.fill('nonzero')
  ctx.restore()
}

/**
 * Whole pixels covering each box, so no partly covered pixel at an edge
 * keeps a trace of what's under it.
 */
const paintBoxes = (
  ctx: OffscreenCanvasRenderingContext2D,
  boxes: readonly Redaction[],
  width: number,
  height: number,
) => {
  ctx.save()
  ctx.fillStyle = REDACTION_FILL
  for (const box of boxes) {
    const x0 = Math.floor(box.x0 * width)
    const y0 = Math.floor(box.y0 * height)
    ctx.fillRect(x0, y0, Math.ceil(box.x1 * width) - x0, Math.ceil(box.y1 * height) - y0)
  }
  ctx.restore()
}

/**
 * The whole bitmap on a canvas (on white), scaled down only if over the
 * canvas limit, with any black-outs painted over the source pixels before
 * anything else reads them.
 */
const sourceOf = (bitmap: ImageBitmap, boxes: readonly Redaction[], readBack: boolean) => {
  const cap = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (bitmap.width * bitmap.height)))
  const width = Math.max(1, Math.round(bitmap.width * cap))
  const height = Math.max(1, Math.round(bitmap.height * cap))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = context(canvas, readBack)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  paintBoxes(ctx, boxes, width, height)
  return { canvas, ctx, width, height }
}

/** The whole bitmap as RGBA (see `sourceOf`). */
const pixelsOf = (bitmap: ImageBitmap, boxes: readonly Redaction[]) => {
  const { ctx, width, height } = sourceOf(bitmap, boxes, true)
  return { data: ctx.getImageData(0, 0, width, height).data, width, height }
}

/** The bitmap blacked out, cropped, flattened, resized and filtered, on a canvas of its own. */
const draw = async (
  source: Blob,
  size: (natural: { width: number; height: number }) => { width: number; height: number },
  filter: Filter,
  corners: Quad | null = null,
  /** Only this rectangle of the (uncornered) image. */
  part: Part | null = null,
  /** Black out these rectangles of the upright image first (#77). */
  redactions: readonly Redaction[] = [],
): Promise<OffscreenCanvas> => {
  const bitmap = await createImageBitmap(source)
  try {
    const crop = part && !corners ? part : { x0: 0, y0: 0, x1: 1, y1: 1 }
    const sx = crop.x0 * bitmap.width
    const sy = crop.y0 * bitmap.height
    const sw = Math.max(1, (crop.x1 - crop.x0) * bitmap.width)
    const sh = Math.max(1, (crop.y1 - crop.y0) * bitmap.height)
    const natural = corners
      ? warpSize(toPixels(corners, bitmap.width, bitmap.height))
      : { width: Math.round(sw), height: Math.round(sh) }
    const wanted = size(natural)
    const cap = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (wanted.width * wanted.height)))
    const width = Math.max(1, Math.round(wanted.width * cap))
    const height = Math.max(1, Math.round(wanted.height * cap))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = context(canvas, filter !== 'original')
    if (corners) {
      // Flatten the photographed sheet straight to the output size.
      const src = pixelsOf(bitmap, redactions)
      const flat = warp(
        src.data,
        src.width,
        src.height,
        toPixels(corners, src.width, src.height),
        width,
        height,
      )
      ctx.putImageData(new ImageData(flat, width, height), 0, 0)
    } else {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.imageSmoothingQuality = 'high'
      if (redactions.length) {
        // Resampled from pixels already painted over, never the originals.
        const src = sourceOf(bitmap, redactions, false)
        const kx = src.width / bitmap.width
        const ky = src.height / bitmap.height
        ctx.drawImage(src.canvas, sx * kx, sy * ky, sw * kx, sh * ky, 0, 0, width, height)
      } else ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)
    }
    if (filter !== 'original') {
      const pixels = ctx.getImageData(0, 0, width, height)
      applyFilter(pixels.data, width, height, filter)
      ctx.putImageData(pixels, 0, 0)
    }
    if (redactions.length) {
      // Again over the result, so a box stays solid black: B&W's adaptive
      // threshold would lighten the middle of a big dark area, and resampling
      // softens its edges.
      const crop = part && !corners ? part : FULL_PART
      const inCrop = ({ x, y }: Point) => ({
        x: (x - crop.x0) / (crop.x1 - crop.x0),
        y: (y - crop.y0) / (crop.y1 - crop.y0),
      })
      const shapes = redactionShapes(redactions, corners).map(([a, b, c, d]): Quad => [
        inCrop(a),
        inCrop(b),
        inCrop(c),
        inCrop(d),
      ])
      paint(ctx, shapes, width, height)
    }
    return canvas
  } finally {
    bitmap.close()
  }
}

const encode = (canvas: OffscreenCanvas, as: { type: string; quality?: number }) =>
  canvas.convertToBlob(as.quality === undefined ? { type: as.type } : as)

const render = async (
  source: Blob,
  size: (natural: { width: number; height: number }) => { width: number; height: number },
  filter: Filter,
  as: { type: string; quality?: number },
  corners: Quad | null = null,
  part: Part | null = null,
  redactions: readonly Redaction[] = [],
): Promise<Blob> => encode(await draw(source, size, filter, corners, part, redactions), as)

/** A preview copy at the source's own scale: cropped and/or filtered. */
export const previewToBlob = (source: Blob, filter: Filter, corners: Quad | null) =>
  render(
    source,
    (natural) => natural,
    filter,
    filter === 'original' ? { type: 'image/jpeg', quality: 0.85 } : filterEncoding(filter),
    corners,
  )

/** An export job: filter, resize to the job's pixels, encode as the job says. */
export const processToBlob = (source: Blob, job: ImageJob) =>
  render(
    source,
    () => ({ width: job.width, height: job.height }),
    job.filter,
    job.format === 'png' ? { type: 'image/png' } : { type: 'image/jpeg', quality: job.quality },
    job.corners,
    job.part,
    job.redactions,
  )

/** Text or a tick (#112) burned into a page, as the PDF and the preview draw it. */
const drawVectorMark = (ctx: OffscreenCanvasRenderingContext2D, mark: VectorMark) => {
  const { cx, cy, width, height, rotation } = mark.box
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((rotation * Math.PI) / 180)
  ctx.translate(-width / 2, -height / 2)
  ctx.fillStyle = mark.colour
  ctx.strokeStyle = mark.colour
  if (mark.kind === 'text') {
    if (mark.frame !== undefined) {
      ctx.lineWidth = mark.frame
      ctx.strokeRect(
        mark.frame / 2,
        mark.frame / 2,
        Math.max(0, width - mark.frame),
        Math.max(0, height - mark.frame),
      )
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fontKerning = 'none'
    for (const line of mark.lines) {
      ctx.font = `${String(line.size ?? mark.size)}px ${WATERMARK_FONT}`
      ctx.fillText(line.text, line.x ?? 0, line.baseline)
    }
  } else {
    ctx.scale(width, height)
    ctx.lineWidth = STAMP_STROKE
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (const path of mark.paths) {
      path.forEach(([u, v], i) => {
        if (i === 0) ctx.moveTo(u, v)
        else ctx.lineTo(u, v)
      })
    }
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * A whole page as one JPEG, watermark burned in (#78): white paper, each
 * picture processed as the export would embed it (black-outs included) and
 * placed as the layout says (the same turn about its centre the preview's CSS
 * makes), clipped to its cell, then any signatures, then the watermark over
 * everything.
 */
export const flattenToBlob = async (job: FlattenJob) => {
  const want = job.page.width * job.page.height * job.scale * job.scale
  const scale = job.scale * Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / want))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(job.page.width * scale)),
    Math.max(1, Math.round(job.page.height * scale)),
  )
  const ctx = context(canvas, false)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(canvas.width / job.page.width, canvas.height / job.page.height)
  ctx.imageSmoothingQuality = 'high'
  for (const picture of job.pictures) {
    const blob = new Blob([picture.bytes as Uint8Array<ArrayBuffer>])
    const { job: process } = picture
    const image = process
      ? await draw(
          blob,
          () => ({ width: process.width, height: process.height }),
          process.filter,
          process.corners,
          process.part,
          process.redactions,
        )
      : await createImageBitmap(blob)
    try {
      const { cx, cy, width, height, rotation } = picture.image
      const { x, y, width: w, height: h } = picture.clip
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.translate(cx, cy)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.drawImage(image, -width / 2, -height / 2, width, height)
      ctx.restore()
    } finally {
      if (image instanceof ImageBitmap) image.close()
    }
  }
  // Marks: over the pictures, in order, turned about their middles as the preview turns them.
  for (const placed of job.marks) {
    if (placed.kind !== 'image') {
      drawVectorMark(ctx, placed)
      continue
    }
    const image = await createImageBitmap(new Blob([placed.bytes as Uint8Array<ArrayBuffer>]))
    try {
      const { cx, cy, width, height, rotation } = placed.image
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.drawImage(image, -width / 2, -height / 2, width, height)
      ctx.restore()
    } finally {
      image.close()
    }
  }
  const { mark } = job
  const { r, g, b } = mark.colour
  ctx.save()
  ctx.globalAlpha = mark.opacity
  ctx.fillStyle = `rgb(${String(Math.round(r * 255))} ${String(Math.round(g * 255))} ${String(Math.round(b * 255))})`
  ctx.font = `${String(mark.size)}px ${WATERMARK_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  // Unkerned, as the PDF's text and the preview set it.
  ctx.fontKerning = 'none'
  ctx.translate(mark.x, mark.baseline)
  ctx.rotate((mark.angle * Math.PI) / 180)
  ctx.fillText(mark.text, 0, 0)
  ctx.restore()
  return encode(canvas, { type: 'image/jpeg', quality: job.quality })
}

/**
 * The image a page shows, as it shows it — cropped, then turned and
 * straightened — on white, at most `maxEdge` pixels on its long side. This is
 * what OCR reads, so a photo turned upright is read upright and word boxes are
 * fractions of the displayed image (see core/textLayer.ts).
 */
export const displayedToBlob = async (
  source: Blob,
  corners: Quad | null,
  rotation: number,
  maxEdge: number,
  /** Blacked out first, so OCR never reads what they hide (#77). */
  redactions: readonly Redaction[] = [],
) => {
  // Crop first, at a size whose rotated bounds fit `maxEdge`.
  const content = await createImageBitmap(
    await render(
      source,
      (natural) => {
        const bounds = rotatedBounds(natural.width, natural.height, rotation)
        const scale = Math.min(1, maxEdge / Math.max(bounds.width, bounds.height))
        return {
          width: Math.max(1, Math.round(natural.width * scale)),
          height: Math.max(1, Math.round(natural.height * scale)),
        }
      },
      'original',
      { type: 'image/png' },
      corners,
      null,
      redactions,
    ),
  )
  try {
    const bounds = rotatedBounds(content.width, content.height, rotation)
    const width = Math.max(1, Math.round(bounds.width))
    const height = Math.max(1, Math.round(bounds.height))
    const canvas = new OffscreenCanvas(width, height)
    const ctx = context(canvas, false)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.translate(width / 2, height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(content, -content.width / 2, -content.height / 2)
    return { blob: await canvas.convertToBlob({ type: 'image/png' }), width, height }
  } finally {
    content.close()
  }
}

/**
 * Raw grey or RGB pixels averaged down to `width` × `height` (a box filter:
 * every source pixel counts once), as RGBA. Done here rather than on a
 * canvas because the source can be far past the canvas limit.
 */
export const boxDownsample = (
  data: Uint8Array,
  channels: 1 | 3,
  from: { width: number; height: number },
  width: number,
  height: number,
) => {
  const out = new Uint8ClampedArray(width * height * 4)
  const column = new Int32Array(from.width)
  for (let x = 0; x < from.width; x++)
    column[x] = Math.min(width - 1, Math.floor((x * width) / from.width))
  const sums = new Float64Array(width * 3)
  const counts = new Float64Array(width)
  const flush = (row: number) => {
    for (let x = 0; x < width; x++) {
      const n = Math.max(1, counts[x] ?? 0)
      const o = (row * width + x) * 4
      out[o] = (sums[x * 3] ?? 0) / n
      out[o + 1] = (sums[x * 3 + 1] ?? 0) / n
      out[o + 2] = (sums[x * 3 + 2] ?? 0) / n
      out[o + 3] = 255
    }
    sums.fill(0)
    counts.fill(0)
  }
  let current = 0
  for (let y = 0; y < from.height; y++) {
    const row = Math.min(height - 1, Math.floor((y * height) / from.height))
    if (row !== current) {
      flush(current)
      current = row
    }
    const start = y * from.width * channels
    for (let x = 0; x < from.width; x++) {
      const c = column[x] ?? 0
      const i = start + x * channels
      const r = data[i] ?? 0
      sums[c * 3] = (sums[c * 3] ?? 0) + r
      sums[c * 3 + 1] = (sums[c * 3 + 1] ?? 0) + (channels === 3 ? (data[i + 1] ?? 0) : r)
      sums[c * 3 + 2] = (sums[c * 3 + 2] ?? 0) + (channels === 3 ? (data[i + 2] ?? 0) : r)
      counts[c] = (counts[c] ?? 0) + 1
    }
  }
  flush(current)
  return out
}

/**
 * A picture from inside a PDF page, re-encoded as a JPEG of the job's size
 * (#115). Its colour values are kept as stored (no colour management on
 * decode), since the PDF says what colour space they're in.
 */
export const shrinkToJpeg = async (job: ShrinkJob): Promise<Uint8Array> => {
  const canvas = new OffscreenCanvas(job.width, job.height)
  const ctx = context(canvas, false)
  const { source } = job
  if (source.kind === 'jpeg') {
    const bitmap = await createImageBitmap(
      new Blob([source.data as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
      { colorSpaceConversion: 'none' },
    )
    try {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, job.width, job.height)
    } finally {
      bitmap.close()
    }
  } else {
    const rgba = boxDownsample(source.data, source.channels, source, job.width, job.height)
    ctx.putImageData(new ImageData(rgba, job.width, job.height), 0, 0)
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: job.quality })
  return new Uint8Array(await blob.arrayBuffer())
}
