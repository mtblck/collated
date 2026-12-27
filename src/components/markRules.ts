import { HIGHLIGHT_COLOURS, PEN_COLOURS } from '../core/comments'
import { isFieldMark } from '../core/marks'
import type { Mark } from '../core/model'

/** Marks sized by a width and a height apart, from their corner: fields and highlights. */
const twoSided = (mark: Mark) => isFieldMark(mark) || mark.kind === 'highlight'
/** Marks that can be turned: not fields, highlights or notes, which PDF readers keep level. */
export const turnable = (mark: Mark) => !twoSided(mark) && mark.kind !== 'note'
/** The colours a mark can take: highlighter colours for highlights and notes, pen colours for the rest. */
export const coloursFor = (mark: Mark) =>
  mark.kind === 'highlight' || mark.kind === 'note' ? HIGHLIGHT_COLOURS : PEN_COLOURS
