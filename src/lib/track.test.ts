import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankPage, DEFAULT_TRANSFORM, type Page } from '../core/model'
import { TASKS, taskUrl } from '../components/tasks'
import { DOCS_URL, PRIVACY_URL, TERMS_URL, TOOLS_URL } from '../components/links'
import { madeWith, ROUTES } from './track'

afterEach(() => vi.unstubAllGlobals())

/**
 * The page kind peepless sends for a path: the first pattern it matches, `/_other` for none. A copy of the
 * client's own matcher (mtblck/peepless src/internal/routes.ts), which the package stopped exporting in 0.2.
 */
function routeOf(path: string, routes: readonly string[]): string {
  const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
  const p = clean(path)
  const parts = p.split('/')
  for (const pattern of routes) {
    if (pattern.endsWith('/*')) {
      const base = clean(pattern.slice(0, -2) || '/')
      if (base === '/' || p === base || p.startsWith(`${base}/`)) return pattern
      continue
    }
    const want = clean(pattern).split('/')
    if (
      want.length === parts.length &&
      want.every((w, i) => (/^\[[^\]/]+\]$/.test(w) ? parts[i] !== '' : w === parts[i]))
    )
      return pattern
  }
  return '/_other'
}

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
    // A form field is left for others to fill in, so it isn't counted as signing.
    expect(madeWith([page({ marks: [{ kind: 'field' } as never] })])).toEqual([])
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
      [TOOLS_URL, '/tools/*'],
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
