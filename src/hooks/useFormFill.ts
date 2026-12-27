import { useCallback, useMemo, useRef, useState } from 'react'
import type { Answers, FormField } from '../core/formFields'
import { picturesOf, type Asset, type Page } from '../core/model'
import type { Action } from '../core/reducer'
import { assetStore } from '../import/assetStore'

/** The form being filled in: its file, and its fields once read. */
export interface OpenForm {
  bytesId: string
  name: string
  fields: FormField[] | null
  failed: boolean
}

/**
 * A PDF's own form (#216, ADR 0049): its fields on the pages in the document,
 * read when the dialog opens and filled into new bytes that replace the
 * file's assets (`replaceAssets`), so Undo puts the old ones back. A fill
 * that finishes after its dialog closed changes nothing.
 */
export const useFormFill = ({
  pages,
  assets,
  readForm,
  fillForm: fill,
  newId,
  act,
  onFilled,
}: {
  pages: readonly Page[]
  assets: Readonly<Record<string, Asset>>
  readForm: (bytes: Uint8Array) => Promise<FormField[]>
  fillForm: (
    bytes: Uint8Array,
    answers: Answers,
    pageIndexes: readonly number[],
  ) => Promise<{ bytes: Uint8Array; thumbs: Blob[] }>
  newId: () => string
  act: (action: Action) => void
  /** Said once the form is filled, naming its file. */
  onFilled: (name: string) => void
}) => {
  const [form, setForm] = useState<OpenForm | null>(null)
  /** Counts each closing, so a fill that finishes after its dialog closed changes nothing. */
  const generation = useRef(0)
  const closeForm = useCallback(() => {
    generation.current++
    setForm(null)
  }, [])
  /** The file's pages in the document, as asset ids by zero-based page. */
  const formPages = useCallback(
    (bytesId: string) => {
      const used = new Map<number, string[]>()
      for (const page of pages) {
        for (const slot of picturesOf(page)) {
          const asset = assets[slot.assetId]
          if (asset?.bytesId !== bytesId || asset.pdfPage === undefined) continue
          const ids = used.get(asset.pdfPage) ?? []
          if (!ids.includes(asset.id)) ids.push(asset.id)
          used.set(asset.pdfPage, ids)
        }
      }
      return used
    },
    [assets, pages],
  )
  const openForm = useCallback(
    (asset: Asset) => {
      const bytesId = asset.bytesId
      const name = asset.name.replace(/ · p\d+$/, '')
      setForm({ bytesId, name, fields: null, failed: false })
      const on = new Set(formPages(bytesId).keys())
      readForm(assetStore.get(bytesId)).then(
        (fields) => {
          const shown = fields.filter((f) => f.pages.some((p) => on.has(p)))
          setForm((f) => (f?.bytesId === bytesId ? { ...f, fields: shown } : f))
        },
        () => {
          setForm((f) => (f?.bytesId === bytesId ? { ...f, failed: true } : f))
        },
      )
    },
    [formPages, readForm],
  )
  const fillForm = useCallback(
    async (answers: Answers) => {
      if (!form) return
      const used = formPages(form.bytesId)
      const indexes = [...used.keys()]
      const gen = generation.current
      const filled = await fill(assetStore.get(form.bytesId), answers, indexes)
      // Closed meanwhile (the dialog waits, but the page may have gone): nothing changes.
      if (generation.current !== gen) return
      const bytesId = newId()
      assetStore.putBytes(bytesId, filled.bytes)
      const replace: Record<string, Asset> = {}
      indexes.forEach((pdfPage, i) => {
        const thumb = filled.thumbs[i]
        const thumbUrl = thumb ? assetStore.thumbUrl(thumb) : undefined
        for (const id of used.get(pdfPage) ?? []) {
          const old = assets[id]
          if (!old) continue
          replace[id] = {
            ...old,
            id: newId(),
            bytesId,
            byteLength: filled.bytes.byteLength,
            ...(thumbUrl ? { thumbUrl } : {}),
          }
        }
      })
      act({ type: 'replaceAssets', replace })
      onFilled(form.name)
    },
    [act, assets, fill, form, formPages, newId, onFilled],
  )
  /** Each of the file's pages in the document named by its place there. */
  const formPageNames = useMemo(() => {
    const names = new Map<number, string>()
    if (!form) return names
    pages.forEach((page, i) => {
      for (const slot of picturesOf(page)) {
        const asset = assets[slot.assetId]
        if (asset?.bytesId === form.bytesId && asset.pdfPage !== undefined) {
          if (!names.has(asset.pdfPage)) names.set(asset.pdfPage, `Page ${String(i + 1)}`)
        }
      }
    })
    return names
  }, [assets, form, pages])
  return { form, openForm, closeForm, fillForm, formPageNames }
}
