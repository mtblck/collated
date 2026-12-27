import { STALE_BUILD_MESSAGE, isStaleBuild } from '../lib/staleBuild'

/**
 * The editors that load when first opened (lazyEditors.tsx): most visits
 * never open them, so they stay out of the main chunk.
 */
export const editorLoaders = {
  crop: () => import('./CropEditor'),
  redact: () => import('./RedactEditor'),
  viewer: () => import('./PageViewer'),
  marks: () => import('./MarkEditor'),
  camera: () => import('./ScanCamera'),
}

/**
 * Fetch them all ahead, once there are pages, so a deploy while working
 * can't take them away (as with the export code, #42) and they open at once.
 */
export const preloadEditors = () => {
  for (const load of Object.values(editorLoaders)) void load().catch(() => undefined)
}

let report: (text: string) => void = (text) => {
  console.error(text)
}

/** Where to say that an editor couldn't load (App's notice); returns the undo. */
export const reportEditorFailuresTo = (to: (text: string) => void) => {
  const was = report
  report = to
  return () => {
    report = was
  }
}

export const editorFailed = (error: unknown) => {
  report(
    isStaleBuild(error)
      ? STALE_BUILD_MESSAGE
      : `That couldn’t be opened: ${error instanceof Error ? error.message : String(error)}`,
  )
}
