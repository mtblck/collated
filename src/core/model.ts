import type { OcrLanguage } from './ocrLanguages'
import type { PdfImageInfo } from './pdfImages'
import { toPixels, warpSize, type Quad } from './perspective'

/**
 * The document model. Everything here is plain data so the reducer, the
 * preview and the PDF export can all be tested without a browser.
 *
 * Lengths are PDF points (1/72 in) throughout; units only appear at the UI edge.
 */

export type Unit = 'mm' | 'in'

/**
 * `image`: each page is sized to its own content (images at their file's `Asset.dpi`, else
 * `imageDpi`; PDF pages as they are).
 */
export type PageSizeId = 'a3' | 'a4' | 'a5' | 'letter' | 'legal' | 'tabloid' | 'custom' | 'image'

/** `auto` picks portrait or landscape per page to match the (rotated) image. */
export type Orientation = 'auto' | 'portrait' | 'landscape'

/** `contain` shows the whole image; `cover` fills the printable area and crops. */
export type FitMode = 'contain' | 'cover'

/**
 * How a page's image is tidied for a document: as shot, greyscale, or black
 * and white (an adaptive threshold that keeps text crisp under uneven light).
 * Images only; PDF pages are vector and pass through untouched.
 */
export type Filter = 'original' | 'grey' | 'enhance' | 'bw'

export type QuarterTurns = 0 | 1 | 2 | 3

/**
 * How images are stored in the PDF. `original` keeps them byte-for-byte; the
 * others cap each image's printed resolution and re-encode it as JPEG.
 */
export type Quality = 'original' | 'high' | 'balanced' | 'small'

export type NumberPosition = 'bottom-center' | 'bottom-right' | 'top-right'

export interface PageNumbers {
  show: boolean
  position: NumberPosition
  /** The number printed on the first page. */
  start: number
}

/** The six places a line of text can go in the margins (#212). */
export type MarginPosition =
  'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'

/**
 * A header and footer (#212): a line of text at any of the six positions,
 * where `{page}`, `{pages}`, `{date}` and `{file}` stand for the page's
 * number, the last page's number, the day of the export and the file's name.
 * Per document: never remembered for the next one.
 */
export interface HeaderFooter {
  show: boolean
  /** Empty means nothing there. */
  text: Record<MarginPosition, string>
}

/**
 * Bates numbers (#212): a prefix, a zero-padded number and a suffix on every
 * page, counting on across the files of a split. Per document.
 */
export interface Bates {
  show: boolean
  prefix: string
  suffix: string
  /** How many digits the number is padded to. */
  digits: number
  /** The number on the first page. */
  start: number
  position: MarginPosition
}

/** `diagonal` runs corner to corner through the middle; `footer` sits along the foot. */
export type WatermarkPosition = 'diagonal' | 'footer'

export type WatermarkSize = 'small' | 'medium' | 'large'

/**
 * Text stamped across pages (#78), such as "Copy for Acme Bank only", so a
 * copy of an ID can't be passed off for another use.
 */
export interface Watermark {
  show: boolean
  text: string
  position: WatermarkPosition
  size: WatermarkSize
  /** 0.1–1. */
  opacity: number
  /** `#rrggbb`. */
  colour: string
  /**
   * Also draw it into image pages' pixels, so deleting the text from the PDF
   * doesn't leave a clean copy. Pages with a vector PDF page keep it as text.
   */
  flatten: boolean
  /** Only these pages (by id), or every page when null. */
  pageIds: string[] | null
}

