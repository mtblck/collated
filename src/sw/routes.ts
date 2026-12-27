/**
 * What the service worker does with each request (#73, ADR 0007). Pure, so
 * the strategy is unit-tested; `sw.ts` only carries it out.
 */

/** Written into sw.js at build time by `service-worker.ts`. */
export interface SwManifest {
  /** Names the shell cache: a hash of every file in it, so each build gets its own. */
  version: string
  /** Fetched on install: the app, its lazy chunks (pdf.js, export), docs pages. */
  shell: string[]
  /** Cached the first time something asks for them: HEIC and TIFF decoding, and OCR. */
  onDemand: string[]
  /** A hash of the on-demand files' contents: unchanged across most deploys. */
  onDemandVersion: string
}

export type Route =
  /** The share target's POST: files go to the inbox, the app opens on them. */
  | 'share'
  /** A page load: network first (so deploys show up), the cached copy offline. */
  | 'page'
  /** From the shell cache, filled on install. */
  | 'shell'
  /** From the on-demand cache, filled on first use. */
  | 'on-demand'
  /** Not ours to handle: the browser fetches it as if there were no worker. */
  | 'network'

/** Where the manifest's share_target posts. Never reaches the server. */
export const SHARE_PATH = '/share'

export const CACHE_PREFIX = 'collated-'
export const shellCache = (manifest: SwManifest) => `${CACHE_PREFIX}shell-${manifest.version}`
export const onDemandCache = (manifest: SwManifest) =>
  `${CACHE_PREFIX}on-demand-${manifest.onDemandVersion}`

export interface RequestInfo {
  method: string
  url: string
  mode: string
}

export const routeFor = (manifest: SwManifest, request: RequestInfo, origin: string): Route => {
  const url = new URL(request.url)
  if (url.origin !== origin) return 'network'
  if (request.method === 'POST' && url.pathname === SHARE_PATH) return 'share'
  if (request.method !== 'GET') return 'network'
  if (request.mode === 'navigate') return 'page'
  if (manifest.shell.includes(url.pathname)) return 'shell'
  if (manifest.onDemand.includes(url.pathname)) return 'on-demand'
  return 'network'
}

/**
 * The service worker tells the pages about each request it sees (#201,
 * lib/sentLog.ts): its address and method only, never its body.
 */
export const SENT_MESSAGE = 'collated-sent'

export interface SentReport {
  type: typeof SENT_MESSAGE
  url: string
  method: string
}

/** The report for a request, or null for a page load (which starts a new page). */
export const sentReport = (request: RequestInfo): SentReport | null =>
  request.mode === 'navigate'
    ? null
    : { type: SENT_MESSAGE, url: request.url, method: request.method }

/** The page the server answers any other address with, status 404 (#183). */
export const NOT_FOUND_PAGE = '/404.html'

/**
 * The cached page to show offline for a navigation: the app at the root
 * (and at /share, which the server answers with it too), a page we keep at
 * its own address, else the not-found page, as the server would answer.
 */
export const offlinePage = (manifest: SwManifest, pathname: string) =>
  pathname === '/' || pathname === SHARE_PATH
    ? '/'
    : manifest.shell.includes(pathname)
      ? pathname
      : manifest.shell.includes(NOT_FOUND_PAGE)
        ? NOT_FOUND_PAGE
        : '/'

/** Every cache this build doesn't use: deleted once it takes over. */
export const staleCaches = (manifest: SwManifest, names: readonly string[]) => {
  const keep = new Set([shellCache(manifest), onDemandCache(manifest), INBOX_CACHE])
  return names.filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name))
}

/**
 * A file whose name carries a hash of its contents (all of Vite's `/assets/`):
 * the same path is the same bytes, so a new build can take it from an older
 * shell cache instead of downloading it again.
 */
export const isHashed = (path: string) => path.startsWith('/assets/')

/** Shell caches from other builds, where a hashed file may already be. */
export const olderShells = (manifest: SwManifest, names: readonly string[]) =>
  names.filter((name) => name.startsWith(`${CACHE_PREFIX}shell-`) && name !== shellCache(manifest))

/**
 * Shared files wait here between the service worker taking the POST and the
 * page reading them. Cache entries, not IndexedDB: both sides already have
 * the Cache API, and a Response keeps a File's bytes and type as they are.
 */
export const INBOX_CACHE = `${CACHE_PREFIX}share-inbox`
/** The original filename rides along in a header (URI-encoded: headers are Latin-1). */
export const NAME_HEADER = 'X-Collated-Name'
/** The query parameter that tells the app which share to pick up. */
export const SHARE_PARAM = 'share'

/**
 * Files dropped or chosen on a task page (#185) wait in the same cache under
 * their own prefix, for `?drop=` (lib/incoming.ts). A share's ids can't be
 * taken for a drop's, or the other way round: a share from another app is
 * asked about first, and a drop was the person's own choice on our page.
 */
export const DROP_PARAM = 'drop'

/** Where an inbox's files come from: the share target, or a task page. */
export type InboxKind = 'share' | 'drop'

const inboxPrefix = (id: string, kind: InboxKind) => `/${kind}-inbox/${encodeURIComponent(id)}/`
/** The cache key for the `index`th file of share `id`; zero-padded so keys sort in order. */
export const inboxKey = (id: string, index: number, kind: InboxKind = 'share') =>
  `${inboxPrefix(id, kind)}${String(index).padStart(4, '0')}`
/** When a file went into the inbox (ms since the epoch), so one never picked up can be swept. */
export const AT_HEADER = 'X-Collated-At'
/** How a shared or dropped file is kept in the inbox: its type, its name, and when it came in. */
export const inboxResponse = (file: File, at: number) =>
  new Response(file, {
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      [NAME_HEADER]: encodeURIComponent(file.name),
      [AT_HEADER]: String(at),
    },
  })
/** Inbox files the app hasn't taken in this long never will be (the tab closed, or the app failed). */
export const INBOX_TTL = 10 * 60_000
/** Whether a cached URL is a share's or a task page's file, of any id. */
export const isInboxFile = (url: string) => /^\/(share|drop)-inbox\//.test(new URL(url).pathname)
/** Whether a cached URL belongs to share `id`. */
export const inInbox = (id: string, url: string, kind: InboxKind = 'share') =>
  new URL(url).pathname.startsWith(inboxPrefix(id, kind))
