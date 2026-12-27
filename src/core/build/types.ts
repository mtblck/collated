import type { Layout, Part } from '../geometry'
import type { Compression } from '../compression'
import type { Asset, Filter, Page, Redaction, Settings } from '../model'
import type { VectorMark } from '../marks'
import type { Quad } from '../perspective'
import type { ShrinkImage } from '../pdfImages'
import type { OcrWord } from '../textLayer'
import type { WatermarkMark } from '../watermark'
import type { OutlineItem } from '../outline'
import type { Imposition } from '../impose'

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
 * lib/flattenCanvas.ts.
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