export interface Settings {
  size: PageSizeId
  /** Used when size is `custom`; width and height in points. */
  custom: { width: number; height: number }
  /** Display unit for custom size and margin. */
  unit: Unit
  orientation: Orientation
  /** Blank border on every side, in points. Images are clipped to it. */
  margin: number
  /** PDF title metadata and the download filename. */
  title: string
  /**
   * The PDF's author, subject and keywords (#211), as typed; empty writes
   * none. Per document like the title: never remembered between visits.
   * Missing in work saved before.
   */
  author: string
  subject: string
  keywords: string
  quality: Quality
  /** Optional ceiling on the exported file, in bytes; lower quality steps are tried to meet it. */
  maxBytes: number | null
  /** Pixels per inch for `image`-sized pages. */
  imageDpi: number
  pageNumbers: PageNumbers
  /** Missing in work saved before (#212). */
  headerFooter: HeaderFooter
  /** Missing in work saved before (#212). */
  bates: Bates
  watermark: Watermark
  /** Recognise text (on this device) and add an invisible, searchable layer. */
  ocr: boolean
  /** What OCR reads (#79). Missing in work saved before. */
  ocrLanguage: OcrLanguage
  /** Bookmark each imported file at its first page (#75). Missing in work saved before. */
  bookmarkFiles: boolean
  /**
   * Export PDF/A-2b, for archiving (#116): fonts embedded, PDF pages drawn,
   * never a password. Missing in work saved before.
   */
  pdfa: boolean
  /**
   * Keep a PDF's own form fields fillable in the export (#216, ADR 0050)
   * rather than drawing the answers onto the page. Per document, never
   * remembered; missing in work saved before.
   */
  keepForm?: boolean
  /**
   * Keep a PDF's own comments as comments in the export (#218, ADR 0057)
   * rather than drawing them onto the page. Per document, never
   * remembered; missing in work saved before.
   */
  keepComments?: boolean
}

/**
 * Metadata for one imported page source: an image, or one page of a PDF. The
 * bytes live outside React state (see import/assetStore.ts) because they can
 * be tens of megabytes each.
 */
export interface Asset {
  id: string
  name: string
  /**
   * Upright size: pixels for images (after EXIF orientation), points for PDF
   * pages (after the page's /Rotate).
   */
  width: number
  height: number
  /** How the stored bytes are embedded in the PDF. */
  format: 'jpeg' | 'png' | 'pdf'
  /**
   * Key of the stored bytes. Its own id for images; every page of an imported
   * PDF shares the PDF's bytes.
   */
  bytesId: string
  /** For `pdf` assets, the zero-based page in the source PDF. */
  pdfPage?: number
  /**
   * Clockwise rotation, in quarter turns, that the stored content needs to
   * appear upright. JPEGs kept byte-for-byte carry their EXIF orientation here
   * and PDF pages their /Rotate: the embedded content is unrotated either way,
   * so the export applies it.
   */
  storedTurns: QuarterTurns
  /** Object URL of a small upright JPEG preview. */
  thumbUrl: string
  /** Size of the stored bytes, for display (the whole file for a PDF page). */
  byteLength: number
  /**
   * When it was taken, in ms since the epoch: the photo's EXIF
   * DateTimeOriginal, else the file's modified date. For sorting.
   */
  capturedAt?: number
  /**
   * Which import it came from, for telling a pile of fronts from a pile of
   * backs: images added together share one. PDF pages go by `bytesId`.
   */
  source?: string
  /**
   * Pixels per inch the file says it was scanned at (TIFF, #113), which
   * "Match image" pages use instead of `Settings.imageDpi`. Unset when the
   * file doesn't say, and for every other format.
   */
  dpi?: number
  /**
   * The file a page came from, when one file gave several pages with their
   * own bytes (a multi-page TIFF): it gets one bookmark, like a PDF's pages
   * sharing `bytesId`.
   */
  fileId?: string
  /**
   * For `pdf` assets: the pictures the page draws that the export can shrink
   * (#115), for the size estimate. Missing in work saved before, and when
   * they couldn't be read; the estimate then counts the file as it is.
   */
  images?: PdfImageInfo[]
  /**
   * For `pdf` assets: the page has form fields to fill in (#216), so the
   * page tools offer Fill in the form. Unset in work saved before.
   */
  form?: true
  /**
   * For `pdf` assets: the page has comments the export can keep (#218), so
   * Export offers Keep comments. Unset in work saved before.
   */
  comments?: true
  /**
   * For `pdf` assets: the file needed a password, and these bytes are
   * Collated's unlocked copy, not the file as it came (#114), so its digital
   * signatures can't be checked (#220).
   */
  unlocked?: true
}

/** PDF pages are vector: printed resolution doesn't apply. */
export const isVector = (asset: Pick<Asset, 'format'>) => asset.format === 'pdf'

