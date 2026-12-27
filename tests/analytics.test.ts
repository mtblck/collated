// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

/** public/analytics.js run as a page would, on `href`; returns whether it loaded Vercel's script. */
const loads = (
  href: string,
  { webdriver = false, stored = null as string | null, storageThrows = false } = {},
) => {
  const url = new URL(href)
  const added: string[] = []
  runInNewContext(readFileSync(join(import.meta.dirname, '../public/analytics.js'), 'utf8'), {
    URLSearchParams,
    location: { hostname: url.hostname, search: url.search },
    navigator: { webdriver },
    get localStorage() {
      if (storageThrows) throw new Error('blocked')
      return { getItem: (key: string) => (key === 'peepless:ignore' ? stored : null) }
    },
    document: {
      createElement: () => ({}) as { src?: string },
      head: { appendChild: (el: { src?: string }) => added.push(el.src ?? '') },
    },
  })
  return added.includes('/_vercel/insights/script.js')
}

describe('Vercel Web Analytics (ADR 0015) keeps to peepless’s rules (ADR 0036)', () => {
  it('loads on collatedpdf.com', () => {
    expect(loads('https://collatedpdf.com/')).toBe(true)
    expect(loads('https://collatedpdf.com/jpg-to-pdf/?task=x')).toBe(true)
    expect(loads('https://www.collatedpdf.com/')).toBe(true)
  })

  it('never anywhere else: localhost, previews, other hosts', () => {
    expect(loads('http://localhost:4173/')).toBe(false)
    expect(loads('https://collated-git-branch-mtblck.vercel.app/')).toBe(false)
    expect(loads('https://example.com/')).toBe(false)
  })

  it('never in an automated browser', () => {
    expect(loads('https://collatedpdf.com/', { webdriver: true })).toBe(false)
  })

  it('never on a device that opted out, until it opts back in', () => {
    expect(loads('https://collatedpdf.com/?mb-ignore')).toBe(false)
    expect(loads('https://collatedpdf.com/', { stored: '1' })).toBe(false)
    expect(loads('https://collatedpdf.com/?mb-ignore=off', { stored: '1' })).toBe(true)
    expect(loads('https://collatedpdf.com/', { storageThrows: true })).toBe(true)
    expect(loads('https://collatedpdf.com/?mb-ignore', { storageThrows: true })).toBe(false)
  })
})
