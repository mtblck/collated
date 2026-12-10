import { useCallback, useRef, useState } from 'react'
import { photoItems, readPhotoDetails, type HiddenItem } from '../core/hiddenData'
import { picturesOf, type Asset, type Page } from '../core/model'

/** One file in the document, as the report lists it. */
export interface HiddenFile {
  /** The bytes read for it (`Asset.bytesId`); a multi-page TIFF's first page's. */
  bytesId: string
  name: string
  format: Asset['format']
  /**
   * Came in as a picture Collated made (HEIC, TIFF, WebP and the like, or a
   * locked PDF's pages): only its pixels were kept, so there's nothing to read.
   */
  converted: boolean
}

/** Reads a PDF's hidden data (import/hiddenData.ts, loaded only when used). */
export type InspectPdf = (bytesId: string) => Promise<HiddenItem[]>
/** A file's bytes, for photos read here. */
export type BytesOf = (bytesId: string) => Uint8Array

/** "report · p2" → "report": a PDF's or multi-page TIFF's page is named after its file. */
const fileName = (asset: Asset) =>
  asset.format === 'pdf' || asset.fileId ? asset.name.replace(/ · p\d+$/, '') : asset.name

/** A picture kept as it came: a JPEG or PNG file by name. Anything else was drawn by Collated. */
const keptAsIs = (asset: Asset) =>
  asset.format === 'pdf' ||
  (asset.format === 'jpeg' ? /\.(jpe?g|jfif)$/i : /\.png$/i).test(asset.name)

/** Each file the document's pages come from, once, in page order. */
export const hiddenFiles = (
  pages: readonly Page[],
  assets: Readonly<Record<string, Asset | undefined>>,
): HiddenFile[] => {
  const seen = new Map<string, HiddenFile>()
  for (const page of pages) {
    for (const picture of picturesOf(page)) {
      const asset = assets[picture.assetId]
      // A multi-page TIFF's pages each have their own bytes, and share a fileId.
      const key = asset?.fileId ?? asset?.bytesId
      if (!asset || !key || seen.has(key)) continue
      seen.set(key, {
        bytesId: asset.bytesId,
        name: fileName(asset),
        format: asset.format,
        converted: !keptAsIs(asset),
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
  /** Reads still going, so a reopened report waits for them instead of reading twice. */
  const reading = useRef(new Map<string, Promise<HiddenItem[]>>())
  const runs = useRef(0)

  const read = useCallback(
    (file: HiddenFile) => {
      const going = reading.current.get(file.bytesId)
      if (going) return going
      const next = (async () =>
        file.converted
          ? []
          : file.format === 'pdf'
            ? await inspect(file.bytesId)
            : photoItems(readPhotoDetails(bytesOf(file.bytesId))))()
      reading.current.set(file.bytesId, next)
      return next
        .then((items) => {
          found.current.set(file.bytesId, items)
          return items
        })
        .finally(() => {
          reading.current.delete(file.bytesId)
        })
    },
    [bytesOf, inspect],
  )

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
            await read(file)
          } catch (error) {
            console.error(error)
            failed = true
          }
          if (runs.current !== run) return
        }
        setState({ checking: false, failed, found: new Map(found.current) })
      })()
    },
    [read],
  )

  return { state, start }
}
