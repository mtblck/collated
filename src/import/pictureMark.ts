/**
 * A picture to put on a page (#213), such as a logo: drawn onto a canvas and
 * saved as a PNG, so transparency stays and nothing the file carried besides
 * its pixels (camera, place, software) comes along. Large pictures are made
 * smaller: a mark is printed a few inches wide at most.
 */

/** The longest side a picture mark keeps, in pixels: about 300 dpi at 5 inches. */
export const PICTURE_MAX_SIDE = 1600

/** The picture formats browsers draw themselves, offered by the Picture button. */
export const PICTURE_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp'

/** The size a picture is kept at: the same, or smaller to fit `PICTURE_MAX_SIDE`. */
export const pictureSize = (width: number, height: number) => {
  const scale = Math.min(1, PICTURE_MAX_SIDE / Math.max(1, width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export interface PictureBytes {
  png: Uint8Array
  width: number
  height: number
}

/** The file as a PNG of its pixels, or an error a person can act on. */
export const pictureFromFile = async (file: Blob): Promise<PictureBytes> => {
  let bitmap: ImageBitmap
  try {
    // Turned upright by its EXIF orientation, as browsers show photos.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('That file isn’t a picture this browser can open. Try a PNG or JPEG.')
  }
  try {
    const { width, height } = pictureSize(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('The picture couldn’t be drawn.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png')
    })
    if (!blob) throw new Error('The picture couldn’t be saved.')
    return { png: new Uint8Array(await blob.arrayBuffer()), width, height }
  } finally {
    bitmap.close()
  }
}
