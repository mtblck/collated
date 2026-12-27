import { isHashed, olderShells, shellCache, type SwManifest } from './routes'

/** What filling the shell needs of the Cache API (the browser's, or a test's). */
export interface CacheLike {
  match: (request: Request) => Promise<Response | undefined>
  put: (request: Request, response: Response) => Promise<void>
  addAll: (requests: Request[]) => Promise<void>
}
export interface CachesLike {
  open: (name: string) => Promise<CacheLike>
  keys: () => Promise<string[]>
  delete: (name: string) => Promise<boolean>
}

/**
 * Fills this build's shell cache on install (#73, ADR 0007). A file the last
 * build had under the same hashed name is the same file: copied over, not
 * downloaded again. The rest are fetched (`cache: 'reload'` skips the HTTP
 * cache, so they match this build). If any fails, the half-filled shell goes
 * (unless the live worker was already using it) and the install fails, so the
 * old worker keeps serving.
 */
export const fillShell = async (manifest: SwManifest, caches: CachesLike, origin: string) => {
  const name = shellCache(manifest)
  const names = await caches.keys()
  // The same shell name is the same shell files: a build that changed only
  // on-demand files reuses the live worker's cache, which a failure must keep.
  const existed = names.includes(name)
  const cache = await caches.open(name)
  const older = await Promise.all(olderShells(manifest, names).map((old) => caches.open(old)))
  const request = (path: string, init?: RequestInit) => new Request(new URL(path, origin), init)
  try {
    const copied = await Promise.all(
      manifest.shell.map(async (path) => {
        if (!isHashed(path)) return false
        for (const old of older) {
          const kept = await old.match(request(path))
          if (kept) return cache.put(request(path), kept).then(() => true)
        }
        return false
      }),
    )
    const fetched = manifest.shell.filter((_, i) => !copied[i])
    await cache.addAll(fetched.map((path) => request(path, { cache: 'reload' })))
  } catch (error) {
    if (!existed) await caches.delete(name)
    throw error
  }
}
