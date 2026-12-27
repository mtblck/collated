import { rotatedBounds, type Part } from './geometry'
import { MAX_CANVAS_PIXELS } from './limits'
import { toPixels, warpSize, type Quad } from './perspective'

/**
 * Sizes for drawing pictures on a canvas (lib/filterCanvas.ts), worked out
 * here so they can be tested without one.
 */

export interface Size {
  width: number
  height: number
}

/** `width` × `height`, scaled down only as far as the canvas limit needs, in whole pixels. */
export const withinCanvas = (width: number, height: number, limit = MAX_CANVAS_PIXELS): Size => {
  const cap = Math.min(1, Math.sqrt(limit / (width * height)))
  return {
    width: Math.max(1, Math.round(width * cap)),
    height: Math.max(1, Math.round(height * cap)),
  }
}

/** Where a picture is read from: a part of it, unless corners flatten the whole sheet. */
export interface SourceRect {
  /** The part, as fractions; the whole image when there are corners. */
  crop: Part
  sx: number
  sy: number
  sw: number
  sh: number
  /** Its size before any resizing: the part's pixels, or the flattened sheet's. */
  natural: Size
}

export const sourceRect = (
  width: number,
  height: number,
  corners: Quad | null,
  part: Part | null,
): SourceRect => {
  const crop = part && !corners ? part : { x0: 0, y0: 0, x1: 1, y1: 1 }
  const sx = crop.x0 * width
  const sy = crop.y0 * height
  const sw = Math.max(1, (crop.x1 - crop.x0) * width)
  const sh = Math.max(1, (crop.y1 - crop.y0) * height)
  const natural = corners
    ? warpSize(toPixels(corners, width, height))
    : { width: Math.round(sw), height: Math.round(sh) }
  return { crop, sx, sy, sw, sh, natural }
}

/** A picture's size so that, turned by `rotation`, its long side is at most `maxEdge`. */
export const fitTurned = (natural: Size, rotation: number, maxEdge: number): Size => {
  const bounds = rotatedBounds(natural.width, natural.height, rotation)
  const scale = Math.min(1, maxEdge / Math.max(bounds.width, bounds.height))
  return {
    width: Math.max(1, Math.round(natural.width * scale)),
    height: Math.max(1, Math.round(natural.height * scale)),
  }
}

/** The canvas a picture turned by `rotation` needs, in whole pixels. */
export const turnedCanvas = (width: number, height: number, rotation: number): Size => {
  const bounds = rotatedBounds(width, height, rotation)
  return {
    width: Math.max(1, Math.round(bounds.width)),
    height: Math.max(1, Math.round(bounds.height)),
  }
}
