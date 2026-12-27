// @vitest-environment node
// Node's own File and Response: jsdom's File can't be a Response body.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AT_HEADER, INBOX_CACHE, INBOX_TTL, NAME_HEADER, inboxKey } from '../sw/routes'
import {
  listenForIncoming,
  resetIncoming,
  startIncoming,
  clearInbox,
  sweepInbox,
  takeShared,
  type Incoming,
} from './incoming'

const ORIGIN = 'https://collatedpdf.com'

/** A Cache API with one cache's worth of behaviour, enough for the inbox. */
const fakeCaches = () => {
  const stores = new Map<string, Map<string, Response>>()
  const caches = new Map<string, Cache>()
  const url = (key: RequestInfo) => new URL(typeof key === 'string' ? key : key.url, ORIGIN).href
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, store)
    const cache =
      caches.get(name) ??
      ({
        put: (key: string, response: Response) => {
          store.set(url(key), response)
          return Promise.resolve()
        },
        keys: () => Promise.resolve([...store.keys()].map((u) => new Request(u))),
        match: (key: RequestInfo) => Promise.resolve(store.get(url(key))?.clone()),
        delete: (key: RequestInfo) => Promise.resolve(store.delete(url(key))),
      } as unknown as Cache)
    caches.set(name, cache)
    return Promise.resolve(cache)
  }
  const remove = (name: string) => {
    caches.delete(name)
    return Promise.resolve(stores.delete(name))
  }
  return { storage: { open, delete: remove } as unknown as CacheStorage, stores }
}

const share = async (
  storage: CacheStorage,
  id: string,
  files: File[],
  kind: 'share' | 'drop' = 'share',
) => {
  const inbox = await storage.open(INBOX_CACHE)
  for (const [i, f] of files.entries()) {
    await inbox.put(
      inboxKey(id, i, kind),
      new Response(f, {
        headers: { 'Content-Type': f.type, [NAME_HEADER]: encodeURIComponent(f.name) },
      }),
    )
  }
}

const file = (name: string, type = 'image/jpeg') =>
  new File([new Uint8Array([1, 2])], name, { type })

afterEach(() => {
  resetIncoming()
})

