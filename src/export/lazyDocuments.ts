import type { pdfToText as Text } from './exportText'
import type { pdfToWord as Word } from './exportWord'
import type { pdfToExcel as Excel } from './exportExcel'

/**
 * Word, Excel and text export, loaded on the first such export, so their
 * layout and writers stay out of the main chunk (ADR 0062).
 */
export const pdfToText: typeof Text = async (...args) =>
  (await import('./exportText')).pdfToText(...args)
export const pdfToWord: typeof Word = async (...args) =>
  (await import('./exportWord')).pdfToWord(...args)
export const pdfToExcel: typeof Excel = async (...args) =>
  (await import('./exportExcel')).pdfToExcel(...args)
