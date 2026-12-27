import { boxDownsample } from '../core/downsample'
import type { ShrinkJob } from '../core/pdfImages'
import { context } from './filterCanvas'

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
