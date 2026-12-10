import { describe, expect, it, vi } from 'vitest'
import { UNKNOWN_METHOD, classify, createSentLog } from './sentLog'
import { SENT_MESSAGE, sentReport } from '../sw/routes'
import { filesSent, sentRows } from '../components/sentCopy'

const ORIGIN = 'https://collatedpdf.com'

describe('classify', () => {
  it('tells counts, Collated’s own files and anything else apart', () => {
    expect(classify(`${ORIGIN}/_mb/events`, 'POST', ORIGIN)).toBe('count')
    expect(classify(`${ORIGIN}/_vercel/insights/view`, 'POST', ORIGIN)).toBe('count')
    expect(classify(`${ORIGIN}/_vercel/insights/script.js`, 'GET', ORIGIN)).toBe('count')
    expect(classify(`${ORIGIN}/ocr/eng.traineddata.gz`, 'GET', ORIGIN)).toBe('program')
    expect(classify('/assets/heic.worker.js', 'get', ORIGIN)).toBe('program')
    // Anything that could carry data, or goes anywhere else, is never "0 bytes".
    expect(classify(`${ORIGIN}/upload`, 'POST', ORIGIN)).toBe('other')
    expect(classify(`${ORIGIN}/assets/x.js`, 'PUT', ORIGIN)).toBe('other')
    expect(classify('https://example.com/x.js', 'GET', ORIGIN)).toBe('other')
    expect(classify('http://[bad', 'GET', ORIGIN)).toBe('other')
    // Only the counter's own address, and a fetch whose method the page can't see.
    expect(classify(`${ORIGIN}/_mb/events-upload`, 'POST', ORIGIN)).toBe('other')
    expect(classify(`${ORIGIN}/assets/x.json`, UNKNOWN_METHOD, ORIGIN)).toBe('other')
    expect(classify(`${ORIGIN}/_mb/events`, UNKNOWN_METHOD, ORIGIN)).toBe('count')
  })
})

describe('createSentLog', () => {
  it('counts nothing before it starts, or from before it started', () => {
    const log = createSentLog(ORIGIN)
    log.record('page', `${ORIGIN}/_mb/events`, 'POST', 5)
    log.start(10)
    log.record('page', `${ORIGIN}/_mb/events`, 'POST', 9)
    expect(log.summary()).toMatchObject({ since: 10, count: 0, program: 0, other: 0 })
    log.start(50)
    expect(log.summary().since).toBe(10)
  })

  it('starts again after a reset, for a new document', () => {
    const log = createSentLog(ORIGIN)
    log.start(0)
    log.record('page', 'https://example.com/x', 'GET', 1)
    log.reset()
    expect(log.summary()).toMatchObject({ since: null, other: 0, otherAddresses: [] })
    log.record('page', 'https://example.com/x', 'GET', 2)
    log.start(3)
    expect(log.summary().other).toBe(0)
  })

  it('takes the larger tally of each kind, so one request seen twice counts once', () => {
    const log = createSentLog(ORIGIN)
    log.start(0)
    // A beacon both see; a worker's own fetch only the service worker sees.
    log.record('page', `${ORIGIN}/_mb/events`, 'POST', 1)
    log.record('worker', `${ORIGIN}/_mb/events`, 'POST', 1)
    log.record('page', `${ORIGIN}/assets/ocr.worker.js`, 'GET', 2)
    log.record('worker', `${ORIGIN}/assets/ocr.worker.js`, 'GET', 2)
    log.record('worker', `${ORIGIN}/ocr/eng.traineddata.gz`, 'GET', 3)
    expect(log.summary()).toMatchObject({ count: 1, program: 2, other: 0 })
  })

  it('never says 0 bytes once something unknown was sent, and says where it went', () => {
    const log = createSentLog(ORIGIN)
    const heard = vi.fn()
    log.subscribe(heard)
    log.start(0)
    expect(filesSent(log.summary())).toBe('0 bytes')
    log.record('page', 'https://example.com/collect?id=1', 'GET', 1)
    expect(heard).toHaveBeenCalled()
    expect(filesSent(log.summary())).toBe('1 unknown request')
    expect(sentRows(log.summary())[0]?.about).toContain('https://example.com/collect')
    expect(sentRows(log.summary())[0]?.about).not.toContain('id=1')
    // Without the service worker it says what it can't see.
    const fresh = createSentLog(ORIGIN)
    fresh.start(0)
    expect(sentRows(fresh.summary(), false)[0]?.about).toContain('can’t be seen')
  })
})

describe('sentReport', () => {
  it('reports a request by its address and method, and not a page load', () => {
    expect(sentReport({ method: 'POST', url: `${ORIGIN}/_mb/events`, mode: 'no-cors' })).toEqual({
      type: SENT_MESSAGE,
      url: `${ORIGIN}/_mb/events`,
      method: 'POST',
    })
    expect(sentReport({ method: 'GET', url: `${ORIGIN}/docs/`, mode: 'navigate' })).toBeNull()
  })
})
