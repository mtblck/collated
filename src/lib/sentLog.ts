/**
 * What this page has sent since the first page came in (#201, ADR 0041), so
 * the workspace can show it: none of your files, a few anonymous counts, and
 * Collated's own program files as it loads them.
 *
 * Two sources, because neither sees everything in every browser:
 * - the page's own Resource Timing (a PerformanceObserver): its fetches,
 *   beacons and the scripts of the workers it starts, but not what a worker
 *   fetches inside itself;
 * - the service worker, which sees every request of the pages and workers it
 *   controls, the OCR data fetched inside the OCR worker included, and posts
 *   each one here (`SENT_MESSAGE`, sw.ts).
 * Each kind is the larger of the two tallies, so a request either one saw is
 * counted, and one both saw isn't counted twice. Only addresses and methods
 * are read: never a body, never a file.
 */
import { SENT_MESSAGE, type SentReport } from '../sw/routes'

export type SentKind =
  /** peepless's daily totals and Vercel Web Analytics (docs/privacy.md). */
  | 'count'
  /** Collated's own files, fetched as it's used: scripts, OCR data, decoders. */
  | 'program'
  /** Anything else: another site, or a request that could carry data. */
  | 'other'

/** The counter (vercel.json rewrites it), exactly, and Vercel Web Analytics' paths. */
const isCount = (path: string) => path === '/_mb/events' || path.startsWith('/_vercel/insights/')

/**
 * The method of a request the page's Resource Timing saw but can't name
 * (a fetch or XHR): Collated makes none from the page itself, so one is
 * unknown unless it's a count.
 */
export const UNKNOWN_METHOD = '?'

/** What one request was, from its address and method alone. */
export const classify = (url: string, method: string, origin: string): SentKind => {
  let parsed: URL
  try {
    parsed = new URL(url, origin)
  } catch {
    return 'other'
  }
  if (parsed.origin !== origin) return 'other'
  if (isCount(parsed.pathname)) return 'count'
  // Only reading: a GET of our own file carries nothing of yours.
  if (method.toUpperCase() === 'GET') return 'program'
  return 'other'
}

export interface SentSummary {
  /** When counting began (the first page came in), or null before. */
  since: number | null
  count: number
  program: number
  other: number
  /** The other requests' addresses (origin and path, no query), for the report. */
  otherAddresses: readonly string[]
}

type Source = 'page' | 'worker'

const address = (url: string, origin: string) => {
  try {
    const parsed = new URL(url, origin)
    return `${parsed.origin === origin ? '' : parsed.origin}${parsed.pathname}`
  } catch {
    return url.slice(0, 80)
  }
}

/** The tallies, kept apart per source so neither double-counts the other. */
export const createSentLog = (origin: string) => {
  let since: number | null = null
  const tally: Record<Source, Record<SentKind, number>> = {
    page: { count: 0, program: 0, other: 0 },
    worker: { count: 0, program: 0, other: 0 },
  }
  const others = new Set<string>()
  const listeners = new Set<() => void>()
  let summary: SentSummary = { since, count: 0, program: 0, other: 0, otherAddresses: [] }

  const update = () => {
    const most = (kind: SentKind) => Math.max(tally.page[kind], tally.worker[kind])
    summary = {
      since,
      count: most('count'),
      program: most('program'),
      other: most('other'),
      otherAddresses: [...others],
    }
    for (const listener of listeners) listener()
  }

  return {
    /** Forgets everything, for a new document (Start over); counting starts again with its files. */
    reset() {
      since = null
      for (const source of [tally.page, tally.worker]) {
        source.count = 0
        source.program = 0
        source.other = 0
      }
      others.clear()
      update()
    },
    /** Starts counting from `at` (a performance.now() time); later calls change nothing. */
    start(at: number) {
      if (since !== null) return
      since = at
      update()
    },
    /** One request, seen at `at` by the page or the service worker. */
    record(source: Source, url: string, method: string, at: number) {
      if (since === null || at < since) return
      const kind = classify(url, method, origin)
      tally[source][kind] += 1
      if (kind === 'other') others.add(address(url, origin))
      update()
    },
    summary: () => summary,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type SentLog = ReturnType<typeof createSentLog>

/**
 * The page's log, listening to both sources from the moment it's made (so a
 * request made as the first file comes in isn't missed), counting from
 * `start`. Does nothing where there's no window (tests, the prerender).
 */
const watch = (log: SentLog) => {
  if (typeof window === 'undefined') return
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
          // Resource Timing has no method: a beacon posts, a fetch or XHR
          // could do anything, and the rest (scripts, workers, fonts) read.
          const method =
            entry.initiatorType === 'beacon'
              ? 'POST'
              : ['fetch', 'xmlhttprequest'].includes(entry.initiatorType)
                ? UNKNOWN_METHOD
                : 'GET'
          log.record('page', entry.name, method, entry.startTime)
        }
      }).observe({ type: 'resource', buffered: true })
    } catch {
      // No Resource Timing: the service worker's reports still count.
    }
  }
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<SentReport> | null
    if (data?.type !== SENT_MESSAGE || typeof data.url !== 'string') return
    log.record('worker', data.url, String(data.method), performance.now())
  })
}

export const sentLog = createSentLog(typeof location === 'undefined' ? '' : location.origin)
watch(sentLog)
