/**
 * Collated's service worker (#73, ADR 0007): keeps the app working offline
 * and takes the share target's POST, which has no server to go to.
 *
 * Built on its own by `service-worker.ts` into one classic script, /sw.js,
 * with the build's file lists written in where `__SW_MANIFEST__` stands.
 * The strategy itself is in routes.ts.
 */
import {
  INBOX_CACHE,
  SHARE_PARAM,
  inboxKey,
  inboxResponse,
  offlinePage,
  onDemandCache,
  routeFor,
  isHashed,
  olderShells,
  sentReport,
  shellCache,
  staleCaches,
  type SwManifest,
} from './routes'

declare const __SW_MANIFEST__: SwManifest
const manifest = __SW_MANIFEST__

// The DOM lib types `self` as a Window; these are the parts of a service
// worker's global scope used here.
interface ExtendableEvent extends Event {
  waitUntil: (work: Promise<unknown>) => void
}
interface FetchEvent extends ExtendableEvent {
  request: Request
  clientId: string
  respondWith: (response: Promise<Response>) => void
}
interface WindowOrWorker {
  type: 'window' | 'worker' | 'sharedworker'
  postMessage: (message: unknown) => void
}
interface Scope {
  location: Location
  skipWaiting: () => Promise<void>
  clients: {
    claim: () => Promise<void>
    get: (id: string) => Promise<WindowOrWorker | undefined>
    matchAll: (options: { type: 'window' }) => Promise<WindowOrWorker[]>
  }
  addEventListener: ((type: 'install' | 'activate', fn: (e: ExtendableEvent) => void) => void) &
    ((type: 'fetch', fn: (e: FetchEvent) => void) => void)
}
const scope = self as unknown as Scope

/** How long a page load waits for the network before showing the cached copy. */
const PAGE_TIMEOUT_MS = 4000

scope.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const name = shellCache(manifest)
      const cache = await caches.open(name)
      const older = await Promise.all(
        olderShells(manifest, await caches.keys()).map((old) => caches.open(old)),
      )
      // A file the last build had under the same hashed name is the same file:
      // copied over, not downloaded again. The rest are fetched (`cache:
      // 'reload'` skips the HTTP cache, so they match this build). If any
      // fails, the half-filled shell goes and the install fails, as before.
      try {
        const copied = await Promise.all(
          manifest.shell.map(async (path) => {
            if (!isHashed(path)) return false
            for (const old of older) {
              const kept = await old.match(path)
              if (kept) return cache.put(path, kept).then(() => true)
            }
            return false
          }),
        )
        const fetched = manifest.shell.filter((_, i) => !copied[i])
        await cache.addAll(fetched.map((path) => new Request(path, { cache: 'reload' })))
      } catch (error) {
        await caches.delete(name)
        throw error
      }
      // A new build takes over at once. Pages load from the network first, so
      // an open tab is already on the newest build or about to be; one still on
      // an older one meets the stale-build message (#42) as without a worker.
      await scope.skipWaiting()
    })(),
  )
})

scope.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(staleCaches(manifest, await caches.keys()).map((n) => caches.delete(n)))
      await scope.clients.claim()
    })(),
  )
})

/**
 * Tells the page what it asked for (#201, ADR 0041): a page's own request
 * goes to that page; a worker's (the OCR data, say) to every Collated window,
 * since a worker's page can't be told apart. Address and method only.
 */
const report = async (event: FetchEvent) => {
  const message = sentReport(event.request)
  if (!message) return
  const from = event.clientId ? await scope.clients.get(event.clientId) : undefined
  // A page that's gone or not ready yet: nobody to tell, and never another tab.
  if (!from) return
  const to = from.type === 'window' ? [from] : await scope.clients.matchAll({ type: 'window' })
  for (const client of to) client.postMessage(message)
}

scope.addEventListener('fetch', (event) => {
  // Never holds up the request, and a failed report is no news; the worker
  // stays awake until it's sent, even for a request it doesn't answer.
  event.waitUntil(report(event).catch(() => undefined))
  const route = routeFor(manifest, event.request, scope.location.origin)
  if (route === 'network') return
  event.respondWith(
    route === 'share'
      ? share(event.request)
      : route === 'page'
        ? page(event.request)
        : route === 'shell'
          ? fromShell(event.request)
          : onDemand(event.request),
  )
})

const pathOf = (request: Request) => new URL(request.url).pathname

/** Network first, so a deploy shows up on the next load; the cached copy if offline or slow. */
const page = async (request: Request) => {
  const cached = async () =>
    (await caches.open(shellCache(manifest))).match(offlinePage(manifest, pathOf(request)))
  const network = fetch(request)
  // Settled later if the cached copy wins the race; a failure then is no news.
  network.catch(() => undefined)
  const timeout = new Promise<undefined>((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS))
  try {
    const first = await Promise.race([network, timeout])
    if (first) return first
    return (await cached()) ?? (await network)
  } catch (error) {
    const copy = await cached()
    if (copy) return copy
    throw error
  }
}

/** The shell is complete once installed; a miss (a cleared cache) goes to the network. */
const fromShell = async (request: Request) =>
  (await (await caches.open(shellCache(manifest))).match(pathOf(request))) ?? fetch(request)

/** Cached by path the first time it's fetched (tesseract adds no query, but be sure). */
const onDemand = async (request: Request) => {
  const cache = await caches.open(onDemandCache(manifest))
  const key = pathOf(request)
  const hit = await cache.match(key)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) await cache.put(key, response.clone())
  return response
}

/** Files shared to Collated: kept in the inbox, then the app opens and takes them. */
const share = async (request: Request) => {
  const id = crypto.randomUUID()
  // When they came in, so files the app never takes are swept (lib/incoming.ts).
  const at = Date.now()
  try {
    const form = await request.formData()
    const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
    const inbox = await caches.open(INBOX_CACHE)
    await Promise.all(files.map((file, i) => inbox.put(inboxKey(id, i), inboxResponse(file, at))))
  } catch (error) {
    // The app still opens; it finds nothing to add and says so.
    console.error(error)
  }
  const url = new URL('/', scope.location.origin)
  url.searchParams.set(SHARE_PARAM, id)
  // 303: the browser follows with a GET, so a reload doesn't post again.
  return Response.redirect(url.href, 303)
}
