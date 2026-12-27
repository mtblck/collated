// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { fillShell, type CacheLike, type CachesLike } from './install'
import { shellCache, type SwManifest } from './routes'

const ORIGIN = 'https://collatedpdf.com'

/** An in-memory Cache API; `addAll` fetches through `fetchPath`. */
const fakeCaches = (fetchPath: (path: string) => string | null) => {
  const stores = new Map<string, Map<string, string>>()
  const fetched: string[] = []
  const open = (name: string): CacheLike => {
    let store = stores.get(name)
    if (!store) stores.set(name, (store = new Map<string, string>()))
    const s = store
    return {
      match: (request) => {
        const body = s.get(new URL(request.url).pathname)
        return Promise.resolve(body === undefined ? undefined : new Response(body))
      },
      put: async (request, response) => {
        s.set(new URL(request.url).pathname, await response.text())
      },
      addAll: (requests) => {
        const got = requests.map((r) => {
          const path = new URL(r.url).pathname
          fetched.push(path)
          return [path, fetchPath(path)] as const
        })
        if (got.some(([, body]) => body === null))
          return Promise.reject(new TypeError('fetch failed'))
        for (const [path, body] of got) s.set(path, body ?? '')
        return Promise.resolve()
      },
    }
  }
  const caches: CachesLike = {
    open: (name) => Promise.resolve(open(name)),
    keys: () => Promise.resolve([...stores.keys()]),
    delete: vi.fn((name: string) => Promise.resolve(stores.delete(name))),
  }
  return { caches, stores, fetched, open }
}

const build = (version: string, shell: string[]): SwManifest => ({
  version,
  shell,
  onDemand: [],
  onDemandVersion: 'od',
})

describe('fillShell', () => {
  it('copies unchanged hashed files from the last build and fetches the rest', async () => {
    const { caches, stores, fetched } = fakeCaches((path) => `new ${path}`)
    stores.set(
      'collated-shell-v1',
      new Map([
        ['/', 'old page'],
        ['/assets/main-AAAAAAAA.js', 'old main'],
        ['/assets/kept-BBBBBBBB.js', 'kept'],
      ]),
    )
    const next = build('v2', ['/', '/assets/kept-BBBBBBBB.js', '/assets/main-CCCCCCCC.js'])
    await fillShell(next, caches, ORIGIN)
    expect(fetched.sort()).toEqual(['/', '/assets/main-CCCCCCCC.js'])
    expect(Object.fromEntries(stores.get('collated-shell-v2') ?? [])).toEqual({
      '/': 'new /',
      '/assets/kept-BBBBBBBB.js': 'kept',
      '/assets/main-CCCCCCCC.js': 'new /assets/main-CCCCCCCC.js',
    })
  })

  it('fetches everything on a first install', async () => {
    const { caches, fetched } = fakeCaches((path) => path)
    await fillShell(build('v1', ['/', '/assets/main-AAAAAAAA.js']), caches, ORIGIN)
    expect(fetched.sort()).toEqual(['/', '/assets/main-AAAAAAAA.js'])
  })

  it('leaves no half-filled shell when a fetch fails, and fails the install', async () => {
    const { caches, stores } = fakeCaches((path) => (path === '/' ? null : path))
    stores.set('collated-shell-v1', new Map([['/assets/kept-BBBBBBBB.js', 'kept']]))
    await expect(
      fillShell(build('v2', ['/', '/assets/kept-BBBBBBBB.js']), caches, ORIGIN),
    ).rejects.toThrow('fetch failed')
    expect(stores.has('collated-shell-v2')).toBe(false)
    // The old build's shell is untouched: its worker keeps serving.
    expect(stores.get('collated-shell-v1')?.get('/assets/kept-BBBBBBBB.js')).toBe('kept')
  })

  it("keeps the live worker's cache when a build with the same shell fails", async () => {
    const { caches, stores } = fakeCaches((path) => (path === '/' ? null : path))
    const next = build('v1', ['/', '/assets/kept-BBBBBBBB.js'])
    stores.set(shellCache(next), new Map([['/', 'live page']]))
    await expect(fillShell(next, caches, ORIGIN)).rejects.toThrow('fetch failed')
    expect(stores.get(shellCache(next))?.get('/')).toBe('live page')
  })
})
