import { useCallback, useRef, useState } from 'react'
import type { Leak } from '../core/leaks'
import { picturesOf, type Asset, type Page, type Redaction } from '../core/model'

/** One PDF picture in the document to check (#209). */
export interface LeakTarget {
  pageId: string
  /** The picture's place on a combined page; undefined for a whole page. */
  slot?: number
  label: string
  bytesId: string
  pdfPage: number
  redactions: readonly Redaction[]
}

/** Runs the check on one file's pages (import/leakCheck.ts, loaded only when used). */
export type CheckLeaks = (
  bytesId: string,
  pdfPages: readonly number[],
  /** After each page; false stops the check (a newer one took over). */
  onPage: () => boolean,
) => Promise<{ pdfPage: number; leaks: Leak[] }[]>

/** Every PDF picture in the document, in page order. */
export const leakTargets = (
  pages: readonly Page[],
  assets: Readonly<Record<string, Asset | undefined>>,
): LeakTarget[] =>
  pages.flatMap((page, i) => {
    const pictures = picturesOf(page)
    return pictures.flatMap((picture, k) => {
      const asset = assets[picture.assetId]
      if (asset?.format !== 'pdf' || asset.pdfPage === undefined) return []
      return [
        {
          pageId: page.id,
          ...(page.sheet && { slot: k }),
          label:
            page.sheet && pictures.length > 1
              ? `Page ${String(i + 1)}, picture ${String(k + 1)}`
              : `Page ${String(i + 1)}`,
          bytesId: asset.bytesId,
          pdfPage: asset.pdfPage,
          redactions: picture.redactions ?? [],
        },
      ]
    })
  })

export const leakKey = (t: Pick<LeakTarget, 'bytesId' | 'pdfPage'>) =>
  `${t.bytesId}:${String(t.pdfPage)}`

export interface LeakState {
  /** Goes up with each start, so what was said about an older run can be dropped. */
  run: number
  /** Pages checked so far and how many to check; null when not checking. */
  progress: { done: number; total: number } | null
  failed: boolean
  /** What each PDF page leaks, by `leakKey`; a page's never changes, so it's checked once. */
  found: ReadonlyMap<string, Leak[]>
}

/**
 * The check for hidden text, run when it's opened: only pages not checked
 * before are drawn. A new start drops what an older run would still report.
 */
export const useLeakCheck = (check: CheckLeaks) => {
  const [state, setState] = useState<LeakState>({
    run: 0,
    progress: null,
    failed: false,
    found: new Map(),
  })
  const found = useRef(new Map<string, Leak[]>())
  const runs = useRef(0)

  const start = useCallback(
    (targets: readonly LeakTarget[]) => {
      runs.current += 1
      const run = runs.current
      const byFile = new Map<string, number[]>()
      for (const t of targets) {
        if (found.current.has(leakKey(t))) continue
        const list = byFile.get(t.bytesId) ?? []
        if (!list.includes(t.pdfPage)) list.push(t.pdfPage)
        byFile.set(t.bytesId, list)
      }
      const total = [...byFile.values()].reduce((n, l) => n + l.length, 0)
      let done = 0
      setState({
        run,
        progress: total === 0 ? null : { done, total },
        failed: false,
        found: new Map(found.current),
      })
      if (total === 0) return
      const current = () => runs.current === run
      void (async () => {
        let failed = false
        try {
          for (const [bytesId, list] of byFile) {
            const pages = await check(bytesId, list, () => {
              done += 1
              if (!current()) return false
              setState((s) => ({ ...s, progress: { done, total } }))
              return true
            })
            for (const page of pages) {
              found.current.set(leakKey({ bytesId, pdfPage: page.pdfPage }), page.leaks)
            }
            if (!current()) return
          }
        } catch (error) {
          console.error(error)
          failed = true
        }
        if (current()) setState({ run, progress: null, failed, found: new Map(found.current) })
      })()
    },
    [check],
  )

  return { state, start }
}
