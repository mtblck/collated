/**
 * Files that reach Collated from outside the page (#73): shared to it from
 * another app (the manifest's share_target, via the service worker's inbox)
 * or opened with it from the desktop (file_handlers, via the launch queue).
 * Both can arrive before React has mounted, so they wait here for the app.
 */
import {
  AT_HEADER,
  DROP_PARAM,
  INBOX_CACHE,
  INBOX_TTL,
  NAME_HEADER,
  SHARE_PARAM,
  inInbox,
  isInboxFile,
  type InboxKind,
} from '../sw/routes'

/**
 * What arrived: files, or a share that carried none Collated could keep.
 * Shared files are asked about before they go in (any site can post to the
 * share address); files opened from the desktop were chosen by the person.
 */
export type Incoming =
  { files: File[]; from: 'share' | 'launch' | 'page' } | { empty: 'share' | 'page' }

type Listener = (incoming: Incoming) => void
let listener: Listener | null = null
const waiting: Incoming[] = []

const deliver = (incoming: Incoming) => {
  if (listener) listener(incoming)
  else waiting.push(incoming)
}

/** Hands `fn` everything that has arrived and will arrive; returns the unsubscribe. */
export const listenForIncoming = (fn: Listener) => {
  listener = fn
  for (const incoming of waiting.splice(0)) fn(incoming)
  return () => {
    if (listener === fn) listener = null
  }
}

/** Takes share `id`'s files out of the inbox, in the order they were shared. */
export const takeShared = async (
  id: string,
  storage: CacheStorage,
  kind: InboxKind = 'share',
): Promise<File[]> => {
  const inbox = await storage.open(INBOX_CACHE)
  const keys = (await inbox.keys())
    .filter((request) => inInbox(id, request.url, kind))
    .sort((a, b) => (a.url < b.url ? -1 : 1))
  const files: File[] = []
  try {
    for (const key of keys) {
      const response = await inbox.match(key)
      if (!response) continue
      const blob = await response.blob()
      const name = response.headers.get(NAME_HEADER)
      files.push(
        new File([blob], name ? decodeURIComponent(name) : 'Shared file', { type: blob.type }),
      )
    }
  } finally {
    // Gone from the device even if reading one failed: they're never asked for again.
    await Promise.all(keys.map((key) => inbox.delete(key)))
  }
  return files
}

/**
 * Deletes shared and task-page files (#73, #185) left in the inbox longer
 * than INBOX_TTL: a tab closed between them going in and the app taking
 * them. Newer ones may be another tab's, on their way.
 */
export const sweepInbox = async (storage: CacheStorage, now = Date.now()) => {
  const inbox = await storage.open(INBOX_CACHE)
  const old: Request[] = []
  for (const key of await inbox.keys()) {
    if (!isInboxFile(key.url)) continue
    const at = Number((await inbox.match(key))?.headers.get(AT_HEADER))
    if (!(now - at < INBOX_TTL)) old.push(key)
  }
  await Promise.all(old.map((key) => inbox.delete(key)))
}

/** Start over: every file waiting in the inbox goes, whenever it came in. */
export const clearInbox = async (storage: CacheStorage) => {
  await storage.delete(INBOX_CACHE)
}

interface LaunchParams {
  files: readonly { kind: string; getFile?: () => Promise<File> }[]
}
interface LaunchQueue {
  setConsumer: (consumer: (params: LaunchParams) => void) => void
}

/**
 * Starts listening: picks up a share named in the address (then drops it
 * from the address, so a reload doesn't look for it again) and files the
 * installed app was opened with.
 */
export const startIncoming = (win: Window = window) => {
  const url = new URL(win.location.href)
  const taking: Promise<unknown>[] = []
  // A share from another app, or files chosen on a task page (#185).
  for (const [param, kind, from] of [
    [SHARE_PARAM, 'share', 'share'],
    [DROP_PARAM, 'drop', 'page'],
  ] as const) {
    const id = url.searchParams.get(param)
    if (id === null) continue
    url.searchParams.delete(param)
    win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash)
    const take = takeShared(id, win.caches, kind)
      .catch((error: unknown) => {
        console.error(error)
        return []
      })
      .then((files) => {
        deliver(files.length > 0 ? { files, from } : { empty: from })
      })
    taking.push(take)
  }
  // After this visit's own files are out of the inbox.
  if ('caches' in win) {
    void Promise.allSettled(taking)
      .then(() => sweepInbox(win.caches))
      .catch((error: unknown) => {
        console.error(error)
      })
  }
  const queue = (win as Window & { launchQueue?: LaunchQueue }).launchQueue
  queue?.setConsumer((params) => {
    const reads = params.files.flatMap((h) => (h.kind === 'file' && h.getFile ? [h.getFile()] : []))
    void Promise.all(reads)
      .then((files) => {
        if (files.length > 0) deliver({ files, from: 'launch' })
      })
      .catch((error: unknown) => {
        console.error(error)
      })
  })
}

/**
 * Registers the service worker once the page has loaded, so its install
 * (the app's files, a few megabytes) doesn't compete with the first paint.
 * Production only: in development it would cache files Vite is changing.
 */
export const registerServiceWorker = (win: Window = window) => {
  if (!('serviceWorker' in win.navigator)) return
  const register = () => {
    win.navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .catch((error: unknown) => {
        // Collated still works without it, just not offline.
        console.warn('Service worker not registered', error)
      })
  }
  if (win.document.readyState === 'complete') register()
  else win.addEventListener('load', register, { once: true })
}

/** For tests: forget the listener and anything waiting. */
export const resetIncoming = () => {
  listener = null
  waiting.length = 0
}
