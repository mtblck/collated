import type { PicturePage } from '../core/markupNotes'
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

/** The pages worth listing in a comparison by pictures: those that differ, or that only one version has. */
export const pictureChanges = (pages: readonly PicturePage[]) =>
  pages.filter((p) => p.older === null || p.newer === null || p.areas.length > 0)

/** Where a page of a comparison by pictures stands, for its place in the list. */
export const picturePlace = (page: PicturePage) =>
  page.newer === null
    ? `Page ${String((page.older ?? 0) + 1)} of the older version is not in the newer one.`
    : page.older === null
      ? `Page ${String(page.newer + 1)} is only in the newer version.`
      : `Page ${String(page.newer + 1)}: ${plural(page.areas.length, 'place differs', 'places differ')}.`

/** What a comparison by pictures found. */
export const pictureSummary = (pages: readonly PicturePage[], cut: boolean) => {
  const listed = pictureChanges(pages)
  const places = listed.reduce((n, p) => n + p.areas.length, 0)
  const onPages = listed.filter((p) => p.areas.length > 0).length
  const only = listed.length - onPages
  const found =
    listed.length === 0
      ? 'No differences found between the pages.'
      : [
          places > 0
            ? `${plural(places, 'place differs', 'places differ')} on ${plural(onPages, 'page', 'pages')}`
            : '',
          only > 0 ? `${plural(only, 'page is', 'pages are')} in only one version` : '',
        ]
          .filter(Boolean)
          .join(', and ') + '.'
  return cut ? `${found} Only the first ${String(pages.length)} pages were compared.` : found
}