describe('files arriving from outside (#73)', () => {
  it('takes one share’s files out of the inbox, in order, names intact', async () => {
    const { storage, stores } = fakeCaches()
    const many = Array.from({ length: 11 }, (_, i) => file(`p${i}.jpg`))
    await share(storage, 'one', [...many, file('Ünïcode “name”.pdf', 'application/pdf')])
    await share(storage, 'two', [file('other.jpg')])
    const files = await takeShared('one', storage)
    expect(files.map((f) => f.name)).toEqual([...many.map((f) => f.name), 'Ünïcode “name”.pdf'])
    expect(files.at(-1)?.type).toBe('application/pdf')
    // Only that share is gone.
    expect(stores.get(INBOX_CACHE)?.size).toBe(1)
    expect(await takeShared('one', storage)).toEqual([])
  })

  it('holds what arrives until the app listens', () => {
    const got: Incoming[] = []
    const { storage } = fakeCaches()
    const launch: { consumer?: (p: { files: unknown[] }) => void } = {}
    const win = {
      location: { href: `${ORIGIN}/` },
      history: { state: null, replaceState: vi.fn() },
      caches: storage,
      launchQueue: {
        setConsumer: (fn: (p: { files: unknown[] }) => void) => {
          launch.consumer = fn
        },
      },
    } as unknown as Window
    startIncoming(win)
    const opened = file('opened.pdf', 'application/pdf')
    launch.consumer?.({
      files: [{ kind: 'file', getFile: () => Promise.resolve(opened) }, { kind: 'directory' }],
    })
    return vi.waitFor(() => {
      const stop = listenForIncoming((incoming) => got.push(incoming))
      expect(got).toEqual([{ files: [opened], from: 'launch' }])
      stop()
    })
  })

  it('picks up the share named in the address, then drops it from the address', async () => {
    const { storage } = fakeCaches()
    await share(storage, 'abc', [file('photo.jpg')])
    const replaceState = vi.fn()
    const win = {
      location: { href: `${ORIGIN}/?share=abc#top` },
      history: { state: { keep: 1 }, replaceState },
      caches: storage,
    } as unknown as Window
    const got: Incoming[] = []
    listenForIncoming((incoming) => got.push(incoming))
    startIncoming(win)
    expect(replaceState).toHaveBeenCalledWith({ keep: 1 }, '', '/#top')
    await vi.waitFor(() => {
      expect(got).toHaveLength(1)
    })
    expect(got.map((g) => 'files' in g && g.from)).toEqual(['share'])
    expect(got.flatMap((g) => ('files' in g ? g.files.map((f) => f.name) : []))).toEqual([
      'photo.jpg',
    ])
  })

  it('reports a share with nothing in it', async () => {
    const { storage } = fakeCaches()
    const win = {
      location: { href: `${ORIGIN}/?share=gone` },
      history: { state: null, replaceState: vi.fn() },
      caches: storage,
    } as unknown as Window
    const got: Incoming[] = []
    listenForIncoming((incoming) => got.push(incoming))
    startIncoming(win)
    await vi.waitFor(() => {
      expect(got).toEqual([{ empty: 'share' }])
    })
  })

  it('picks up files chosen on a task page as the person’s own, keeping the task (#185)', async () => {
    const { storage } = fakeCaches()
    await share(storage, 'd1', [file('a.jpg'), file('b.pdf', 'application/pdf')], 'drop')
    const replaceState = vi.fn()
    const win = {
      location: { href: `${ORIGIN}/?task=jpg-to-pdf&drop=d1` },
      history: { state: null, replaceState },
      caches: storage,
    } as unknown as Window
    const got: Incoming[] = []
    listenForIncoming((incoming) => got.push(incoming))
    startIncoming(win)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/?task=jpg-to-pdf')
    await vi.waitFor(() => {
      expect(got).toHaveLength(1)
    })
    expect(got.map((g) => 'files' in g && g.from)).toEqual(['page'])
    expect(got.flatMap((g) => ('files' in g ? g.files.map((f) => f.name) : []))).toEqual([
      'a.jpg',
      'b.pdf',
    ])
  })

  it('never takes a share’s files for a drop, or a drop’s for a share', async () => {
    const { storage } = fakeCaches()
    await share(storage, 'x', [file('from-another-app.jpg')])
    await share(storage, 'y', [file('chosen-here.jpg')], 'drop')
    expect(await takeShared('x', storage, 'drop')).toEqual([])
    expect(await takeShared('y', storage)).toEqual([])
    expect((await takeShared('x', storage)).map((f) => f.name)).toEqual(['from-another-app.jpg'])
  })

  it('sweeps drops left behind, not a share or a drop still on its way (#185)', async () => {
    const { storage } = fakeCaches()
    const now = 1_000_000_000
    const inbox = await storage.open(INBOX_CACHE)
    const put = (key: string, at?: number) =>
      inbox.put(
        key,
        new Response('x', { headers: at === undefined ? {} : { [AT_HEADER]: String(at) } }),
      )
    await put(inboxKey('old', 0, 'drop'), now - INBOX_TTL - 1)
    await put(inboxKey('undated', 0, 'drop'))
    await put(inboxKey('new', 0, 'drop'), now - 1000)
    await put(inboxKey('shared', 0), now - INBOX_TTL * 10)
    await put(inboxKey('shared-undated', 0))
    await put(inboxKey('shared-new', 0), now - 1000)
    await inbox.put('/shell/app.js', new Response('x'))
    await sweepInbox(storage, now)
    expect((await inbox.keys()).map((k) => new URL(k.url).pathname).sort()).toEqual([
      '/drop-inbox/new/0000',
      '/share-inbox/shared-new/0000',
      '/shell/app.js',
    ])
  })

  it('empties the inbox on Start over', async () => {
    const { storage } = fakeCaches()
    const inbox = await storage.open(INBOX_CACHE)
    await inbox.put(inboxKey('waiting', 0), new Response('x'))
    await clearInbox(storage)
    expect(await (await storage.open(INBOX_CACHE)).keys()).toEqual([])
  })

  it('deletes what it took even when reading a file fails', async () => {
    const { storage } = fakeCaches()
    const inbox = await storage.open(INBOX_CACHE)
    await inbox.put(inboxKey('bad', 0), new Response('x'))
    await inbox.put(inboxKey('bad', 1), new Response('y'))
    const match = inbox.match.bind(inbox)
    let calls = 0
    inbox.match = (async (...args: Parameters<Cache['match']>) => {
      calls += 1
      if (calls === 2) throw new Error('unreadable')
      return match(...args)
    })
    await expect(takeShared('bad', storage)).rejects.toThrow('unreadable')
    expect(await inbox.keys()).toEqual([])
  })
})
