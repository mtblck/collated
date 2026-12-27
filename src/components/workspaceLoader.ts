import type * as Parts from './workspaceParts'

let loading: Promise<typeof Parts> | null = null
let loaded: typeof Parts | null = null

/** The workspace's components, if they're here: drawn at once, without suspending. */
export const loadedWorkspace = () => loaded

/**
 * Loads the workspace's chunk, once: started as files come in, so it's here
 * by the time they've been read. A failed load can be tried again.
 */
export const loadWorkspace = () => {
  loading ??= import('./workspaceParts').then(
    (parts) => (loaded = parts),
    (error: unknown) => {
      loading = null
      throw error
    },
  )
  return loading
}
