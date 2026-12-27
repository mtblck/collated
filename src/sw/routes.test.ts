// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  AT_HEADER,
  INBOX_CACHE,
  NAME_HEADER,
  inInbox,
  inboxKey,
  inboxResponse,
  isHashed,
  isInboxFile,
  offlinePage,
  olderShells,
  onDemandCache,
  routeFor,
  shellCache,
  staleCaches,
  type SwManifest,
} from './routes'

const ORIGIN = 'https://collatedpdf.com'
const manifest: SwManifest = {
  version: 'v2',
  shell: ['/', '/assets/index-abc.js', '/docs/', '/docs/keyboard/', '/theme.js'],
  onDemand: ['/ocr/worker.min.js', '/assets/libheif-x.wasm'],
  onDemandVersion: 'od1',
}
const route = (method: string, path: string, mode = 'cors', origin = ORIGIN) =>
  routeFor(manifest, { method, url: `${origin}${path}`, mode }, ORIGIN)

describe('service worker routes (#73)', () => {
  it('takes the share target POST, and only that POST', () => {
    expect(route('POST', '/share', 'navigate')).toBe('share')
    expect(route('POST', '/share?x=1', 'navigate')).toBe('share')
    expect(route('GET', '/share', 'navigate')).toBe('page')
    expect(route('POST', '/other')).toBe('network')
  })

  it('loads pages network first, whatever the path', () => {
    expect(route('GET', '/', 'navigate')).toBe('page')
    expect(route('GET', '/?share=abc', 'navigate')).toBe('page')
    expect(route('GET', '/docs/keyboard/', 'navigate')).toBe('page')
  })

  it('serves the build’s files from its caches, ignoring the query', () => {
    expect(route('GET', '/assets/index-abc.js')).toBe('shell')
    expect(route('GET', '/theme.js?v=1')).toBe('shell')
    expect(route('GET', '/ocr/worker.min.js')).toBe('on-demand')
    expect(route('GET', '/assets/libheif-x.wasm')).toBe('on-demand')
  })

  it('leaves everything else to the browser', () => {
    // An older build's chunk: the server's 404 is the honest answer (#42).
    expect(route('GET', '/assets/index-old.js')).toBe('network')
    expect(route('GET', '/licenses/Apache-2.0.txt')).toBe('network')
    expect(route('GET', '/assets/index-abc.js', 'cors', 'https://example.com')).toBe('network')
    expect(route('HEAD', '/assets/index-abc.js')).toBe('network')
  })

  it('offline, answers as the server would: the app, the page asked for, or not found (#183)', () => {
    const kept = { ...manifest, shell: [...manifest.shell, '/404.html'] }
    expect(offlinePage(kept, '/')).toBe('/')
    expect(offlinePage(kept, '/share')).toBe('/')
    expect(offlinePage(kept, '/docs/keyboard/')).toBe('/docs/keyboard/')
    expect(offlinePage(kept, '/some/deep/link')).toBe('/404.html')
    expect(offlinePage(kept, '/docs/missing/')).toBe('/404.html')
    // A build from before the not-found page: the app, as before.
    expect(offlinePage(manifest, '/some/deep/link')).toBe('/')
  })

  it('takes only hashed files from older shells', () => {
    expect(isHashed('/assets/main-CBqnzK1Z.js')).toBe(true)
    expect(isHashed('/')).toBe(false)
    expect(isHashed('/theme.js')).toBe(false)
    expect(isHashed('/docs/keyboard/')).toBe(false)
    const names = [shellCache(manifest), 'collated-shell-v1', 'collated-on-demand-od0', INBOX_CACHE]
    expect(olderShells(manifest, names)).toEqual(['collated-shell-v1'])
  })

  it('deletes only its own caches from other builds, never the inbox', () => {
    const names = [
      shellCache(manifest),
      onDemandCache(manifest),
      'collated-shell-v1',
      'collated-on-demand-od0',
      INBOX_CACHE,
      'someone-else',
    ]
    expect(staleCaches(manifest, names)).toEqual(['collated-shell-v1', 'collated-on-demand-od0'])
  })

  it('keeps shared files apart by share, in order', () => {
    const keys = [inboxKey('a', 10), inboxKey('a', 2), inboxKey('b', 0)]
    expect(keys.filter((k) => inInbox('a', `${ORIGIN}${k}`)).sort()).toEqual([
      inboxKey('a', 2),
      inboxKey('a', 10),
    ])
    expect(inInbox('a', `${ORIGIN}${inboxKey('ab', 0)}`)).toBe(false)
  })
})

describe('inbox files (#73, #185; ADR 0060)', () => {
  it('keep their type, name and when they came in, so a stale one can be swept', async () => {
    const file = new File(['x'], 'Lease – signed.pdf', { type: 'application/pdf' })
    const response = inboxResponse(file, 1234)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
    expect(decodeURIComponent(response.headers.get(NAME_HEADER) ?? '')).toBe('Lease – signed.pdf')
    expect(response.headers.get(AT_HEADER)).toBe('1234')
    expect(await response.text()).toBe('x')
    expect(inboxResponse(new File([''], 'a'), 1).headers.get('Content-Type')).toBe(
      'application/octet-stream',
    )
  })

  it('are told apart from the rest of the cache', () => {
    expect(isInboxFile(`https://x.test${inboxKey('a', 0)}`)).toBe(true)
    expect(isInboxFile(`https://x.test${inboxKey('a', 0, 'drop')}`)).toBe(true)
    expect(isInboxFile('https://x.test/assets/app.js')).toBe(false)
  })
})
