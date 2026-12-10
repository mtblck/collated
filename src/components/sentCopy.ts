/** The words and figures of the sent report (#201), shared by the badge, the dialog and the tests. */
import { useSyncExternalStore } from 'react'
import { sentLog, type SentSummary } from '../lib/sentLog'
import { PRIVACY_URL } from './links'

/** The privacy notice's section on counting (#199). */
export const COUNTED_URL = `${PRIVACY_URL}#what-we-count-and-why`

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
export const sentRows = (summary: SentSummary) => [
  {
    term: 'Your files',
    value: filesSent(summary),
    about:
      summary.other === 0
        ? 'No request from this page has carried anything you added.'
        : `Requests Collated doesn’t recognise went to ${summary.otherAddresses.join(', ')}. Please report this.`,
  },
  {
    term: 'Anonymous counts',
    value: String(summary.count),
    about:
      'Daily totals of visits and of features used, such as saving a PDF. Nothing about you or your files.',
  },
  {
    term: 'Collated’s own files',
    value: String(summary.program),
    about:
      'Parts of Collated fetched as you use them, such as text-recognition data. They come from collatedpdf.com, or from the copy kept on this device for offline use.',
  },
]