export interface Page {
  id: string
  assetId: string
  /** Clockwise quarter turns applied by the user. */
  turns: QuarterTurns
  /** Fine clockwise rotation in degrees, for straightening a skewed scan. */
  angle: number
  /** Multiplier on the fitted size: 1 is exactly fitted. */
  scale: number
  fit: FitMode
  filter: Filter
  /**
   * The paper's corners in the upright image, as fractions (0–1), in order
   * top-left, top-right, bottom-right, bottom-left; null for the whole image.
   * The page then shows that quadrilateral flattened to a rectangle.
   */
  corners: Quad | null
  /**
   * Areas to black out (#77), as rectangles of the upright image in fractions
   * (0–1), the space `corners` use, so a later crop doesn't move them off
   * what they cover. The export removes what's under them: image pixels are
   * painted over before anything else, a PDF page goes as a drawing, and
   * recognised words under them are dropped. Unset or empty: none. Reset
   * keeps them; only the editor takes them away.
   */
  redactions?: readonly Redaction[]
  /**
   * Set when several pictures share this page (#76). The page's own
   * `assetId` is then its first picture's and its own look is unused: each
   * picture keeps its rotation, crop and filter in its slot. Sorting and
   * duplex ordering go by `assetId`, so by the first picture.
   */
  sheet?: Sheet
  /**
   * Names a section that starts at this page: a bookmark in the exported
   * PDF (#75). As typed; trimmed on export, and blank starts none. It
   * belongs to the page, so it moves when the page does.
   */
  section?: string
  /**
   * An empty page the person inserted (#80): no picture, so `assetId` is
   * empty and its look is unused except `turns`, which turns it landscape
   * when the orientation is Auto. Sized by page setup; with "Match image"
   * it takes the size of the page before it (`sizeModel`).
   */
  blank?: true
  /**
   * What is put on the page itself, over its pictures: signatures (#111),
   * text, ticks and crosses (#112). Placed on the page, not on a
   * picture, so a combined or blank page takes them too. Unset or empty:
   * none. Reset keeps them; combining or splitting pages drops them (their
   * places mean nothing on the new pages).
   */
  marks?: readonly Mark[]
}

/**
 * Where a mark sits on its page: its middle, as fractions of the page's
 * width and height, and a clockwise turn in degrees. Fractions, so a mark
 * stays on the same part of the page when the page size changes.
 */
export interface MarkPlace {
  id: string
  x: number
  y: number
  angle: number
}

/**
 * A picture on the page: a signature (#111), or any picture such as a logo
 * (#213), as an asset (a PNG) at `width`, a fraction of the page's width;
 * its height follows the picture's own shape.
 */
export interface ImageMark extends MarkPlace {
  kind: 'signature' | 'picture'
  assetId: string
  width: number
}

/**
 * Typed text (#112): one or more lines in Helvetica, the standard font the
 * watermark uses, so only Windows-1252 characters. `size` is the font size
 * as a fraction of the page's width (so it keeps its place on a form when
 * the paper changes, as the rest of the mark does); its box follows the
 * text. `colour` is `#rrggbb`.
 */
export interface TextMark extends MarkPlace {
  kind: 'text'
  text: string
  size: number
  colour: string
}

/** A tick or a cross (#112), drawn as strokes: `width` is its side, a fraction of the page's width. */
export interface StampMark extends MarkPlace {
  kind: 'tick' | 'cross'
  width: number
  colour: string
}

/**
 * A rubber stamp (#213): one line of words, set in capitals in a frame, with
 * a date under them when `date` isn't empty (fixed when it was added). `size`
 * is the words' font size as a fraction of the page's width, as for text.
 */
export interface LabelMark extends MarkPlace {
  kind: 'label'
  text: string
  date: string
  size: number
  colour: string
}

/** What a fillable field asks for (#219): typed text, a tick, a choice from a list, or a signature. */
export type FieldKind = 'text' | 'check' | 'choice' | 'signature'

/**
 * A fillable form field drawn on the page (#219, ADR 0051): exported as a
 * real PDF form field others can fill in. `label` is what it asks (its
 * name and description in the PDF); `width` and `height` are fractions of
 * the page's width. Never turned (`angle` is 0). `options` are a list's
 * choices; `multiline` lets a text box take several lines.
 */
export interface FieldMark extends MarkPlace {
  kind: 'field'
  field: FieldKind
  label: string
  width: number
  height: number
  multiline: boolean
  options: readonly string[]
}

/**
 * A highlight (#218, ADR 0056): a see-through box over part of the page,
 * written as a PDF Highlight comment, with words of its own when `text`
 * isn't empty. `width` and `height` are fractions of the page's width, as a
 * field's are; never turned.
 */
export interface HighlightMark extends MarkPlace {
  kind: 'highlight'
  width: number
  height: number
  colour: string
  text: string
}

