import { useCallback, useRef, useState } from 'react'
import { photoItems, readPhotoDetails, type HiddenItem } from '../core/hiddenData'
import { picturesOf, type Asset, type Page } from '../core/model'

/** One file in the document, as the report lists it. */
export interface HiddenFile {
  /** The bytes it came in as (`Asset.bytesId`): one per file. */
  bytesId: string
  name: string
  format: Asset['format']
}

/** Reads a PDF's hidden data (import/hiddenData.ts, loaded only when used). */
export type InspectPdf = (bytesId: string) => Promise<HiddenItem[]>
/** A file's bytes, for photos read here. */
export type BytesOf = (bytesId: string) => Uint8Array

/** "report · p2" → "report": a PDF page's asset is named after its file. */
const fileName = (asset: Asset) =>
  asset.format === 'pdf' ? asset.name.replace(/ · p\d+$/, '') : asset.name

/** Each file the document's pages come from, once, in page order. */
export const hiddenFiles = (
  pages: readonly Page[],
  assets: Readonly<Record<string, Asset | undefined>>,
): HiddenFile[] => {
  const seen = new Map<string, HiddenFile>()
  for (const page of pages) {
    for (const picture of picturesOf(page)) {
      const asset = assets[picture.assetId]
      if (!asset || seen.has(asset.bytesId)) continue
      seen.set(asset.bytesId, {
        bytesId: asset.bytesId,
        name: fileName(asset),
        format: asset.format,
      })
    }
  }
  return [...seen.values()]
}

export interface HiddenState {
  checking: boolean
  failed: boolean
  /** What each file carries, by `bytesId`; a file's never changes, so it's read once. */
  found: ReadonlyMap<string, HiddenItem[]>
}

/**
 * The hidden-data report (#210), read when it's opened: files read before
 * aren't read again, and a newer start drops what an older one would report.
 */
export const useHiddenData = (inspect: InspectPdf, bytesOf: BytesOf) => {
  const [state, setState] = useState<HiddenState>({
    checking: false,
    failed: false,
    found: new Map(),
  })
  const found = useRef(new Map<string, HiddenItem[]>())
  const runs = useRef(0)

  const start = useCallback(
    (files: readonly HiddenFile[]) => {
      runs.current += 1
      const run = runs.current
      const todo = files.filter((f) => !found.current.has(f.bytesId))
      setState({ checking: todo.length > 0, failed: false, found: new Map(found.current) })
      if (todo.length === 0) return
      void (async () => {
        let failed = false
        for (const file of todo) {
          try {
            found.current.set(
              file.bytesId,
              file.format === 'pdf'
                ? await inspect(file.bytesId)
                : photoItems(readPhotoDetails(bytesOf(file.bytesId))),
            )
          } catch (error) {
            console.error(error)
            failed = true
          }
          if (runs.current !== run) return
        }
        setState({ checking: false, failed, found: new Map(found.current) })
      })()
    },
    [bytesOf, inspect],
  )

  return { state, start }
}
