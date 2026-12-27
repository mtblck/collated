import type * as Parts from './workspaceParts'

let loading: Promise<typeof Parts> | null = null
let loaded: typeof Parts | null = null

/** The workspace's components, if they're here: drawn at once, without suspending. */
export const loadedWorkspace = () => loaded

/**
 * Loads the workspace's chunk, once: started as files come in, so it's here
 * by the time they've been read. A failed load stays failed (the page says
 * to reload): trying again on each render would never let it say so.
 */
export const loadWorkspace = () => {
  loading ??= import('./workspaceParts').then((parts) => (loaded = parts))
  return loading
}