/** A note (#218): a sticky-note icon at its place, written as a PDF Text comment saying `text`. */
export interface NoteMark extends MarkPlace {
  kind: 'note'
  /** The icon's side, a fraction of the page's width. */
  width: number
  colour: string
  text: string
}

/**
 * Freehand pen strokes (#218), written as a PDF Ink comment. Each stroke is
 * x, y pairs from the mark's middle, in widths of the mark (so moving and
 * sizing it are as for any mark); `width` is the strokes' span across, a
 * fraction of the page's width, and `thickness` the pen's, a fraction of the
 * page's width.
 */
export interface InkMark extends MarkPlace {
  kind: 'ink'
  width: number
  colour: string
  thickness: number
  strokes: readonly (readonly number[])[]
}

/** Comments (#218): written as PDF comments other readers list, not drawn into the page. */
export type CommentMark = HighlightMark | NoteMark | InkMark

/** Everything a page can carry over its pictures. */
export type Mark = ImageMark | TextMark | StampMark | LabelMark | FieldMark | CommentMark

/**
 * How a combined page is laid out: `two` stacked along the page's long side,
 * `four` in a 2 × 2 grid, `id-card` both sides of a card at real size.
 */
export type SheetKind = 'two' | 'four' | 'id-card'

/** How many pictures each kind of sheet holds. */
export const SHEET_CAPACITY: Record<SheetKind, number> = { two: 2, four: 4, 'id-card': 2 }

/** One picture on a combined page: what a page is, less its id. */
export type Slot = Pick<Page, 'assetId'> & PageTransform

export interface Sheet {
  kind: SheetKind
  /** In reading order: left to right, then top to bottom. */
  slots: Slot[]
}

/** The pictures a page shows: none when blank, its slots when combined, else the page itself. */
export const picturesOf = (page: Page): readonly Slot[] =>
  page.blank ? [] : (page.sheet?.slots ?? [page])

/** An inserted blank page (#80). */
export const blankPage = (id: string): Page => ({
  id,
  assetId: '',
  ...DEFAULT_TRANSFORM,
  blank: true,
})

/**
 * The page a blank one takes its size from with "Match image" pages: the
 * nearest one before it with a picture, else the nearest after it.
 */
export const sizeModel = (pages: readonly Page[], index: number): Page | undefined => {
  for (let i = index - 1; i >= 0; i--) if (!pages[i]?.blank) return pages[i]
  for (let i = index + 1; i < pages.length; i++) if (!pages[i]?.blank) return pages[i]
  return undefined
}

/**
 * The key a picture's recognised words go under: the page id, plus the
 * slot's position on a combined page.
 */
export const pictureKey = (page: Pick<Page, 'id' | 'sheet'>, slot: number) =>
  page.sheet ? `${page.id}/${String(slot)}` : page.id

export type PageTransform = Pick<
  Page,
  'turns' | 'angle' | 'scale' | 'fit' | 'filter' | 'corners' | 'redactions'
>

/** A rectangle to black out, as fractions of the upright image (see `Page.redactions`). */
export interface Redaction {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Whether a picture has anything to black out. */
export const isRedacted = (picture: Pick<Page, 'redactions'>) =>
  (picture.redactions?.length ?? 0) > 0

export const DEFAULT_TRANSFORM: PageTransform = {
  turns: 0,
  angle: 0,
  scale: 1,
  fit: 'contain',
  filter: 'original',
  corners: null,
}

/**
 * The pixel size of what a page shows: the whole image, or the corrected
 * rectangle when it has corners. PDF pages ignore corners (they're vector).
 */
export const contentSize = (
  asset: Pick<Asset, 'width' | 'height'> & Partial<Pick<Asset, 'format'>>,
  page: Partial<Pick<Page, 'corners'>>,
) =>
  page.corners && asset.format !== 'pdf'
    ? warpSize(toPixels(page.corners, asset.width, asset.height))
    : { width: asset.width, height: asset.height }

export const ANGLE_LIMIT = 45
export const SCALE_MIN = 0.1
export const SCALE_MAX = 4

export interface DocState {
  settings: Settings
  assets: Record<string, Asset>
  pages: Page[]
}

/** Total clockwise rotation of a page, in degrees. */
export const pageRotation = (page: Pick<Page, 'turns' | 'angle'>): number =>
  page.turns * 90 + page.angle
