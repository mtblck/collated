/** PDF's page-size ceiling is 14,400 pt (200 in); a page under ½ in is a mistake. */
export const PAGE_MIN = 36
export const PAGE_MAX = 14_400

/**
 * The largest image accepted at import, in pixels (width × height). Decoding
 * one means an RGBA buffer of 4 bytes a pixel — 400 MB at this cap — and the
 * crop, filter, OCR and PNG-embedding paths each decode at full size. Phone
 * photos are 12–48 MP and a 600 dpi Letter scan is 34 MP; a header claiming
 * more than this is far more likely a hostile or broken file than a page.
 */
export const MAX_IMPORT_PIXELS = 100_000_000

/**
 * Pages accepted from one PDF. Each page renders a thumbnail at import, so a
 * tiny file declaring 100,000 pages would otherwise hold the tab for minutes.
 */
export const MAX_PDF_PAGES = 500

/** The page-number field's range. */
export const PAGE_NUMBER_START_MAX = 9999

/**
 * The largest canvas drawn on, in pixels: iOS Safari refuses canvases over
 * ~16.7 megapixels.
 */
export const MAX_CANVAS_PIXELS = 16_000_000

/** Long edge of a PDF page drawn for export: about 300 dpi for Letter, within Safari's canvas limit. */
export const LAYERED_EDGE = 4096

/** AES-256 PDF passwords are at most 127 bytes of UTF-8 (ISO 32000-2, 7.6.4.3.3); the rest is dropped silently. */
export const PASSWORD_MAX_BYTES = 127
