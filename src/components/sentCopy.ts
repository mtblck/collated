/** The words and figures of the sent report (#201), shared by the badge, the dialog and the tests. */
import { useSyncExternalStore } from 'react'
import { sentLog, type SentSummary } from '../lib/sentLog'

/** The page's tallies, kept current (#201). */
export const useSent = (): SentSummary =>
  useSyncExternalStore(sentLog.subscribe, sentLog.summary, sentLog.summary)

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`

/**
 * What the badge says. "0 bytes" only while every request is one we know
 * carries nothing of yours; anything else and it says so instead.
 */
export const filesSent = (summary: SentSummary) =>
  summary.other === 0 ? '0 bytes' : plural(summary.other, 'unknown request', 'unknown requests')

/** The three rows of the report, in order, for the dialog and the tests. */
export const sentRows = (summary: SentSummary, watched = true) => [
  {
    term: 'Your files',
    value: filesSent(summary),
    about:
      summary.other === 0
        ? watched
          ? 'No request from this page has carried anything you added.'
          : 'No request this page could see has carried anything you added. Its offline helper isn’t running here, so what its background workers fetch can’t be seen.'
        : `Requests Collated doesn’t recognise went to ${summary.otherAddresses.join(', ')}. Please report this.`,
  },
  {
    term: 'Anonymous counts',
    value: String(summary.count),
    about:
      'Counts of visits (page views for Vercel Web Analytics, daily totals for peepless) and of features used, such as saving a PDF. Nothing about you or your files.',
  },
  {
    term: 'Collated’s own files',
    value: String(summary.program),
    about:
      'Parts of Collated fetched as you use them, such as text-recognition data. They come from collatedpdf.com, or from the copy kept on this device for offline use.',
  },
]

/** Whether the service worker is reporting this page's requests, its workers' included (ADR 0041). */
export const watchedBySw = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  navigator.serviceWorker.controller !== null
