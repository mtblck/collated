/**
 * Counts for mattblack.space's dashboard, through the peepless package
 * (mtblck/peepless; mtblck/dashboard docs/events.md and its ADR 0033). Daily
 * totals only: a page view sends the page's kind (a pattern from `ROUTES`,
 * never the address) and the referring site's hostname, and an action sends
 * its name. Never a file, a title, a setting or anything about the person.
 * Same-origin: vercel.json rewrites /_mb/events to the counter, so the CSP
 * stays connect-src 'self'. peepless sends nothing off collatedpdf.com
 * (localhost, previews, tests), in automated browsers (so verify sends
 * nothing), while a page is prerendered, or from a device opted out with
 * ?mb-ignore. ADR 0036.
 */
import { start, track as send } from 'peepless'
import { isRedacted, picturesOf, type Page } from '../core/model'
import { TASK_CATALOG, taskUrl } from '../core/taskCatalog'

/**
 * What Collated counts; each must be listed for "collated" in the dashboard's
 * projects.json (at most 10). `files_added`, `scanned`, `shared_in`: pages
 * added, by any way, by the scan camera, or sent from another app (shared or
 * opened with Collated), once a page load each. `exported`: a PDF saved
 * (`searchable` and `booklet` when it was made with searchable text, or as a
 * booklet or poster). `images_saved`: pages saved or shared as images.
 * `signed`, `blacked_out`: either kind of save had a mark (signature, text,
 * tick) or a black-out on it. `support_opened`: a Ko-fi link followed.
 */
export type Action =
  | 'files_added'
  | 'scanned'
  | 'shared_in'
  | 'exported'
  | 'images_saved'
  | 'searchable'
  | 'signed'
  | 'blacked_out'
  | 'booklet'
  | 'support_opened'

/**
 * Page kinds, the same as projects.json's `pageTypes` for "collated": the
 * app, the task pages, the guide, and the privacy notice and terms. Only the
 * matching pattern is sent.
 */
export const ROUTES: readonly string[] = [
  '/',
  '/tools/*',
  ...TASK_CATALOG.map((task) => `${taskUrl(task)}*`),
  '/docs/*',
  '/privacy/*',
  '/terms/*',
]

/** How every page starts peepless: the app here, the docs and task pages through peepless.js's data attributes (docs-site.ts). */
export const COUNTER = {
  project: 'collated',
  host: 'collatedpdf.com',
  // Matt's counter and opt-out name, not peepless's defaults.
  endpoint: '/_mb/events',
  ignoreParam: 'mb-ignore',
} as const

/** Ko-fi links: the footer's, the More menu's and the floating Support button. */
const SUPPORT = 'a[href^="https://ko-fi.com/"]'

/** Page views and engaged visits, and support links followed. Once per page load, from main.tsx. */
export function startCounting(): void {
  start({ ...COUNTER, routes: ROUTES })
  document.addEventListener(
    'click',
    (event) => {
      if (event.target instanceof Element && event.target.closest(SUPPORT)) track('support_opened')
    },
    { capture: true },
  )
}

/** @param key Count this action once per key per page load. */
export const track = (action: Action, key?: string): void => {
  send(action, key)
}

/** Counts each of these actions. */
export const trackAll = (actions: readonly Action[]): void => {
  for (const action of actions) track(action)
}

/** Counts the actions a page load counts once: the first pages added, and how. */
export const trackOnce = (action: Action): void => {
  track(action, 'load')
}

/**
 * What saving these pages counts, besides the save itself: a mark or a
 * black-out on any of them. Only that there was one, never what or where.
 */
export function madeWith(pages: readonly Page[]): Action[] {
  const actions: Action[] = []
  // A form field (#219) is left for someone else to fill in, and a comment (#218) isn't
  // filling in or signing: neither counts as a mark made.
  const signs = (mark: { kind: string }) =>
    mark.kind !== 'field' &&
    mark.kind !== 'highlight' &&
    mark.kind !== 'note' &&
    mark.kind !== 'ink'
  if (pages.some((page) => page.marks?.some(signs))) {
    actions.push('signed')
  }
  if (pages.some((page) => picturesOf(page).some(isRedacted))) actions.push('blacked_out')
  return actions
}
