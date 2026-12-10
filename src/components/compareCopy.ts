import type { Change } from '../core/pdfDiff'

/** The words Compare two PDFs (#217) uses, kept apart so tests can read them. */

export const plural = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`

export const pageWord = (page: number) => `page ${String(page + 1)}`

/** Where a change is, by the newer version's page, and the older one's when it differs. */
export const changePlace = (change: Change) =>
  change.olderPage === change.newerPage
    ? `Page ${String(change.newerPage + 1)}`
    : `Page ${String(change.newerPage + 1)} (${pageWord(change.olderPage)} before)`

/** What a set of changes amounts to, said once they're found. */
export const compareSummary = (changes: readonly Change[]) => {
  if (changes.length === 0) return 'No differences in the words.'
  const pages = new Set(changes.map((c) => c.newerPage)).size
  return `${plural(changes.length, 'change', 'changes')} on ${plural(pages, 'page', 'pages')} of the newer version.`
}
