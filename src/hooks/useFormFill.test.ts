import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { asset, page } from '../../tests/helpers'
import type { FormField } from '../core/formFields'
import type { Asset } from '../core/model'
import { assetStore } from '../import/assetStore'
import { useFormFill } from './useFormFill'

const pdfPage = (id: string, n: number): Asset => ({
  ...asset(id),
  name: `form.pdf · p${String(n + 1)}`,
  bytesId: 'form',
  pdfPage: n,
})

/** A text field on one page. */
const field = (page: number): FormField => ({
  kind: 'text',
  name: `field${String(page)}`,
  label: `Field ${String(page)}`,
  pages: [page],
  readOnly: false,
  widgets: [{ id: `w${String(page)}` }],
  value: '',
  multiline: false,
})

describe('useFormFill', () => {
  it("reads only the fields on the file's pages in the document, and names those pages", async () => {
    assetStore.putBytes('form', new Uint8Array([1]))
    const assets = { a: pdfPage('a', 0), c: pdfPage('c', 2) }
    const pages = [page('p1', 'c'), page('p2', 'a')]
    const fields = [0, 1, 2].map((n) => field(n))
    const { result } = renderHook(() =>
      useFormFill({
        pages,
        assets,
        readForm: () => Promise.resolve(fields),
        fillForm: vi.fn(),
        newId: () => 'new',
        act: vi.fn(),
        onFilled: vi.fn(),
      }),
    )
    act(() => {
      result.current.openForm(assets.a)
    })
    expect(result.current.form?.name).toBe('form.pdf')
    await waitFor(() => {
      expect(result.current.form?.fields).toHaveLength(2)
    })
    expect([...result.current.formPageNames]).toEqual([
      [2, 'Page 1'],
      [0, 'Page 2'],
    ])
  })

  it('replaces the pages with the filled copy, unless the dialog closed first', async () => {
    assetStore.putBytes('form', new Uint8Array([1]))
    const assets = { a: pdfPage('a', 0) }
    const pages = [page('p1', 'a')]
    let finish: (filled: { bytes: Uint8Array; thumbs: Blob[] }) => void = () => undefined
    const fillForm = vi.fn(
      () =>
        new Promise<{ bytes: Uint8Array; thumbs: Blob[] }>((resolve) => {
          finish = resolve
        }),
    )
    const actSpy = vi.fn()
    const onFilled = vi.fn()
    const { result } = renderHook(() =>
      useFormFill({
        pages,
        assets,
        readForm: () => Promise.resolve([]),
        fillForm,
        newId: () => 'new',
        act: actSpy,
        onFilled,
      }),
    )
    act(() => {
      result.current.openForm(assets.a)
    })
    let filling: Promise<void> = Promise.resolve()
    act(() => {
      filling = result.current.fillForm({})
    })
    expect(fillForm).toHaveBeenCalledWith(expect.any(Uint8Array), {}, [0])
    await act(async () => {
      finish({ bytes: new Uint8Array([2, 3]), thumbs: [] })
      await filling
    })
    expect(actSpy).toHaveBeenCalledWith({
      type: 'replaceAssets',
      replace: { a: { ...assets.a, id: 'new', bytesId: 'new', byteLength: 2 } },
    })
    expect(onFilled).toHaveBeenCalledWith('form.pdf')

    actSpy.mockClear()
    act(() => {
      filling = result.current.fillForm({})
      result.current.closeForm()
    })
    await act(async () => {
      finish({ bytes: new Uint8Array([4]), thumbs: [] })
      await filling
    })
    expect(actSpy).not.toHaveBeenCalled()
  })
})
