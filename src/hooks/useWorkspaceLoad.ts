import { useEffect } from 'react'
import { loadWorkspace } from '../components/workspaceLoader'

/** Starts loading the workspace's code once it's `wanted` (a failure is said where it draws). */
export const useWorkspaceLoad = (wanted: boolean) => {
  useEffect(() => {
    if (wanted) void loadWorkspace().catch(() => undefined)
  }, [wanted])
}
