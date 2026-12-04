import { afterEach, describe, expect, it, vi } from 'vitest'
import { routeOf } from 'peepless'
import { blankPage, DEFAULT_TRANSFORM, type Page } from '../core/model'
import { TASKS, taskUrl } from '../components/tasks'
import { DOCS_URL, PRIVACY_URL, TERMS_URL } from '../components/links'
import { madeWith, ROUTES } from './track'

afterEach(() => vi.unstubAllGlobals())

const page = (extra: Partial<Page> = {}): Page => ({
  id: 'p',
  assetId: 'a',
  ...DEFAULT_TRANSFORM,
  ...extra,
})

describe('madeWith', () => {
  it('counts a mark or a black-out on any page, never what or where', () => {
    expect(madeWith([page(), blankPage('b')])).toEqual([])
    expect(madeWith([page({ marks: [] }), page({ redactions: [] })])).toEqual([])
    const mark = { id: 'm', kind: 'tick', x: 0.5, y: 0.5, w: 0.1, h: 0.1, rotate: 0 } as never
    expect(madeWith([page(), page({ marks: [mark] })])).toEqual(['signed'])
    const box = { x0: 0, y0: 0, x1: 0.5, y1: 0.5 }
    expect(madeWith([page({ redactions: [box] })])).toEqual(['blacked_out'])
    // A black-out on a combined page's second picture counts too.
    const sheet = { kind: 'two', slots: [page(), page({ redactions: [box] })] } as never
    expect(madeWith([page({ sheet, marks: [mark] })])).toEqual(['signed', 'blacked_out'])
  })
})

describe('ROUTES', () => {
  it('sends every page as its kind, never its address', () => {
    const kinds: [string, string][] = [
      ['/', '/'],
      [DOCS_URL, '/docs/*'],
      [`${DOCS_URL}exporting/`, '/docs/*'],
      [PRIVACY_URL, '/privacy/*'],
      [TERMS_URL, '/terms/*'],
      ['/share', '/_other'],
      ...TASKS.map((task): [string, string] => [taskUrl(task), `${taskUrl(task)}*`]),
    ]
    for (const [path, kind] of kinds) expect(routeOf(path, ROUTES), path).toBe(kind)
  })
})

describe('startCounting', () => {
  it('sends nothing off the live site', async () => {
    const sendBeacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon, webdriver: false })
    const { startCounting, track } = await import('./track')
    startCounting()
    track('exported')
    expect(location.hostname).not.toBe('collatedpdf.com')
    expect(sendBeacon).not.toHaveBeenCalled()
  })
})
