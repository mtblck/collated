import { useCallback, useState, type RefObject } from 'react'
import type { Asset } from '../core/model'
import type { Quad } from '../core/perspective'
import { assetStore } from '../import/assetStore'
import { ImportError } from '../import/errors'
import type { ImportOptions, Imported } from '../import/importFile'
import { STALE_BUILD_MESSAGE, isStaleBuild } from '../lib/staleBuild'

/** How far reading has got, for the progress line. */
export interface Importing {
  file: number
  files: number
  /** Pages read so far of a multi-page PDF. */
  pages?: { done: number; total: number }
}

/**
 * A PDF being added that needs its password (#114). What's typed goes
 * straight to pdf.js and is forgotten once the file is open.
 */
export interface Locked {
  name: string
  wrong: boolean
  /** Counts the asks, so a retry opens a fresh, empty prompt. */
  ask: number
  answer: (password: string | null) => void
}

/** What reading a batch of files gave. */
export interface ReadFiles {
  added: Asset[]
  /** Each one-page file's crop, by its asset id. */
  cropped: Record<string, Quad>
  /** One line per file that couldn't be read, for a notice. */
  failed: string[]
}

/**
 * Reads files into assets one at a time, asking for PDF passwords as it
 * goes; the bytes go to the asset store, never React state. Gives null when
 * the document changed under it (Start over, a restore), so nothing is added.
 */
export const useReadFiles = ({
  importFile: read,
  newId,
  generationRef,
  beforeAdding,
}: {
  importFile: (file: File, newId: () => string, options?: ImportOptions) => Promise<Imported>
  newId: () => string
  generationRef: RefObject<number>
  /**
   * Awaited once something was read, while reading still shows: what the
   * pages need to be drawn (the workspace's code). Its failure is said elsewhere.
   */
  beforeAdding?: () => Promise<unknown>
}) => {
  const [importing, setImporting] = useState<Importing | null>(null)
  const [locked, setLocked] = useState<Locked | null>(null)

  /** `corners[i]` crops file i's page as it comes in. */
  const readFiles = useCallback(
    async (files: File[], corners?: readonly (Quad | null)[]): Promise<ReadFiles | null> => {
      setImporting({ file: 1, files: files.length })
      const added: Asset[] = []
      const cropped: Record<string, Quad> = {}
      const failed: string[] = []
      const started = generationRef.current
      // One at a time: decoding several 12-megapixel photos at once can
      // exhaust memory on a phone.
      for (const [i, file] of files.entries()) {
        try {
          setImporting({ file: i + 1, files: files.length })
          let asks = 0
          const imported = await read(file, newId, {
            onPage: (done, total) => {
              setImporting({ file: i + 1, files: files.length, pages: { done, total } })
            },
            askPassword: (wrong) =>
              new Promise((resolve) => {
                setLocked({
                  name: file.name || 'this PDF',
                  wrong,
                  ask: ++asks,
                  answer: (given) => {
                    setLocked(null)
                    resolve(given)
                  },
                })
              }),
          })
          if (generationRef.current !== started) break
          for (const { id, bytes } of imported.files) assetStore.putBytes(id, bytes)
          added.push(...imported.assets)
          const crop = corners?.[i]
          const only = imported.assets.length === 1 ? imported.assets[0] : undefined
          if (crop && only) cropped[only.id] = crop
        } catch (error) {
          // Expected failures (unsupported file, password) are ImportErrors
          // with a message for the person; anything else is a bug, so keep
          // its details in the console for reports.
          if (!(error instanceof ImportError)) console.error(error)
          const reason =
            error instanceof ImportError
              ? error.message
              : isStaleBuild(error)
                ? STALE_BUILD_MESSAGE
                : 'It could not be read as an image or PDF.'
          failed.push(`${file.name || 'A file'}: ${reason}`)
        }
      }
      if (added.length > 0 && beforeAdding && generationRef.current === started)
        await beforeAdding().catch(() => undefined)
      setImporting(null)
      return generationRef.current === started ? { added, cropped, failed } : null
    },
    [beforeAdding, generationRef, newId, read],
  )

  return { importing, locked, readFiles }
}
