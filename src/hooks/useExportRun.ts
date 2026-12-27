import { useCallback, useRef } from 'react'
import { ExportCancelled } from '../export/exportPdf'

/** One export, from Export until it saves, fails or is cancelled. */
export interface ExportRun {
  /** Aborted by Cancel: the export's worker build stops (see exportPdf). */
  readonly signal: AbortSignal
  /** Still the export under way: not cancelled, and no newer one started. */
  live: () => boolean
  /** Between steps: a cancelled export goes no further. */
  going: () => void
  /** The callback, doing nothing once the export is cancelled (late progress and status). */
  only: <A extends unknown[]>(then: (...args: A) => void) => (...args: A) => void
}

/**
 * Tracks the export under way, so Cancel can stop it and drop whatever it
 * still reports: its progress, its status and its file.
 */
export const useExportRun = () => {
  const latest = useRef<AbortController | null>(null)
  const start = useCallback((): ExportRun => {
    latest.current?.abort()
    const controller = new AbortController()
    latest.current = controller
    const live = () => latest.current === controller && !controller.signal.aborted
    return {
      signal: controller.signal,
      live,
      going: () => {
        if (!live()) throw new ExportCancelled()
      },
      only:
        (then) =>
        (...args) => {
          if (live()) then(...args)
        },
    }
  }, [])
  const cancel = useCallback(() => {
    latest.current?.abort()
    latest.current = null
  }, [])
  return { start, cancel }
}
