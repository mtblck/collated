/**
 * Small values the PDF writers share (comments, kept forms and comments,
 * marked-up copies, signing, sanitised pages), so each writes them the same way.
 */

/** `n` rounded to `places` decimals. */
export const rounded = (n: number, places: number) => {
  const scale = 10 ** places
  return Math.round(n * scale) / scale
}

/** A number for a content stream: rounded, never in exponent form for these sizes. */
export const pdfNumber = (n: number, places: number) => String(rounded(n, places))

/** "D:20261211001500Z": a PDF date, in UTC, to the second. */
export const pdfDateOf = (at: Date) =>
  `D:${at
    .toISOString()
    .replace(/[-:T]/g, '')
    .replace(/\.\d+Z$/, '')}Z`

/** An annotation's /F flags: Print, so it prints as it shows. */
export const PRINT_FLAG = 4
