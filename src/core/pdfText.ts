/**
 * A PDF's words as plain text (#214), from what pdf.js reads for search and
 * copy: each item's string, a line break where it marks the end of a line.
 * Our OCR text layer is written so pdf.js reads it a line apiece in reading
 * order, right-to-left and Chinese/Japanese lines included (#139), so the
 * same reading serves both kinds of page. Pure, so it's tested without pdf.js.
 */

/** The part of a pdf.js text item this needs (marked-content items have no `str`). */
export type TextPiece = { str: string; hasEOL: boolean } | { type: string }

/** One page's text: trailing spaces off each line, no run of blank lines, trimmed. */
export const pageText = (items: readonly TextPiece[]): string => {
  let text = ''
  for (const item of items) {
    if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '')
  }
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/u, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * The pages' text as one file: a blank line between pages, pages with no
 * text left out, ending in a line break. Empty when no page had any words.
 */
export const documentText = (pages: readonly string[]): string => {
  const kept = pages.filter((page) => page !== '')
  return kept.length ? `${kept.join('\n\n')}\n` : ''
}
