import type * as Parts from './workspaceParts'

let loading: Promise<typeof Parts> | null = null

/**
 * Loads the workspace's chunk, once: started as files come in, so it's here
 * by the time they've been read. A failed load can be tried again.
 */
export const loadWorkspace = () => {
  loading ??= import('./workspaceParts').catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
