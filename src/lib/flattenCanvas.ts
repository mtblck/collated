import { MAX_CANVAS_PIXELS } from '../core/limits'
import type { FlattenJob } from '../core/pdf'
import { WATERMARK_FONT } from '../core/watermark'
import { STAMP_STROKE, type VectorMark } from '../core/marks'
import { context, draw, encode } from './filterCanvas'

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
