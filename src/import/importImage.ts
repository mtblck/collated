import type { Asset } from '../core/model'
import { headerSize, passthrough, readExifDate, type SniffedType } from '../core/imageInfo'
import { MAX_CANVAS_PIXELS } from '../core/limits'
import { assetStore } from './assetStore'
import { ImportError, assertImportPixels } from './errors'

export { ImportError } from './errors'

export interface Imported {
  assets: Asset[]
  /** Bytes to store, keyed by `Asset.bytesId`. */
  files: { id: string; bytes: Uint8Array }[]
}

export const THUMB_EDGE = 720
// Re-encoded images are scaled down to fit MAX_CANVAS_PIXELS; passthrough
// JPEGs and PNGs never touch a canvas.
export { MAX_CANVAS_PIXELS }

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement

export const makeCanvas = (width: number, height: number): AnyCanvas => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export const toBlob = (canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> =>
  'convertToBlob' in canvas
    ? canvas.convertToBlob({ type, ...(quality === undefined ? {} : { quality }) })
    : new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob)
            else reject(new ImportError('The browser could not encode this image.'))
          },
          type,
          quality,
        )
      })

/** Draws the bitmap at the given size on white (scans have no use for transparency). */
export const render = async (
  bitmap: ImageBitmap,
  width: number,
  height: number,
  type: string,
  quality?: number,
) => {
  const canvas = makeCanvas(width, height)
  // Narrowed by kind: each kind's getContext('2d') then has one return type.
  const ctx = 'convertToBlob' in canvas ? canvas.getContext('2d') : canvas.getContext('2d')
  if (!ctx) throw new ImportError('This browser has no canvas to process images with.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  return toBlob(canvas, type, quality)
}

export const fit = (width: number, height: number, maxEdge: number, maxPixels = Infinity) => {
  const scale = Math.min(
    1,
    maxEdge / Math.max(width, height),
    Math.sqrt(maxPixels / (width * height)),
  )
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/**
 * HEIC/HEIF (iPhone photos) decodes natively only in Safari. Elsewhere,
 * libheif in WebAssembly loads in its own worker on first use (~480 KB
 * gzipped), so nobody pays for it until they drop a HEIC file.
 */
const decodeHeic = async (file: Blob): Promise<ImageBitmap> => {
  const { decodeHeic: decode } = await import('./decodeHeic')
  return decode(file)
}

const decode = async (file: Blob, kind: SniffedType): Promise<ImageBitmap> => {
  try {
    // Default imageOrientation ('from-image') applies EXIF, so this is upright.
    return await createImageBitmap(file)
  } catch {
    if (kind === 'heic') {
      try {
        return await decodeHeic(file)
      } catch (error) {
        if (error instanceof ImportError) throw error
        console.error(error)
        throw new ImportError('This HEIC photo couldn’t be read. Try exporting it as JPEG.')
      }
    }
    if (kind !== 'other') {
      throw new ImportError('This image couldn’t be read. It may be damaged; try saving it again.')
    }
    throw new ImportError(
      'Not an image or PDF this browser can read. Collated takes photos and scans (JPG, PNG, HEIC, TIFF and the like) and PDFs; save it as one of those and add it again.',
    )
  }
}

/**
 * Reads one file into an asset: the bytes that will go into the PDF plus a
 * small upright preview.
 *
 * JPEG and PNG bytes are kept as they are whenever it's safe (see
 * core/imageInfo.ts), so a scan is never recompressed. Everything else the
 * browser can decode — WebP, AVIF, GIF, BMP, HEIC (natively or via libheif), mirrored-EXIF or
 * CMYK JPEGs — is re-encoded once.
 */
export const importImage = async (
  file: File,
  id: string,
  original: Uint8Array,
  kind: SniffedType,
): Promise<Imported> => {
  // Refuse an oversized image from its header (JPEG, PNG, WebP, GIF, BMP,
  // HEIC, AVIF), before the browser allocates a full-size bitmap for it (and
  // before the crop, filter, OCR and PNG-embedding paths would each decode it
  // again). The libheif worker checks again; every decode is checked after.
  const declared = headerSize(original)
  if (declared) assertImportPixels(declared.width, declared.height)
  const bitmap = await decode(file, kind)
  try {
    const { width, height } = bitmap
    // The decode is what the rest of the app works from.
    assertImportPixels(width, height)
    const thumbSize = fit(width, height, THUMB_EDGE)
    const thumb = await render(bitmap, thumbSize.width, thumbSize.height, 'image/jpeg', 0.85)

    const kept = passthrough(original)
    // Belt and braces: if our reading of the header disagrees with the
    // browser's decode, trust the browser and re-encode.
    const agrees = kept.ok && kept.width === width && kept.height === height

    let bytes = original
    let format: Asset['format'] = 'jpeg'
    let storedTurns: Asset['storedTurns'] = 0
    let size = { width, height }
    if (kept.ok && agrees) {
      format = kept.format
      storedTurns = kept.storedTurns
    } else {
      size = fit(width, height, Infinity, MAX_CANVAS_PIXELS)
      format = kind === 'png' ? 'png' : 'jpeg'
      const blob = await render(
        bitmap,
        size.width,
        size.height,
        format === 'png' ? 'image/png' : 'image/jpeg',
        format === 'png' ? undefined : 0.92,
      )
      bytes = new Uint8Array(await blob.arrayBuffer())
    }

    return {
      files: [{ id, bytes }],
      assets: [
        {
          id,
          bytesId: id,
          name: file.name || 'Pasted image',
          width: size.width,
          height: size.height,
          format,
          storedTurns,
          thumbUrl: assetStore.thumbUrl(thumb),
          byteLength: bytes.byteLength,
          capturedAt: readExifDate(original) ?? file.lastModified,
        },
      ],
    }
  } finally {
    bitmap.close()
  }
}
