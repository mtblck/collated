import type { Redaction } from './model'
import { wordsText, type Change } from './pdfDiff'
import { onNewer, type Shift } from './pictureDiff'

/**
 * What a comparison's marked-up copy marks (#217): one note per place, on the
 * newer version's pages. Pure, so the dialog builds them and only the export
 * worker's core/markupPdf.ts (pdf-lib) writes them.
 */
export interface MarkupNote {
  /** The newer version's page, from 0. */
  page: number
  /** Put-in words are highlighted; a place words were taken out from, or a picture differs, is boxed. */
  kind: 'put-in' | 'taken-out' | 'differs'
  /** In fractions of the page as shown (like a black-out). */
  boxes: Redaction[]
  /** The note's words, as a PDF reader shows them. */
  text: string
}

/** Where a change with nothing put in is marked: just after the kept word before it, or the page's top corner. */
const gapAfter = (near: Redaction | undefined): Redaction => {
  if (!near) return { x0: 0.02, y0: 0.02, x1: 0.05, y1: 0.05 }
  // At the page's right edge, just inside it instead.
  const x0 = Math.min(near.x1, 0.985)
  return { x0, y0: near.y0, x1: x0 + 0.015, y1: near.y1 }
}

/** The notes for a word-by-word comparison. */
export const changeNotes = (changes: readonly Change[]): MarkupNote[] =>
  changes.flatMap((change): MarkupNote[] => {
    if (change.added.length === 0)
      return [
        {
          page: change.newerPage,
          kind: 'taken-out',
          boxes: [gapAfter(change.newerNear)],
          text: `Taken out: ${wordsText(change.removed)}`,
        },
      ]
    const text =
      change.removed.length > 0
        ? `Was: ${wordsText(change.removed)}`
        : `Put in: ${wordsText(change.added)}`
    // One note per page the words put in are on.
    const pages = [...new Set(change.added.map((w) => w.page))]
    return pages.map((page) => ({
      page,
      kind: 'put-in',
      boxes: change.added.filter((w) => w.page === page).map((w) => w.box),
      text,
    }))
  })

/** One page of a comparison by pictures: which page of each version, and where they differ. */
export interface PicturePage {
  /** The page of each version, from 0; null for a page only the other has. */
  older: number | null
  newer: number | null
  /** Places that differ, in fractions of the older page. */
  areas: Redaction[]
  /** How far the newer page sat from the older, in pixels of the drawing `width` × `height`. */
  shift: Shift
  width: number
  height: number
}

/** The notes for a comparison by pictures: each place that differs, and each page only the newer has. */
export const pictureNotes = (pages: readonly PicturePage[]): MarkupNote[] =>
  pages.flatMap(({ older, newer, areas, shift, width, height }): MarkupNote[] => {
    if (newer === null) return []
    if (older === null)
      return [
        {
          page: newer,
          kind: 'differs',
          boxes: [{ x0: 0.01, y0: 0.01, x1: 0.99, y1: 0.99 }],
          text: 'This page is only in the newer version.',
        },
      ]
    return areas.map((area) => ({
      page: newer,
      kind: 'differs',
      boxes: [onNewer(area, shift, width, height)],
      text: `Differs from page ${String(older + 1)} of the older version.`,
    }))
  })
